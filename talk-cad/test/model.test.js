import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boxAfter, drive, jointsOf, mechanismOf, pointAt } from '../src/linkage.js';
import { lastChangeAsked, lastChangeSaid, typedPlace, typedPlaceHint, aboutOne, afterVerdict, aloneNamed, answersYesNo, applyLine, applySizes, asksForName, asOpenOrClose, asWritten, asksToSeeOpen, changedNames, clone, closedPlace, copiesAsked, correctable, correctedSize, countedSaid, dropGuesses, dropStandIns, emptyPart, evaluate, factorSaid, faults, fileAsked, fileName, fileNamed, fileRefused, filesAsked, firstJointLine, fitLimits, forgetNotes, formatSize, gotWorse, guessesAsked, guessesConfirmed, guessesSaid, guessesText, guessRatio, hasInside, hasNamed, howFarAsked, howFarSaid, jointsNamed, jointsOpened, jointsStraightened, jointStop, keepOwn, lastGone, limitFault, limitSaid, volumeAsked, volumeSaid, lineForPiece, movedByTie, lineReader, mayStartWithName, modelText, nameGiven, nameSize, nameToSave, onlyFiller, openedPartly, openGuesses, otherUnitsAsked, outNamed, paramsUsed, pieceAlone, pieceFileAsked, pieceNamed, pieceSizeAsked, piecesAsked, piecesBrought, piecesListed, piecesSaid, pivotsApartAsked, pivotsApartSaid, placedJoints, plainEdit, plainSizeAsked, plainSizes, plainWords, printAsked, putBackIn, quickEdit, pointsOnly, quickEdits, reachLine, readSizes, redesigned, rejectsLast, remade, removalNamed, roomSaid, rulerSettled, saysOnlySize, saysWrong, scaleGuesses, scaleWhole, severalNamed, scopeOf, shownSize, sizeAsked, sizesAsked, sizesListed, sizeBefore, slidTo, sortLate, spanOf, splitBefore, splitSentence, standsAt, stepMade, steppedSize, stepsCounted, stepsMoved, stepsNamed, stepsRedone, stepsToRedo, stepsToUndo, stillWanted, stoppedShort, takenBackSaid, takeOut, turnedRound, turnedPartly, turnedTo, turnedUpOrDown, typedSize, unitOfAnswer, unitsAsked, unusedSizes, wholeFactor, wholeSizedSaid, wholeToSize, weightAsked, weightSaid, wholeSizeAsked, wholeSizeSaid, withOwnLabel, withLater, withoutChange, withoutStart, withTyped, workingJoints, wrongKind, withThe } from '../src/model.js';

const withParams = (params) => ({ ...emptyPart(), params });

test('expressions', () => {
  assert.equal(evaluate('w/2 - 3*(t+1)', { w: 40, t: 1 }), 14);
  assert.equal(evaluate('-w + 2', { w: 5 }), -3);
  assert.ok(Math.abs(evaluate('3/8*in') - 9.525) < 1e-9);
  assert.equal(evaluate('max(2, 7, 3)'), 7);
  assert.ok(Math.abs(evaluate('10*sin(30)') - 5) < 1e-9);
  assert.throws(() => evaluate('w + nope', { w: 1 }), /nope/);
  assert.throws(() => evaluate('1/0'), /finite/);
  assert.throws(() => evaluate('alert(1)'), /unknown size "alert"/);
  assert.throws(() => evaluate('constructor'), /unknown size/);
  assert.throws(() => evaluate('2 3'), /unexpected/);
});

test('a weaker source never overwrites a measured size', () => {
  const p = emptyPart();
  applyLine(p, { param: 'w', value: 38, source: 'guess' });
  applyLine(p, { param: 'w', value: 40, source: 'said' });
  assert.equal(p.params.w.value, 40);
  let r = applyLine(p, { param: 'w', value: 39, source: 'guess' });
  assert.equal(p.params.w.value, 40);
  assert.equal(r.kept, true);
  assert.equal(p.params.w.conflict, undefined);
  r = applyLine(p, { param: 'w', value: 42, source: 'ruler' });
  assert.equal(p.params.w.value, 40);
  assert.equal(p.params.w.conflict.value, 42);
  applyLine(p, { param: 'w', value: 41, source: 'said' });
  assert.equal(p.params.w.value, 41);
  assert.equal(p.params.w.conflict, undefined);
});

test('a reading that the person refused is not brought up again', () => {
  const start = (value, unit, source = 'said') => {
    const p = emptyPart();
    applyLine(p, { param: 'w', value, unit, source });
    return { w: () => p.params.w, part: p, give: (v, u, from) => applyLine(p, { param: 'w', value: v, unit: u, source: from }) };
  };
  for (const again of ['said', 'typed']) {
    const { w, give } = start(40, 'mm');
    give(42, 'mm', 'ruler');
    assert.equal(give(40, 'mm', 'ruler').changed, false);
    give(40, 'mm', 'guess');
    assert.equal(w().conflict.value, 42);
    assert.equal(give(4, 'cm', again).changed, true);
    assert.equal(w().conflict, undefined);
    assert.equal(give(42, 'mm', 'ruler').changed, false);
    assert.equal(w().conflict, undefined);
  }

  const { w, part, give } = start(40, 'mm');
  give(42, 'mm', 'ruler');
  keepOwn(w());
  assert.deepEqual([w().value, w().source, w().conflict], [40, 'said', undefined]);
  for (const [v, u] of [[42, 'mm'], [42.9, 'mm'], [4.15, 'cm'], [1.65, 'in']]) give(v, u, 'ruler');
  assert.equal(w().conflict, undefined);
  give(47, 'mm', 'ruler');
  assert.equal(w().conflict.value, 47);
  keepOwn(w());
  for (const v of [42, 47]) give(v, 'mm', 'ruler');
  assert.equal(w().conflict, undefined);
  scaleWhole(part, 2);
  give(84, 'mm', 'ruler');
  assert.equal(w().conflict, undefined);
  give(90, 'mm', 'said'); // another size, so what was refused beside the old one no longer counts
  give(84, 'mm', 'ruler');
  assert.equal(w().conflict.value, 84);

  const long = start(20, 'in', 'tap');
  long.give(21, 'in', 'ruler');
  long.give(20, 'in', 'said'); // a better source, with the same size
  assert.equal(long.w().source, 'said');
  long.give(21.4, 'in', 'ruler');
  assert.equal(long.w().conflict, undefined);
  long.give(22, 'in', 'ruler');
  assert.equal(long.w().conflict.value, 22);
});

test('without new words a size that was given or measured keeps its label as long as it keeps its value', () => {
  const start = (source) => withParams({ h: { label: 'Box height', value: 25, unit: 'mm', source } });
  const labelAfter = (part, line) => {
    applyLine(part, withOwnLabel({ param: 'h', label: 'Box height, lid closed', ...line }, part));
    return part.params.h.label;
  };
  for (const source of ['said', 'tap', 'ruler', 'typed']) {
    for (const line of [{ value: 25, unit: 'mm', source }, { value: 2.5, unit: 'cm', source: 'said' }, { value: 25, source: 'guess' }, {}]) {
      assert.equal(labelAfter(start(source), line), 'Box height', `${source}, ${JSON.stringify(line)}`);
    }
    assert.equal(labelAfter(start(source), { value: 17, unit: 'mm', source: 'guess' }), 'Box height', 'a guess does not replace it');
    const part = start(source);
    assert.equal(labelAfter(part, { value: 33, unit: 'mm', source: 'typed' }), 'Box height, lid closed', 'another value');
    assert.equal(part.params.h.value, 33);
  }
  assert.equal(labelAfter(start('guess'), { value: 25, unit: 'mm', source: 'guess' }), 'Box height, lid closed');
  const part = start('said');
  for (const line of [{ param: 'lid_h', value: 8, label: 'Lid height' }, { say: 'Done.' }, { feature: { id: 'h' } }]) assert.equal(withOwnLabel(line, part), line);
});

test('an unlabelled source is treated as a guess', () => {
  const p = emptyPart();
  applyLine(p, { param: 'w', value: 38, source: 'measured precisely' });
  assert.equal(p.params.w.source, 'guess');
});

test('pictures without the part are passed on by number, and change nothing', () => {
  const p = emptyPart();
  assert.deepEqual(applyLine(p, { empty: [3, 4] }), { kind: 'empty', numbers: [3, 4] });
  assert.deepEqual(applyLine(p, { empty: [0, -1, 1.5, '2', null, NaN, [3], 5] }).numbers, [5]);
  assert.deepEqual(applyLine(p, { empty: [] }).numbers, []);
  for (const empty of [3, '3', null, { 0: 3 }]) assert.equal(applyLine(p, { empty }).kind, 'ignored');
  assert.deepEqual(p, emptyPart());
});

test('where the pieces are is kept, and a broken box takes nothing else along', () => {
  const entry = { picture: 2, side: 'front', open: false, pieces: ['base', 'arm'], sure: true };
  const read = (boxes) => applyLine(emptyPart(), { seen: [{ ...entry, boxes }] }).pictures;
  const good = { arm: [0.4, 0.1, 0.3, 0.05], base: [0, 0, 1, 1], pin: [0.7, 0.9, 0.3, 0.1] };
  assert.deepEqual(read(good), [{ ...entry, boxes: good }]);
  const broken = [null, 'left', {}, [], [0.1, 0.1, 0.2], [0.1, 0.1, 0.2, 0.2, 0.2], ['0.1', 0.1, 0.2, 0.2], [NaN, 0.1, 0.2, 0.2], [0.1, 0.1, Infinity, 0.2], [0.1, null, 0.2, 0.2],
    [-0.1, 0.1, 0.2, 0.2], [0.1, -0.1, 0.2, 0.2], [0.9, 0.1, 0.2, 0.2], [0.1, 0.9, 0.2, 0.2], [400, 100, 300, 50], [0.1, 0.1, 0.001, 0.2], [0.1, 0.1, 0.2, 0], [0.5, 0.5, -0.2, 0.2]];
  for (const box of broken) {
    assert.deepEqual(read({ arm: good.arm, base: box }), [{ ...entry, boxes: { arm: good.arm } }], JSON.stringify(box));
    assert.deepEqual(read({ base: box }), [entry], JSON.stringify(box));
  }
  for (const boxes of [null, 3, 'arm', [], [good.arm]]) assert.deepEqual(read(boxes), [entry]);
});

test('what each picture shows is passed on without broken entries, and changes nothing', () => {
  const p = emptyPart();
  const good = { picture: 2, side: 'front', open: false, pieces: ['base', 'arm'], sure: true };
  const inside = { picture: 3, side: 'inside', open: true, pieces: [], sure: false };
  assert.deepEqual(applyLine(p, { seen: [good, { ...inside, extra: 1 }] }), { kind: 'seen', pictures: [good, inside] });
  const broken = [null, 2, 'front', [], {}, { picture: 0 }, { picture: 1.5 }, { picture: '2' }, { side: 'edge' }, { side: undefined }, { open: 'no' }, { pieces: 'base' }, { pieces: [1] }, { sure: 'yes' }, { sure: null }, { sure: 1 }]
    .map((b, i) => (i < 5 ? b : { ...good, ...b }));
  assert.deepEqual(applyLine(p, { seen: [...broken, good] }).pictures, [good]);
  const { sure, ...unsaid } = good;
  assert.deepEqual(applyLine(p, { seen: [unsaid, inside] }).pictures, [{ ...good, sure: false }, inside], 'left out is not sure');
  for (const seen of [3, 'front', null, good]) assert.equal(applyLine(p, { seen }).kind, 'ignored');
  assert.deepEqual(p, emptyPart());
});

test('bad lines are refused without damage', () => {
  const p = emptyPart();
  for (const line of [null, 5, [], {}, { param: 'pi', value: 3 }, { param: 'a b', value: 1 }, { param: 'w', value: 'wide' }, { feature: { id: 'x', type: 'laser' } }, { feature: { type: 'hole' } }, { remove: 'ghost' }, { param: '__proto__', value: 1 }]) {
    assert.ok(['ignored', 'error'].includes(applyLine(p, line).kind));
  }
  assert.deepEqual(p, emptyPart());
});

test('steps are replaced by id, inserted, removed; used sizes are kept', () => {
  const p = emptyPart();
  applyLine(p, { param: 'r', value: 2 });
  applyLine(p, { feature: { id: 'base', type: 'extrude', depth: 3 } });
  applyLine(p, { feature: { id: 'round', type: 'fillet', r: 'r' } });
  applyLine(p, { feature: { id: 'hole', type: 'hole', d: 4 }, before: 'round' });
  assert.deepEqual(p.features.map((f) => f.id), ['base', 'hole', 'round']);
  applyLine(p, { feature: { id: 'hole', type: 'hole', d: 5 } });
  assert.equal(p.features[1].d, 5);
  assert.equal(applyLine(p, { remove: 'r' }).kind, 'error');
  applyLine(p, { remove: 'round' });
  assert.equal(applyLine(p, { remove: 'r' }).changed, true);
});

test('a hidden step that is sent again stays hidden and takes the new sizes', () => {
  const p = emptyPart();
  const pin = { id: 'rear_pin', type: 'cylinder', d: 4, h: 10 };
  applyLine(p, { feature: { ...pin } });
  p.features[0].off = true;
  assert.equal(applyLine(p, { feature: { ...pin } }).changed, false);
  assert.equal(applyLine(p, { feature: { ...pin, d: 6 } }).changed, true);
  assert.deepEqual(p.features, [{ ...pin, d: 6, off: true }]);
  applyLine(p, { feature: { ...pin, off: false } });
  assert.equal(p.features[0].off, false, 'shown again when that is what was sent');
  applyLine(p, { feature: { ...pin, d: 7 } });
  assert.equal(p.features[0].off, undefined);
});

test('joints are added, replaced by id, clamped and removed', () => {
  const p = emptyPart();
  const lid = { id: 'lid', group: 'arm', axis: 'Y', at: ['w/2', 0, 5], min: 0, max: 90, now: 0 };
  applyLine(p, { param: 'w', value: 40 });
  assert.equal(applyLine(p, { joint: lid }).isNew, true);
  assert.equal(applyLine(p, { joint: { ...lid } }).changed, false);
  assert.equal(applyLine(p, { joint: { ...lid, now: 200 } }).changed, true);
  assert.deepEqual(p.joints, [{ ...lid, now: 90 }]);
  applyLine(p, { joint: { ...lid, now: -5 } });
  assert.equal(p.joints[0].now, 0);
  assert.equal(applyLine(p, { remove: 'w' }).kind, 'error', 'the hinge still uses it');
  assert.equal(applyLine(p, { remove: 'lid' }).changed, true);
  assert.deepEqual(p.joints, []);
  assert.equal(applyLine(p, { remove: 'w' }).changed, true);
});

test('joints and groups that make no sense are refused', () => {
  const p = emptyPart();
  const lid = { id: 'lid', group: 'arm', axis: 'Y', at: [0, 0, 0], min: 0, max: 90, now: 0 };
  for (const more of [{ id: '1' }, { group: undefined }, { axis: 'Q' }, { at: [0, 0] }, { at: [0, null, 0] }, { min: 100 }, { now: 'open' }]) {
    assert.equal(applyLine(p, { joint: { ...lid, ...more } }).kind, 'error');
  }
  assert.equal(applyLine(p, { feature: { id: 'a', type: 'sphere', d: 4, group: 'the arm' } }).kind, 'error');
  assert.deepEqual(p, emptyPart());
  applyLine(p, { joint: lid });
  assert.match(applyLine(p, { joint: { ...lid, id: 'other' } }).text, /"lid" already does/);
});

test('a joint can slide, and only a slide keeps its type', () => {
  const p = emptyPart();
  const pusher = { id: 'pusher', type: 'slide', group: 'pusher', axis: '+X', min: 0, max: 30, now: 0 };
  assert.equal(applyLine(p, { joint: pusher }).isNew, true);
  assert.equal(applyLine(p, { joint: { ...pusher, at: [0, 0, 0] } }).changed, false, 'a slide needs no point');
  applyLine(p, { joint: { ...pusher, now: 200 } });
  assert.deepEqual(p.joints, [{ ...pusher, now: 30 }]);
  assert.match(applyLine(p, { joint: { ...pusher, max: undefined } }).text, /in mm/);
  assert.match(applyLine(p, { joint: { ...pusher, type: 'spin' } }).text, /unknown type "spin"/);
  assert.deepEqual(p.joints, [{ ...pusher, now: 30 }]);

  const lid = { id: 'lid', group: 'arm', axis: 'Y', at: [0, 0, 0], min: 0, max: 90, now: 0 };
  applyLine(p, { joint: { ...lid, type: 'hinge' } });
  assert.equal(JSON.stringify(p.joints[1]), JSON.stringify(lid), 'a hinge is saved as it always was');
  assert.equal(applyLine(p, { joint: lid }).changed, false);
});

const traySlide = { id: 'tray_slide', type: 'slide', group: 'tray', axis: '+X', min: 0, max: 'tray_l' };
const withTray = (joint = {}, source = 'said') => {
  const p = withParams({ tray_l: { label: 'Tray', value: 60, unit: 'mm', source }, gap: { label: 'Gap', value: 5, unit: 'mm', source } });
  assert.equal(applyLine(p, { joint: { ...traySlide, ...joint } }).kind, 'joint');
  return p;
};
const saidSize = (param, value) => ({ param, value, unit: 'mm', source: 'said' });

test('the end of a joint follows a size, and undo and saving keep that', () => {
  const p = withTray({ now: 60 });
  assert.deepEqual(p.joints, [{ ...traySlide, max: 60, now: 60, ends: { max: 'tray_l' } }]);
  assert.equal(applyLine(p, { joint: { ...traySlide, now: 60 } }).changed, false);
  const before = clone(p);
  applyLine(p, saidSize('tray_l', 120));
  assert.deepEqual([p.joints[0].max, p.joints[0].now], [120, 60]);
  assert.equal(before.joints[0].max, 60);
  applyLine(before, saidSize('tray_l', 40));
  assert.deepEqual([before.joints[0].max, before.joints[0].now], [40, 40], 'held between the new ends');

  applyLine(p, { joint: { ...traySlide, max: 30 } });
  assert.equal(Object.hasOwn(p.joints[0], 'ends'), false, 'a plain number follows nothing');
  applyLine(p, saidSize('tray_l', 90));
  assert.equal(p.joints[0].max, 30);
  assert.equal(Object.hasOwn(withTray({ max: '2*in' }).joints[0], 'ends'), false, 'nor does an expression without a size');

  const hinge = withTray({ type: 'hinge', at: [0, 0, 0], min: '-gap', max: 'tray_l+30' });
  applyLine(hinge, saidSize('gap', 10));
  assert.deepEqual([hinge.joints[0].min, hinge.joints[0].max], [-10, 90]);
});

test('an end that makes no sense is refused, and one that a size breaks keeps its last place', () => {
  const p = withTray({ min: 'gap' });
  const refused = (more, text) => assert.match(applyLine(p, { joint: { ...traySlide, ...more } }).text, text);
  refused({ max: 'nope-5' }, /mistake in "max": .*unknown size "nope"/);
  refused({ min: 'tray_l+' }, /mistake in "min": /);
  refused({ min: 'tray_l', max: 'gap' }, /min below max/);
  assert.deepEqual(p.joints[0].ends, { min: 'gap', max: 'tray_l' });
  assert.equal(limitFault(p.joints[0], scopeOf(p)), null);
  applyLine(p, saidSize('gap', 70));
  assert.deepEqual([p.joints[0].min, p.joints[0].max], [5, 60]);
  assert.match(limitFault(p.joints[0], scopeOf(p)), /min below max/);
  applyLine(p, saidSize('tray_l', 100));
  assert.deepEqual([p.joints[0].min, p.joints[0].max], [70, 100]);
});

test('only how far a joint goes and where it stands is taken from a quick line', () => {
  const part = withParams({ deep: { value: 40, unit: 'mm', source: 'said' } });
  const slide = { id: 'tray_slide', type: 'slide', group: 'tray', axis: '-Y', min: 0, max: 'deep-5', now: 10 };
  applyLine(part, { joint: slide });
  const reach = (joint) => reachLine({ joint }, part);
  assert.deepEqual(reach({ id: 'tray_slide', type: 'hinge', group: 'box', axis: '+Z', at: [0, 0, 0], max: 50, now: 25 }).joint, { ...slide, max: 50, now: 25 });
  assert.deepEqual(reach({ id: 'tray_slide', max: 35, now: 0 }).joint, { ...slide, now: 0 }, 'an end that stays keeps following its size');
  assert.equal(reach({ id: 'lid_hinge', max: 50 }), null);
  assert.equal(reachLine({ joint: { id: 'lid_hinge', max: 50 } }, emptyPart()), null);
});

test('a quick line gives a joint only to a piece that is there and has none', () => {
  const part = emptyPart();
  const block = (id, more) => applyLine(part, { feature: { id, type: 'extrude', depth: 5, shape: { kind: 'rect', w: 40, h: 30 }, ...more } });
  block('box');
  block('cover', { group: 'lid' });
  block('tray', { group: 'drawer' });
  block('knob', { group: 'dial', off: true });
  applyLine(part, { joint: { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', max: 60 } });
  const was = clone(part);
  const first = (joint) => firstJointLine({ joint: { axis: '-X', at: [0, 15, 5], max: 100, ...joint } }, part, 'new_1_lid');
  assert.deepEqual(first({ group: 'lid', id: 'mine', now: 50 }).joint, { id: 'new_1_lid', group: 'lid', axis: '-X', at: [0, 15, 5], min: 0, max: 100, now: 0 }, 'shown closed');
  assert.equal(first({ group: 'lid', type: 'slide', at: undefined, axis: '-Y' }).joint.type, 'slide');
  for (const group of [undefined, 'box', 'door', 'drawer', 'dial']) assert.equal(first({ group }), null, String(group));
  for (const wrong of [{ axis: 'up' }, { at: undefined }, { type: 'slide', max: undefined }, { max: -5 }]) assert.equal(first({ group: 'lid', ...wrong }), null, JSON.stringify(wrong));
  assert.deepEqual(part, was);
});

test('a size that only the end of a joint uses counts as used, and is renamed in it', () => {
  const p = withTray({}, 'guess');
  assert.deepEqual([...paramsUsed(p.joints[0], p)], ['tray_l']);
  assert.match(applyLine(p, { remove: 'tray_l' }).text, /still used/);
  assert.deepEqual(dropGuesses(p, ['tray_l', 'gap']), ['gap']);

  const names = {};
  const piece = { steps: [], shared: [], group: 'arm' };
  const send = (line) => lineForPiece(line, piece, p, names).line;
  applyLine(p, send({ param: 'tray_l', value: 25 }));
  const { joint } = send({ joint: { ...traySlide, id: 'arm_slide', group: 'arm', max: 'tray_l-5' } });
  assert.equal(joint.max, 'tray_l_2-5');
});

test('an end that follows a size is scaled once along with the guesses', () => {
  const scaledTo = (value, joint, keepSteps) => {
    const p = withTray(joint, 'guess');
    p.motion = { id: 'open', moves: [{ joint: 'tray_slide', to: p.joints[0].max, s: 1 }] };
    const old = p.params.tray_l;
    applyLine(p, saidSize('tray_l', value));
    scaleGuesses(p, 'tray_l', old, 60, new Set(), keepSteps);
    const { max, now, ends } = p.joints[0];
    return [max, now, ends.max, p.motion.moves[0].to];
  };
  assert.deepEqual(scaledTo(120, { now: 20 }), [120, 40, 'tray_l', 120]);
  assert.deepEqual(scaledTo(30, { now: 60 }), [30, 30, 'tray_l', 30], 'fully open stays fully open');
  assert.deepEqual(scaledTo(120, { max: 'tray_l-10' }), [100, 0, 'tray_l-20', 100]);
  assert.deepEqual(scaledTo(120, { max: 'tray_l-gap' }), [110, 0, 'tray_l-gap', 110]);
  assert.deepEqual(scaledTo(120, { max: 'tray_l-gap' }, new Set(['tray_slide'])).slice(0, 3), [110, 0, 'tray_l-gap'], 'just sent by Claude');
});

test('an end follows a size that was measured on a picture, also when nothing is scaled', () => {
  const measured = (source, others = 'guess', longest = 60) => {
    const p = withTray({ now: 20 }, source);
    p.params.gap.source = others;
    const old = p.params.tray_l;
    p.params.tray_l = { ...old, value: 120, source: 'tap' }; // set in place, as the page does
    const scaled = scaleGuesses(p, 'tray_l', old, longest);
    return [p.joints[0].max, p.joints[0].now, scaled];
  };
  assert.deepEqual(measured('said'), [120, 20, []]);
  assert.deepEqual(measured('guess', 'said'), [120, 20, []], 'another length is known');
  assert.deepEqual(measured('guess', 'guess', 600), [120, 20, []], 'a small part of the whole');
  assert.deepEqual(measured('guess'), [120, 40, ['gap']]);
});

test('sizes said in one breath move an end once', () => {
  const p = withTray({ max: 'tray_l-gap', now: 55 });
  applySizes(p, [saidSize('tray_l', 10), saidSize('gap', 2)], 60);
  assert.deepEqual([p.joints[0].max, p.joints[0].now], [8, 8]);
  const q = withTray({ max: 'tray_l-gap', now: 20 }, 'guess');
  applySizes(q, [saidSize('tray_l', 30), saidSize('gap', 4)], 60);
  assert.deepEqual([q.joints[0].max, q.joints[0].now], [26, 10]);
});

test('an end that only followed a size is no change of the joint', () => {
  const was = withTray();
  const now = clone(was);
  now.params.tray_l.value = 120;
  fitLimits(now);
  assert.equal(now.joints[0].max, 120);
  const line = { joint: { ...traySlide, max: 'tray_l-5' } };
  assert.deepEqual(stillWanted([line], was, now), [line]);
  assert.deepEqual(changedNames(was, now), { steps: [], joints: [], ties: [], sizes: ['Tray'] });
});

test('a joint keeps the group that carries it, and no group carries itself', () => {
  const p = emptyPart();
  const joint = (group, on) => applyLine(p, { joint: { id: `${group}_slide`, type: 'slide', group, ...(on !== undefined && { on }), axis: '+X', max: 30 } });
  assert.equal(joint('pusher', 'arm').isNew, true);
  assert.equal(p.joints[0].on, 'arm');
  assert.equal(joint('pusher', 'arm').changed, false);
  assert.match(joint('pusher', 'pusher').text, /carry itself/);
  assert.match(joint('pusher', 'the arm').text, /no usable group name in "on"/);
  assert.match(joint('arm', 'pusher').text, /in a circle/);
  assert.equal(joint('arm', 'base').changed, true);
  assert.match(joint('base', 'pusher').text, /in a circle/);
  assert.deepEqual(p.joints.map((j) => j.on), ['arm', 'base']);
  joint('pusher', null);
  assert.equal(Object.hasOwn(p.joints[0], 'on'), false);
  assert.equal(joint('base', 'pusher').changed, true, 'nothing carries the pusher any more');

  applyLine(p, { param: 'arm', value: 40 }); // a size with the name of a group
  assert.equal(applyLine(p, { remove: 'arm' }).changed, true, '"on" is not a use of a size');
});

test('a joint works while its group has a step that is not hidden', () => {
  const p = emptyPart();
  const ids = () => workingJoints(p).map((j) => j.id);
  const step = (id, group) => applyLine(p, { feature: { id, type: 'sphere', d: 4, group } });
  for (const id of ['lid', 'arm']) applyLine(p, { joint: { id, group: id, axis: 'Y', at: [0, 0, 0] } });
  step('base');
  assert.deepEqual(ids(), []);
  step('top', 'lid');
  step('knob', 'lid');
  step('lever', 'arm');
  assert.deepEqual(ids(), ['lid', 'arm']);
  p.features.find((f) => f.id === 'top').off = true;
  applyLine(p, { remove: 'lever' });
  assert.deepEqual(ids(), ['lid']);
  p.features.find((f) => f.id === 'knob').off = true;
  assert.deepEqual(ids(), []);
  assert.equal(p.joints.length, 2);
  delete p.joints; // as in parts saved before there were joints
  assert.deepEqual(ids(), []);
});

test('a part saved before joints existed still takes one', () => {
  const p = { name: 'old', params: { w: { label: 'w', value: 4, unit: 'mm', source: 'said' } }, features: [], notes: [] };
  assert.equal(applyLine(p, { remove: 'w' }).changed, true);
  applyLine(p, { joint: { id: 'lid', group: 'arm', axis: 'Y', at: [0, 0, 0], min: 0, max: 90, now: 30 } });
  assert.equal(p.joints[0].now, 30);
});

const linkage = (name) => JSON.parse(readFileSync(new URL(`linkages/${name}.json`, import.meta.url), 'utf8'));
// The part as Claude's lines make it, one after the other.
function sent({ params, features, joints, ties }) {
  const p = emptyPart();
  const lines = [...Object.entries(params).map(([param, size]) => ({ param, ...size })), ...features.map((feature) => ({ feature })), ...joints.map((joint) => ({ joint })), ...ties.map((tie) => ({ tie }))];
  for (const line of lines) assert.equal(applyLine(p, line).changed, true, JSON.stringify(line));
  return p;
}

test('ties are kept with the part, and move what they join', () => {
  for (const [name, id, to, moved] of [['engine', 'crank_turn', 90, 'piston_slide'], ['gears', 'small_turn', 90, 'big_turn'], ['lamp', 'lower_hinge', 30, 'head_hinge']]) {
    const given = linkage(name);
    const p = sent(given);
    assert.deepEqual(p.ties, given.ties, name);
    const { values, stuck } = drive(mechanismOf(p), Object.fromEntries(p.joints.map((j) => [j.id, j.now])), id, to);
    assert.equal(stuck, null, name);
    assert.ok(Math.abs(values[id] - to) < 1e-6 && Math.abs(values[moved]) > 1, `${name}: ${JSON.stringify(values)}`);
  }
});

test('a tie is replaced by id, and removed by itself or with the joints it needs', () => {
  const p = sent(linkage('engine'));
  const [pin] = clone(p.ties);
  assert.deepEqual(applyLine(p, { tie: clone(pin) }), { kind: 'tie', id: 'wrist_pin', changed: false });
  assert.deepEqual(applyLine(p, { tie: { ...pin, along: '-X' } }), { kind: 'tie', id: 'wrist_pin', changed: true, isNew: false });
  assert.deepEqual(p.ties, [{ ...pin, along: '-X' }]);
  assert.deepEqual(applyLine(p, { tie: { id: 'mesh', joints: ['crank_turn', 'rod_swing'], ratio: 'throw/rod_len' } }), { kind: 'tie', id: 'mesh', changed: true, isNew: true });
  assert.deepEqual(applyLine(p, { remove: 'mesh' }), { kind: 'remove', id: 'mesh', changed: true });
  applyLine(p, { tie: { id: 'mesh', joints: ['crank_turn', 'rod_swing'], ratio: 2 } });
  applyLine(p, { remove: 'rod_swing' });
  assert.deepEqual(p.ties.map((t) => t.id), ['wrist_pin'], 'the piston still has its joint');
  applyLine(p, { remove: 'piston_slide' });
  assert.equal(Object.hasOwn(p, 'ties'), false);
  assert.equal(applyLine(p, { remove: 'wrist_pin' }).kind, 'ignored');
});

test('ties that make no sense are refused, and the error names what is missing', () => {
  const p = sent({ ...linkage('engine'), ties: [] });
  applyLine(p, { feature: { id: 'foot', type: 'sphere', d: 4, group: 'foot' } });
  applyLine(p, { feature: { id: 'cap', type: 'sphere', d: 4, group: 'cap' } });
  const before = clone(p);
  const pin = { id: 'pin', groups: ['rod', 'piston'], at: [0, 0, 0] };
  const mesh = { id: 'mesh', joints: ['crank_turn', 'rod_swing'], ratio: 2 };
  for (const [tie, text] of [
    [{ ...pin, id: '1' }, /no usable id/], [[], /no usable id/],
    [{ id: 'pin' }, /needs "groups"/], [{ ...pin, groups: ['rod'] }, /needs "groups"/], [{ ...pin, joints: mesh.joints }, /both/],
    [{ ...pin, groups: ['rod', 'rod'] }, /"rod" twice/], [{ ...pin, groups: ['rod', 'arm'] }, /group "arm", which is not in the part/],
    [{ ...pin, groups: ['foot', 'cap'] }, /joint that moves "foot" or "cap"/],
    [{ ...pin, at: undefined }, /needs "at"/], [{ ...pin, at: [0, 0] }, /needs "at"/], [{ ...pin, at: [0, null, 0] }, /mistake in "at"/], [{ ...pin, at: ['nope', 0, 0] }, /"at".*unknown size "nope"/],
    [{ ...pin, along: 'Q' }, /unknown axis "Q"/],
    [{ ...pin, along: [0, 0, 0] }, /mistake in "along": the direction \[0, 0, 0\] points nowhere/], [{ ...pin, along: [1, 0] }, /"along".*three numbers/],
    [{ ...pin, along: ['nope', 0, 1] }, /"along".*unknown size "nope"/],
    [{ ...mesh, joints: ['crank_turn'] }, /needs "joints"/], [{ ...mesh, joints: ['crank_turn', 'crank_turn'] }, /"crank_turn" twice/],
    [{ ...mesh, joints: ['crank_turn', 'lid'] }, /joint "lid", which is not in the part/],
    [{ ...mesh, ratio: undefined }, /needs "ratio"/], [{ ...mesh, ratio: 'nope/2' }, /"ratio".*unknown size "nope"/],
    [{ ...mesh, follows: [[0, 0], [90, 5]] }, /both "ratio" and "follows"/],
    ...[[[0, 0]], [[0, 0], [90]], 'cam', {}].map((follows) => [{ ...mesh, ratio: undefined, follows }, /needs "follows" as at least two pairs/]),
    [{ ...mesh, ratio: undefined, follows: [[0, 0], [90, 5], [90, 6]] }, /"follows".*must rise, but 90 comes after 90/],
    [{ ...mesh, ratio: undefined, follows: [[0, 0], [90, 'nope']] }, /"follows".*unknown size "nope"/],
  ]) {
    const res = applyLine(p, { tie });
    assert.equal(res.kind, 'error', JSON.stringify(tie));
    assert.match(res.text, text);
  }
  assert.deepEqual(p, before);
  assert.equal(applyLine(p, { tie: { ...pin, groups: ['foot', 'rod'] } }).isNew, true, 'one of the two may stand still');
});

test('a tie with a table is kept through saving, undo, scaling and turning round', () => {
  const follows = [[0, 0], [90, 'lift'], [180, 'lift'], [360, 0]];
  const p = sent({
    params: { lift: { value: 12, unit: 'mm', source: 'said' } },
    features: [],
    joints: [...['cam', 'wheel'].map((id) => ({ id, group: id, axis: 'Z', at: [0, 0, 0], min: -360, max: 360 })), { id: 'rod', type: 'slide', group: 'rod', axis: 'X', min: -30, max: 30 }],
    ties: [],
  });
  const before = clone(p);
  const tie = { id: 'lift_by', joints: ['cam', 'rod'], follows };
  assert.equal(applyLine(p, { tie: clone(tie) }).isNew, true);
  assert.deepEqual(JSON.parse(JSON.stringify(p)).ties, [tie]);
  assert.equal(applyLine(p, { tie: clone(tie) }).changed, false);
  assert.match(applyLine(p, { remove: 'lift' }).text, /still used/);
  assert.equal(withoutChange(p, before, p).ties, undefined);

  const other = clone(p);
  applyLine(other, { tie: { ...tie, follows: [[0, 0], [360, 5]] } });
  assert.deepEqual(withoutChange(other, p, other).ties, [tie]);

  applyLine(p, { tie: { id: 'plain', joints: ['cam', 'rod'], follows: [[0, 0], [90, 5], [360, '2+3']] } });
  applyLine(p, { tie: { id: 'pushed', joints: ['rod', 'cam'], follows: [[0, 0], [10, 45]] } });
  applyLine(p, { tie: { id: 'step', joints: ['cam', 'wheel'], follows: [[0, 0], [270, 0], [360, 90]] } });
  scaleWhole(p, 2);
  assert.equal(p.params.lift.value, 24);
  assert.deepEqual(p.ties.map((t) => t.follows), [follows, [[0, 0], [90, 10], [360, '4+6']], [[0, 0], [20, 45]], [[0, 0], [270, 0], [360, 90]]]);

  const turned = turnedRound('the rod slides the wrong way', { ...p, features: [{ id: 'rod_body', group: 'rod' }], ties: [tie] });
  assert.deepEqual(turned.turns.map((t) => t.line), [{ tie: { ...tie, follows: [[0, 0], [90, '-(lift)'], [180, '-(lift)'], [360, 0]] } }]);
});

test('a size that only a tie uses is kept, and the names in a tie are not sizes', () => {
  const p = sent({ ...linkage('gears'), ties: [] });
  applyLine(p, { param: 'teeth', value: 2, unit: '' });
  applyLine(p, { param: 'big_turn', value: 2 });
  applyLine(p, { tie: { id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: '-1/teeth' } });
  assert.equal(applyLine(p, { remove: 'teeth' }).kind, 'error');
  assert.deepEqual(dropGuesses(p, ['teeth', 'big_turn']), ['big_turn']);
});

test('a tie of three joints is checked, and its last joint is the one that is moved', () => {
  const p = sent({
    params: { teeth: { value: 20, source: 'said' } },
    features: ['a', 'b', 'c'].map((id) => ({ id: `${id}_body`, group: id, type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' })),
    joints: ['a', 'b', 'c'].map((id) => ({ id, group: id, axis: 'Z', at: [0, 0, 0], min: -90, max: 90 })),
    ties: [{ id: 'both', joints: ['a', 'b', 'c'], ratios: [0.5, '10/teeth'] }],
  });
  const tie = { ...p.ties[0] };
  assert.deepEqual(tie, { id: 'both', joints: ['a', 'b', 'c'], ratios: [0.5, '10/teeth'] });
  assert.equal(applyLine(p, { tie }).changed, false);
  assert.deepEqual(p.joints.map((j) => movedByTie(j, p)), [false, false, true]);
  assert.deepEqual(jointsNamed('everything', p).map((j) => j.id), ['a', 'b']);
  assert.match(applyLine(p, { remove: 'teeth' }).text, /still used/);
  assert.deepEqual(lineForPiece({ tie }, { steps: [], shared: [], group: 'b' }, p, { sizes: new Map([['teeth', 'teeth_2']]) }).line.tie.ratios, [0.5, '10/teeth_2']);
  for (const [bad, text] of [
    [{ ...tie, joints: ['a', 'b', 'a'] }, /joint "a" twice/], [{ ...tie, joints: ['a', 'b', 'x'] }, /names joint "x"/],
    [{ ...tie, ratios: undefined }, /needs "ratios"/], [{ ...tie, ratios: [1] }, /needs "ratios"/], [{ ...tie, ratios: [1, 'nope'] }, /"ratios".*unknown size "nope"/],
    [{ ...tie, ratio: 1 }, /three joints/], [{ ...tie, joints: ['a', 'c'] }, /"ratios", which is for three/],
  ]) assert.match(applyLine(p, { tie: bad }).text, text);
  assert.deepEqual(p.ties, [tie]);
  const [turned] = turnedRound('the c turns the wrong way', p).turns;
  assert.deepEqual(turned.line.tie.ratios, [-0.5, '-(10/teeth)']);
  assert.equal(turnedRound('the b turns the wrong way', p), null);
});

test('the first real length scales a pin, and a ratio only between a turn and a slide', () => {
  const p = sent({
    params: { length: { value: 100, unit: 'mm', source: 'guess' } },
    features: [],
    joints: [...['gear', 'wheel'].map((id) => ({ id, group: id, axis: 'Z', at: [0, 0, 0] })), { id: 'rack', type: 'slide', group: 'rack', axis: 'X', max: 30 }],
    ties: [
      { id: 'pin', groups: ['gear', 'rack'], at: [10, 'length/2', 0] },
      { id: 'mesh', joints: ['gear', 'wheel'], ratio: -0.5 },
      { id: 'out', joints: ['gear', 'rack'], ratio: 0.2 },
      { id: 'back', joints: ['rack', 'gear'], ratio: '10/2' },
      { id: 'kept', joints: ['gear', 'rack'], ratio: 0.2 },
    ],
  });
  const old = p.params.length;
  applyLine(p, { param: 'length', value: 200, source: 'said' });
  scaleGuesses(p, 'length', old, 100, new Set(), new Set(['kept']));
  assert.deepEqual(p.ties.map((t) => t.at ?? t.ratio), [[20, 'length/2', 0], -0.5, 0.4, 2.5, 0.2]);
});

test('an answer about one piece may only send and remove the ties of that piece', () => {
  const p = sent(linkage('engine'));
  const [pin] = p.ties;
  const ask = (line, group) => lineForPiece(line, { steps: [], shared: [], group }, p, {});
  assert.deepEqual(ask({ tie: pin }, 'rod').line, { tie: pin });
  assert.match(ask({ tie: pin }, 'wheel').reason, /does not hold this piece/);
  assert.match(ask({ tie: { ...pin, groups: ['wheel', 'rod'] } }, 'wheel').reason, /belongs to other pieces/);
  assert.deepEqual(ask({ remove: 'wrist_pin' }, 'piston').line, { remove: 'wrist_pin' });
  assert.match(ask({ remove: 'wrist_pin' }, 'wheel').reason, /belongs to other pieces/);
});

test('a note that is already there changes nothing', () => {
  const p = emptyPart();
  assert.equal(applyLine(p, { note: 'It is a stapler.' }).changed, true);
  assert.equal(applyLine(p, { note: 'It is a stapler.' }).changed, false);
  assert.deepEqual(p.notes, ['It is a stapler.']);
});

test('a removed note stays out, and other notes still come in', () => {
  const p = emptyPart();
  const long = 'x'.repeat(400);
  for (const note of ['It is brass.', 'It has a slot.', long]) applyLine(p, { note });
  forgetNotes(p, ['It is brass.']);
  forgetNotes(p, [p.notes[1]]);
  assert.deepEqual(p.notes, ['It has a slot.']);
  assert.equal(applyLine(p, { note: 'It is brass.' }).changed, false);
  assert.equal(applyLine(p, { note: long }).changed, false);
  assert.equal(applyLine(p, { note: 'It is steel.' }).changed, true);
  assert.deepEqual(p.notes, ['It has a slot.', 'It is steel.']);
});

test('the "to" of a spring names a group, and that of a path holds sizes', () => {
  const p = { params: { lever: { value: 5, unit: 'mm' } }, features: [], joints: [] };
  assert.deepEqual([...paramsUsed({ id: 's', type: 'spring', d: 4, to: 'lever' }, p)], []);
  assert.deepEqual([...paramsUsed({ id: 'e', type: 'extrude', shape: { kind: 'path', start: [0, 0], to: [['lever', 0]] } }, p)], ['lever']);
});

test('plainSizes lists the main dimensions of a step that are plain numbers', () => {
  const told = (f) => plainSizes(f).map(({ label, value }) => `${label} ${value}`).join(', ');
  assert.deepEqual(plainSizes({ id: 'feet', type: 'cylinder', at: [58, 0, 0], d: 18, h: 5, blend: 3, repeat: { circle: { count: 4, angle: 360 } } }), [
    { path: ['d'], label: 'diameter', value: 18 },
    { path: ['h'], label: 'height', value: 5 },
  ]);
  assert.equal(told({ type: 'hole', at: [0, 0, 5], d: 4.5, depth: 'through' }), 'diameter 4.5');
  assert.equal(told({ type: 'hole', d: 'hole_d', depth: 6 }), 'depth 6');
  const plate = { type: 'extrude', at: [1, 2, 3], depth: 4, shape: { kind: 'rect', w: 32, h: 24, r: 6, c: [5, 5] } };
  assert.equal(told(plate), 'width 32, length 24, depth 4, corner radius 6');
  assert.equal(told({ ...plate, axis: '-Y' }), 'width 32, height 24, depth 4, corner radius 6', 'it stands up');
  assert.equal(told({ ...plate, depth: 'plate_t+2', shape: { kind: 'slot', len: 49, w: 18, angle: 90 } }), 'length 49, width 18');
  assert.equal(told({ ...plate, shape: { ...plate.shape, r: 0 } }), 'width 32, length 24, depth 4');
  assert.equal(told({ ...plate, shape: { kind: 'gear', teeth: 24, module: 2 } }), 'module 2, depth 4', 'teeth are no length');
  assert.equal(told({ ...plate, shape: { kind: 'rack', teeth: 10, module: 2, h: 8 } }), 'bar height 8, module 2, depth 4');
  const box = plainSizes({ ...plate, hollow: { t: 2, open: ['+Z'] } });
  assert.deepEqual(box[3], { path: ['hollow', 't'], label: 'wall thickness', value: 2 }, 'before the corner radius');
  assert.equal(told({ type: 'cylinder', d: 'base_d', h: 'base_h', hollow: { t: 'wall' } }), '');
  assert.equal(told({ type: 'shell', t: 2 }), 'wall thickness 2');
  assert.equal(told({ type: 'sheet', t: 2, corners: 0.5, rows: [] }), 'thickness 2');
  assert.equal(told({ type: 'fillet', r: 3, edges: 'all' }), 'radius 3');
  assert.equal(told({ type: 'thread', d: 30, pitch: 4, h: 12, depth: 1.5 }), 'diameter 30, length 12, ridge height 1.5');
  const gear = { type: 'gear', teeth: 24, module: 2, h: 8, bore: 6, turn: 7.5 };
  assert.equal(told(gear), 'number of teeth 24, module 2, height 8, bore 6');
  assert.deepEqual(plainSizes(gear).map(({ unit }) => unit), ['', undefined, undefined, undefined], 'the teeth are a count and no length');
  assert.equal(told({ type: 'rack', axis: '+X', face: '+Y', teeth: 18, module: 2, w: 8, back: 6 }), 'number of teeth 18, module 2, width 8, back height 6');
  assert.equal(told({ type: 'gear', inside: true, teeth: 48, module: 1.5, od: 85, h: 8 }), 'number of teeth 48, module 1.5, outer diameter 85, height 8');
  assert.equal(told({ type: 'copy', of: 'left', mirror: 'X' }), '');
});

test('nameSize turns a plain number of a step into a size of its own', () => {
  const p = emptyPart();
  const box = { id: 'box', type: 'extrude', depth: 'box_h', shape: { kind: 'rect', w: 32, h: 24 }, hollow: { t: 2, open: ['+Z'] } };
  p.features = [box, { id: 'box_width', type: 'fillet', r: 1 }];
  const typed = (value) => ({ label: 'Box width', value, unit: 'mm', source: 'typed' });
  const name = nameSize(p, { id: 'box', path: ['shape', 'w'] }, typed(40));
  assert.equal(name, 'box_width_2', 'a step has the first name');
  assert.deepEqual(p.params, { box_width_2: typed(40) });
  assert.deepEqual(p.features[0], { ...box, shape: { ...box.shape, w: name } });
  assert.equal(box.shape.w, 32, 'the step from before is left alone, for Undo');
  assert.equal(nameSize(p, { id: 'box', path: ['hollow', 't'] }, typed(3)), 'box_wall_thickness');
  assert.equal(nameSize(p, { id: 'box', path: ['shape', 'w'] }, typed(50)), null, 'it is no plain number any more');
  assert.equal(nameSize(p, { id: 'gone', path: ['d'] }, typed(50)), null);
  const long = 'a'.repeat(40);
  p.features.push({ id: long, type: 'extrude', depth: 5, shape: { kind: 'polygon', d: 8 } });
  const { length } = nameSize(p, { id: long, path: ['shape', 'd'] }, typed(9));
  assert.ok(length <= 40, 'short enough for a size');
});

test('plainEdit reads a sentence about a plain number of one step', () => {
  const rect = (w, h) => ({ kind: 'rect', w, h });
  const arm = { ...withParams({ base_d: { label: 'Base diameter', value: 100, unit: 'mm', source: 'guess' } }), features: [
    { id: 'base', type: 'cylinder', d: 'base_d', h: 50 },
    { id: 'feet', type: 'cylinder', at: [58, 0, 0], d: 18, h: 5, repeat: { circle: { count: 4 } } },
    { id: 'elbow_pin', type: 'cylinder', axis: '-Y', d: 7.6, h: 7 },
    { id: 'table_holes', type: 'hole', axis: '-Z', at: [58, 0, 5], d: 4.5, depth: 'through' },
    { id: 'horn_holes', type: 'hole', axis: '-Z', at: [0, 0, 50], d: 2.5, depth: 4 },
  ] };
  const shelf = { ...emptyPart(), features: [
    { id: 'board', type: 'extrude', depth: 12, shape: rect(80, 200) },
    { id: 'tray', type: 'extrude', depth: 6, shape: rect(90, 40) },
    { id: 'back_panel', type: 'extrude', axis: '+Y', depth: 3, shape: rect(80, 60) },
    { id: 'pocket', type: 'extrude', op: 'cut', axis: '-Z', depth: 4, shape: rect(20, 30) },
    { id: 's1', label: 'Drain', type: 'hole', d: 9, depth: 12 },
    { id: 'knob', type: 'cylinder', d: 20, d2: 14, h: 15 },
    { id: 'left_hook', type: 'cylinder', group: 'hook', d: 6, h: 20 },
    { id: 'right_hook', type: 'cylinder', group: 'hook', d: 6, h: 20 },
  ] };
  const cases = [
    [arm, 'make the feet 10 mm tall', 'feet', ['h'], 10],
    [arm, 'can you make the feet 1 cm tall?', 'feet', ['h'], 1, 'cm'],
    [arm, 'the feet should be 20 mm across', 'feet', ['d'], 20],
    [arm, 'the radius of the feet is 10 mm', 'feet', ['d'], 20],
    [arm, 'make the feet 2 mm taller', 'feet', ['h'], 7],
    [arm, 'make the table holes 6 mm', 'table_holes', ['d'], 6],
    [arm, 'make the table holes 1 mm bigger', 'table_holes', ['d'], 5.5],
    [arm, 'make the horn holes 6 mm deep', 'horn_holes', ['depth'], 6],
    [arm, 'make the elbow pin 9 mm long', 'elbow_pin', ['h'], 9],
    [shelf, 'make the board 18 mm high', 'board', ['depth'], 18],
    [shelf, 'make the board 90 mm wide', 'board', ['shape', 'w'], 90],
    [shelf, 'make the back panel 70 mm tall', 'back_panel', ['shape', 'h'], 70],
    [shelf, 'make the pocket 5 mm deep', 'pocket', ['depth'], 5],
    [shelf, 'the drain is 11 mm', 's1', ['d'], 11],
  ];
  for (const [part, said, id, path, value, unit = 'mm'] of cases) {
    assert.equal(quickEdits(said, part), null, said);
    const { label, ...found } = plainEdit(said, part) ?? {};
    assert.deepEqual(found, { id, path, value, unit }, said);
    const before = clone(part);
    const now = clone(part);
    const undo = clone(now);
    const name = nameSize(now, found, { label, value, unit, source: 'said' });
    assert.deepEqual(now.params, { ...before.params, [name]: { label, value, unit, source: 'said' } }, said);
    const field = path.reduce((v, key) => v[key], now.features.find((f) => f.id === id));
    assert.equal(field, name);
    assert.deepEqual(now.features.filter((f) => f.id !== id), before.features.filter((f) => f.id !== id), `${said}: nothing else changes`);
    assert.deepEqual([undo, part], [before, before], `${said}: the part from before is left alone, for Undo`);
  }
  assert.equal(plainEdit('make the table holes 0.25', arm, 'in')?.unit, 'in');

  const toClaude = [
    [arm, 'make the holes 6 mm', 'two steps are holes'],
    [arm, 'make the feet 10 mm', 'tall or across'],
    [arm, 'make the feet 2 mm bigger', 'tall or across'],
    [arm, 'make the feet 30 degrees tall', 'no length'],
    [arm, 'make the table holes 6 mm deep', 'they go right through'],
    [arm, 'make the elbow pin 9 mm tall', 'it lies down'],
    [arm, 'are the feet 10 mm tall?', 'a question'],
    [arm, "don't make the feet 10 mm tall", 'a denial'],
    [arm, 'make the front feet 10 mm tall', 'only some of them'],
    [arm, 'make the feet 10 mm from the edge', 'a place'],
    [arm, 'add feet 10 mm tall', 'new ones'],
    [arm, 'make the feet on the base 10 mm tall', 'two names'],
    [shelf, 'make the hook 30 mm tall', 'two steps'],
    [shelf, 'make the knob 18 mm across', 'a cone has two diameters'],
    [shelf, 'make the tray 100 mm long', 'its width is the longer side'],
    [shelf, 'make it 10 mm tall', 'no name'],
  ];
  for (const [part, said, reason] of toClaude) assert.equal(plainEdit(said, part), null, `${said}: ${reason}`);
  const named = { ...arm, params: { ...arm.params, foot_h: { label: 'Rear foot height', value: 5, unit: 'mm', source: 'guess' } } };
  assert.equal(plainEdit('make the feet 10 mm tall', named), null, 'a named size fits as well');
});

test('a remark about a piece ahead of a size of "it" is read to an end', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const said = 'The top edge feels too low. New part. It is a round lid 40 mm wide.';
  const top = { id: 'top', type: 'cylinder', d: 20, h: 10 };
  const named = { ...withParams({ top_d: size('Top diameter', 20), top_h: size('Top height', 10) }), features: [{ ...top, d: 'top_d', h: 'top_h' }] };
  assert.equal(quickEdits(said, named), null);
  assert.equal(plainEdit(said, { ...emptyPart(), features: [top] }), null);
});

test('withTyped keeps typed sizes in a step that an answer sends with the old numbers', () => {
  const p = withParams({ pin_diameter: { label: 'Pin diameter', value: 20, unit: 'mm', source: 'typed' } });
  const typed = new Map([['pin_diameter', { id: 'pin', path: ['d'] }], ['taken_back', { id: 'pin', path: ['h'] }]]);
  const pin = { id: 'pin', type: 'cylinder', d: 30, h: 8 };
  assert.deepEqual(withTyped(pin, typed, p), { ...pin, d: 'pin_diameter' });
  assert.deepEqual(withTyped({ ...pin, id: 'peg' }, typed, p), { ...pin, id: 'peg' });
  const square = { id: 'pin', type: 'extrude', depth: 8, shape: { kind: 'rect', w: 9, h: 9 } };
  assert.deepEqual(withTyped(square, typed, p), square, 'it has no such field now');
});

test('paramsUsed finds names inside nested expressions', () => {
  const p = withParams({ w: {}, t: {}, base: {} });
  assert.deepEqual([...paramsUsed({ id: 'x', type: 'sphere', group: 'base', d: 't' }, p)], ['t'], 'a group name is not a size');
  assert.deepEqual([...paramsUsed({ id: 'base', type: 'extrude', depth: 't*2', shape: { kind: 'rect', w: 'w/2', h: 4 } }, p)].sort(), ['t', 'w']);
});

test('a copy is a step, and the group it copies is not a size', () => {
  const p = withParams({ left: { label: 'left', value: 40, unit: 'mm', source: 'guess' }, gap: { label: 'gap', value: 5, unit: 'mm', source: 'guess' } });
  const copy = { id: 'right_bud', type: 'copy', of: 'left', group: 'right', shift: ['gap', 0, 10] };
  assert.equal(applyLine(p, { feature: copy }).isNew, true);
  assert.deepEqual([...paramsUsed(copy, p)], ['gap']);
  scaleGuesses(p, 'left', { ...p.params.left, value: 20 }, 20); // still a guess, so nothing happens
  assert.deepEqual(p.features[0], copy);
  p.params.left = { ...p.params.left, value: 80, source: 'said' };
  scaleGuesses(p, 'left', { value: 40, unit: 'mm', source: 'guess' }, 40);
  assert.deepEqual(p.features[0], { ...copy, shift: ['gap', 0, 20] });
  // An answer about one piece gives its size "left" another name, and the group keeps its own.
  const line = { feature: { ...copy, shift: ['left', 0, 0] } };
  const names = { sizes: new Map([['left', 'left_2']]) };
  const { feature } = lineForPiece(line, { steps: ['right_bud'], shared: [], group: 'right' }, p, names).line;
  assert.deepEqual([feature.of, feature.shift[0]], ['left', 'left_2']);
});

test('the sizes that are still guesses are told in one short sentence', () => {
  const labels = ['Wall thickness', 'Hole diameter', 'Lid height', 'Pin width'];
  const told = (count) => {
    const p = withParams(Object.fromEntries(labels.map((label, i) => [`p${i}`, { label, source: i < count ? 'guess' : 'said' }])));
    p.params.stray = { label: 'Stray size', source: 'guess' };
    p.features = labels.map((_, i) => ({ id: `f${i}`, type: 'cylinder', d: `p${i}`, h: 2 }));
    return guessesText(p);
  };
  assert.deepEqual([0, 1, 2, 3, 4].map(told), [
    '',
    'Wall thickness is still a guess.',
    'Wall thickness and hole diameter are still guesses.',
    'Wall thickness, hole diameter and 1 other are still guesses.',
    'Wall thickness, hole diameter and 2 others are still guesses.',
  ]);
});

test('only guesses that nothing uses are dropped, and only used ones are open', () => {
  const guess = { source: 'guess' };
  const p = withParams({ own: guess, shared: guess, hinge: guess, said: { source: 'said' }, stray: guess });
  p.features = [{ id: 'peg', type: 'cylinder', d: 'shared', h: 2 }];
  p.joints = [{ id: 'lid', group: 'arm', axis: 'Y', at: ['hinge', 0, 0] }];
  assert.deepEqual(openGuesses(p).map(([name]) => name), ['shared', 'hinge']);
  assert.deepEqual(dropGuesses(p, ['own', 'shared', 'hinge', 'said', 'unknown']), ['own']);
  assert.deepEqual(Object.keys(p.params), ['shared', 'hinge', 'said', 'stray']);
});

test('lines are delivered as they complete, whatever the chunking', () => {
  const text = '```json\n{"say":"hi"}\n{"feature":{"id":"a",\n "type":"hole"}}\nnot json\n{"ask":"x"}\n```';
  for (const chunk of [1, 3, 7, 1000]) {
    const got = [];
    const reader = lineReader((o) => got.push(o));
    for (let i = chunk; i < text.length + chunk; i += chunk) reader.push(text.slice(0, i));
    reader.push(text, true);
    assert.deepEqual(got, [{ say: 'hi' }, { feature: { id: 'a', type: 'hole' } }, { ask: 'x' }]);
  }
  const got = [];
  const reader = lineReader((o) => got.push(o));
  reader.push('{"say":"a"}\n{"say":"b"');
  assert.equal(got.length, 1);
  reader.push('{"say":"a"}\n{"say":"b"}', true);
  assert.equal(got.length, 2);
});

test('one badly closed line does not take the rest of the answer with it', () => {
  const text = '{"say":"hi"}\n{"feature":{"id":"base","to":[[1,2]]}}}}\n{"param":"w","value":3}\n{"feature":{"id":"x",,}}\n{"note":"n"}\n{"ask":"y"}]';
  for (const chunk of [1, 7, 400]) {
    const got = [];
    const bad = [];
    const reader = lineReader((o) => got.push(o), (t) => bad.push(t));
    for (let i = chunk; i < text.length; i += chunk) reader.push(text.slice(0, i));
    reader.push(text, true);
    assert.deepEqual(got, [{ say: 'hi' }, { feature: { id: 'base', to: [[1, 2]] } }, { param: 'w', value: 3 }, { note: 'n' }, { ask: 'y' }]);
    assert.equal(bad.length, 1);
    assert.match(bad[0], /^\{"feature":\{"id":"x"/);
  }
});

test('spoken sizes', () => {
  const one = (t) => {
    const { sizes } = readSizes(t);
    assert.equal(sizes.length, 1, `${t}: ${JSON.stringify(sizes)}`);
    return [Math.round(sizes[0].value * 1e6) / 1e6, sizes[0].unit];
  };
  assert.deepEqual(one("it's 40 millimeters wide"), [40, 'mm']);
  assert.deepEqual(one('12.5mm.'), [12.5, 'mm']);
  assert.deepEqual(one('three eighths of depth'), [0.375, null]);
  assert.deepEqual(one('two and a half inches'), [2.5, 'in']);
  assert.deepEqual(one('an inch and a quarter'), [1.25, 'in']);
  assert.deepEqual(one('1 1/2"'), [1.5, 'in']);
  assert.deepEqual(one('1-1/2 inch'), [1.5, 'in']);
  assert.deepEqual(one('forty-two mm'), [42, 'mm']);
  assert.deepEqual(one('one hundred and twenty mm'), [120, 'mm']);
  assert.deepEqual(one('six point three five'), [6.35, null]);
  assert.deepEqual(one('half an inch'), [0.5, 'in']);
  assert.deepEqual(one('5/16 inch'), [0.3125, 'in']);
  assert.deepEqual(one('overall width 1,200 mm'), [1200, 'mm']);
  assert.deepEqual(one('1,234,567.5'), [1234567.5, null]);
  assert.deepEqual(one('overall width six feet'), [72, 'in']);
  assert.deepEqual(one('6 feet 2 inches'), [74, 'in']);
  assert.deepEqual(one('6 ft and 2 1/2 in'), [74.5, 'in']);
  assert.deepEqual(one('half a foot'), [6, 'in']);
  assert.deepEqual(one('1.1 metres'), [110, 'cm']);
  assert.deepEqual(readSizes('60, 40').sizes.map((x) => x.value), [60, 40]);
  assert.deepEqual(readSizes('12,5').sizes.map((x) => x.value), [12, 5]);
  assert.deepEqual(readSizes('6 feet by 2 inches').sizes.map((x) => x.value), [72, 2]);
  assert.equal(readSizes('60 by 40 by 5').sizes.length, 3);
  assert.equal(readSizes('there is a hole here').sizes.length, 0);
});

test('a metric size and a smaller one after it are one size', () => {
  const read = (said) => readSizes(said).sizes.map((x) => [x.value, x.unit]);
  const one = {
    '16 centimetres and 5 millimetres': 16.5, '16 cm 5 mm': 16.5, '16cm 5mm': 16.5, 'sixteen centimeters five millimeters': 16.5,
    '1 metre 20 centimetres': 120, 'one metre and 20 cm': 120, '2 m 5 mm': 200.5, '1 metre 20 centimetres and 5 millimetres': 120.5,
    '16 cm and half a millimetre': 16.05, '16 cm 5 mm and a half': 16.55, '16 cm and 9.9 mm': 16.99,
  };
  for (const [said, value] of Object.entries(one)) {
    assert.deepEqual(read(said), [[value, 'cm']], said);
    assert.deepEqual(typedSize(said), { value, unit: 'cm' }, said);
  }
  const two = {
    '2 mm and 0.5 mm': [[2, 'mm'], [0.5, 'mm']],
    '16 cm and 40 mm': [[16, 'cm'], [40, 'mm']],
    '16 cm and 10 mm': [[16, 'cm'], [10, 'mm']],
    '16 cm wide and 5 mm thick': [[16, 'cm'], [5, 'mm']],
    '5 mm and 16 cm': [[5, 'mm'], [16, 'cm']],
    '16 cm by 5 mm': [[16, 'cm'], [5, 'mm']],
    '16.5 cm and 5 mm': [[16.5, 'cm'], [5, 'mm']],
    '1 m and 100 cm': [[100, 'cm'], [100, 'cm']],
    '2 m and 0.5 m': [[200, 'cm'], [50, 'cm']],
    '16 cm and 5': [[16, 'cm'], [5, null]],
    '16 cm and 5 degrees': [[16, 'cm'], [5, 'deg']],
  };
  for (const [said, sizes] of Object.entries(two)) {
    assert.deepEqual(read(said), sizes, said);
    assert.equal(typedSize(said), null, said);
  }

  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ l: size('Overall length', 150), t: size('Wall thickness', 3) });
  const edits = (said) => quickEdits(said, p)?.map((line) => [line.param, line.value, line.unit]) ?? null;
  for (const said of ['the length is 16 centimetres and 5 millimetres', 'the length is 16 cm and 5 mm', 'make the length 16 cm 5 mm']) assert.deepEqual(edits(said), [['l', 16.5, 'cm']], said);
  assert.deepEqual(edits('the length is 16 cm and 5 mm and the wall is 4 mm'), [['l', 16.5, 'cm'], ['t', 4, 'mm']]);
  assert.deepEqual(edits('the length is 16 cm and the wall is 5 mm'), [['l', 16, 'cm'], ['t', 5, 'mm']]);
  for (const said of ['the wall is between 1 cm and 5 mm', 'the length and the wall are 16 cm and 5 mm']) assert.equal(edits(said), null, said);

  assert.equal(splitSentence('make the length 16 cm and 5 mm'), null);
  assert.deepEqual(splitSentence('make the length 16 cm and 5 mm and undo that'), ['make the length 16 cm and 5 mm', 'undo that']);
});

test('thousands, "oh" as a zero and thousandths of an inch', () => {
  const cases = [
    ['one thousand mm', 1000, 'mm'],
    ['a thousand mm', 1000, 'mm'],
    ['2 thousand mm', 2000, 'mm'],
    ['two thousand five hundred', 2500, null],
    ['2 thousand 5 hundred', 2500, null],
    ['one thousand and twenty', 1020, null],
    ['twelve thousand three hundred and forty five point oh six mm', 12345.06, 'mm'],
    ['point oh five inches', 0.05, 'in'],
    ['point o five inches', 0.05, 'in'],
    ['point oh oh five inches', 0.005, 'in'],
    ['zero point oh five', 0.05, null],
    ['oh point five mm', 0.5, 'mm'],
    ['oh point oh five mm', 0.05, 'mm'],
    ['one point oh inches', 1, 'in'],
    ['sixty thou', 0.06, 'in'],
    ['60thou', 0.06, 'in'],
    ['a thou', 0.001, 'in'],
    ['half a thou', 0.0005, 'in'],
    ['a hundred and twenty thou', 0.12, 'in'],
    ['five thousandths', 0.005, 'in'],
    ['five-thousandths of an inch', 0.005, 'in'],
    ['a thousandth of an inch', 0.001, 'in'],
    ['60 mil', 60, 'mm'],
  ];
  assert.equal(readSizes('one constructor').sizes[0].value, 1);
  for (const [said, value, unit] of cases) assert.deepEqual(typedSize(said), { value, unit }, said);
  const p = withParams({ t: { label: 'Wall thickness', value: 3, unit: 'mm', source: 'guess' } });
  assert.deepEqual(quickEdit('the wall thickness is sixty thou', p), { param: 't', value: 0.06, unit: 'in', source: 'said', label: 'Wall thickness' });
  for (const said of ['oh the wall is 3 mm', 'at that point, oh, the wall is 3 mm']) {
    assert.deepEqual(readSizes(said).sizes.map((x) => [x.value, x.unit]), [[3, 'mm']], said);
  }
  for (const said of ['a thousandth', 'a thousandth of the width', 'oh', 'the point oh']) assert.equal(readSizes(said).sizes.length, 0, said);
  for (const said of ['five thousandths of a millimeter', 'five thousandths mm', 'sixty thou and a half', 'two hundred thousand']) assert.equal(typedSize(said), null, said);
});

test('"one sixty" is 160 where that is clear', () => {
  const read = (said) => readSizes(said).sizes.map((x) => [x.value, x.unit]);
  for (const [said, ...sizes] of [
    ['one sixty', [160, null]],
    ['two fifty', [250, null]],
    ['one twenty five', [125, null]],
    ['one twenty-five mm', [125, 'mm']],
    ['one sixty and a half mm', [160.5, 'mm']],
    ['one sixty five point five centimeters', [165.5, 'cm']],
    ['one eighty degrees', [180, 'deg']],
    ['one thousand two fifty', [1250, null]],
    ['one sixty by forty by thirty', [160, null], [40, null], [30, null]],
    ['one hundred and sixty', [160, null]],
    ['one by sixty', [1, null], [60, null]],
    ['one mm sixty', [1, 'mm'], [60, null]],
    ['1 60', [1, null], [60, null]],
    ['1 sixty', [1, null], [60, null]],
    ['one 60', [1, null], [60, null]],
    ['one, sixty', [1, null], [60, null]],
    ['make this one sixty', [1, null], [60, null]],
    ['one sixty thou', [1, null], [0.06, 'in']],
    ['two fifty inches', [2, null], [50, 'in']],
    ['two fifty and a half inches', [2, null], [50.5, 'in']],
    ['one sixty thousand', [1, null], [60000, null]],
    ['three sixty fourths', [3, null], [15, null]],
  ]) assert.deepEqual(read(said), sizes, said);

  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ l: size('Overall length', 150), w: size('Overall width', 40), h: size('Overall height', 30), d: size('Hole diameter', 100) });
  const edits = (said, unit = 'mm', asked = []) => quickEdits(said, p, unit, asked)?.map((x) => [x.param, x.value, x.unit]) ?? null;
  assert.deepEqual(edits('the length is one sixty'), [['l', 160, 'mm']]);
  assert.deepEqual(edits('the length is one sixty five millimeters'), [['l', 165, 'mm']]);
  assert.deepEqual(edits('one sixty', 'mm', ['l']), [['l', 160, 'mm']]);
  assert.deepEqual(edits("it's one sixty mm long"), [['l', 160, 'mm']]);
  assert.deepEqual(edits('it is one sixty by forty by thirty'), [['l', 160, 'mm'], ['w', 40, 'mm'], ['h', 30, 'mm']]);
  assert.deepEqual(edits('change the length from one fifty to one sixty'), [['l', 160, 'mm']]);
  for (const said of ['it is one by sixty', 'the length is one, sixty', 'the length is one sixty thou', 'the length is two fifty inches', 'it is one sixty by forty inches',
    'change the length from one fifty to 6 inches', 'make one ninety mm hole', 'add one ninety mm hole', 'make this one sixty']) assert.equal(edits(said), null, said);
  for (const said of ['the length is one sixty', 'make the length one sixty longer', 'it is one sixty by forty by thirty', 'the length is one sixty and the width is 2']) assert.equal(edits(said, 'in'), null, `${said}, on a page in inches`);
  assert.equal(edits('one sixty', 'in', ['l']), null);
  assert.equal(typedSize('one sixty', { size: p.params.l, shownIn: 'in' }), null);
});

test('sizes as people say them are read and applied at once', () => {
  const p = withParams({
    l: { label: 'Overall length', value: 150, unit: 'mm', source: 'guess' },
    t: { label: 'Wall thickness', value: 3, unit: 'mm', source: 'guess' },
    s: { label: 'Slot width', value: 0.4, unit: 'in', source: 'guess' },
  });
  const cases = [
    ['a hundred millimeters', 100, 'mm', 'l'],
    ['a hundred and sixty millimeters', 160, 'mm', 'l'],
    ['a hundred sixty five point five mm', 165.5, 'mm', 'l'],
    ['a hundred and sixty and a half mm', 160.5, 'mm', 'l'],
    ['point five inches', 0.5, 'in', 's'],
    ['zero point five inches', 0.5, 'in', 's'],
    ['three sixteenths of an inch', 0.1875, 'in', 't'],
    ['half of an inch', 0.5, 'in', 's'],
    ['a quarter of an inch', 0.25, 'in', 's'],
  ];
  for (const [said, value, unit, param] of cases) {
    assert.deepEqual(readSizes(said).sizes.map((x) => [x.value, x.unit]), [[value, unit]], said);
    const line = { param, value, unit, source: 'said', label: p.params[param].label };
    assert.deepEqual(quickEdit(`${line.label} is ${said}`, p), line, said);
    assert.deepEqual(quickEdit(`it's ${said}`, p, 'mm', [param]), line, `${said} as an answer`);
  }
  assert.equal(quickEdit('wall thickness is point five', p).value, 0.5);
  assert.deepEqual(readSizes('one and three sixteenths of an inch').sizes.map((x) => x.value), [1.1875]);
});

test('a number in digits takes "point" and the digits after it', () => {
  const read = (said) => readSizes(said).sizes.map((x) => [x.value, x.unit]);
  for (const [said, ...sizes] of [
    ['the length is 120 point 5', [120.5, null]],
    ['2 point five', [2.5, null]],
    ['0 point 75', [0.75, null]],
    ['2 point 2 5', [2.25, null]],
    ['2 point two five mm', [2.25, 'mm']],
    ['2 point oh 5 inches', [2.05, 'in']],
    ['0 Point 5mm.', [0.5, 'mm']],
    ['1,200 point 5 mm', [1200.5, 'mm']],
    ['60 point 5 by 40 point 25 by 3', [60.5, null], [40.25, null], [3, null]],
    ['2 point five, sixty', [2.5, null], [60, null]],
    ['2.5 point 3', [2.5, null], [3, null]],
    ['2 point 3.5', [2, null], [3.5, null]],
    ['1/2 point 5', [0.5, null], [5, null]],
    ['at that point 5 holes', [5, null]],
    ['point 5 is wrong', [5, null]],
    ['the length is 120, point 5 is wrong', [120, null], [5, null]],
    ['the length is 120. Point 5 is wrong', [120, null], [5, null]],
    ['the wall is 2 mm at that point 5 holes', [2, 'mm'], [5, null]],
  ]) assert.deepEqual(read(said), sizes, said);

  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ l: size('Overall length', 150), t: size('Wall thickness', 3) });
  const edits = (said) => quickEdits(said, p)?.map((x) => [x.param, x.value, x.unit]) ?? null;
  for (const [said, ...lines] of [
    ['the length is 120 point 5', ['l', 120.5, 'mm']],
    ['the wall is 2 point 5 mm', ['t', 2.5, 'mm']],
    ['the wall is 2 point five mm', ['t', 2.5, 'mm']],
    ['the wall is two point five', ['t', 2.5, 'mm']],
    ['make the wall 0 point 5 mm thicker', ['t', 3.5, 'mm']],
    ['the length is 120 point 5 and the wall is 2 point 5', ['l', 120.5, 'mm'], ['t', 2.5, 'mm']],
  ]) assert.deepEqual(edits(said), lines, said);
  for (const said of ['the wall is 2.5 point 3', 'at that point 5 holes', 'point 5 is wrong', 'the length is 120, point 5 is wrong']) assert.equal(edits(said), null, said);
  assert.deepEqual(typedSize('2 point 5 mm'), { value: 2.5, unit: 'mm' });
});

test('a fraction said after millimetres or centimetres belongs to the size', () => {
  const read = (said) => readSizes(said).sizes.map((x) => [x.value, x.unit]);
  const spellings = { mm: ['mm', 'millimeter', 'millimeters', 'millimetre', 'millimetres', 'mil', 'mils'], cm: ['cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres'] };
  for (const [unit, all] of Object.entries(spellings)) {
    for (const word of all) {
      assert.deepEqual(read(`a ${word}`), [[1, unit]], word);
      assert.deepEqual(read(`the wall is a ${word} and a half`), [[1.5, unit]], word);
      assert.deepEqual(read(`two ${word} and a half`), [[2.5, unit]], word);
    }
  }
  const cases = [
    ['2 mm and 3 quarters', [[2.75, 'mm']]],
    ['2 mm and 1/2', [[2.5, 'mm']]],
    ['2 mm and half a millimetre', [[2.5, 'mm']]],
    ['a millimetre and a half in diameter', [[1.5, 'mm']]],
    ['an inch and a half', [[1.5, 'in']]],
    ['2 inches and 3 eighths', [[2.375, 'in']]],
    ['2 mm and 3 mm', [[2, 'mm'], [3, 'mm']]],
    ['2 mm and 0.5 mm', [[2, 'mm'], [0.5, 'mm']]],
    ['2 mm and half an inch', [[2, 'mm'], [0.5, 'in']]],
    ['2 mm and half the width', [[2, 'mm'], [0.5, null]]],
    ['2 mm and a quarter of the width', [[2, 'mm'], [0.25, null]]],
    ['2 mm and half a turn', [[2, 'mm'], [0.5, null]]],
    ['two metres and a half', [[200, 'cm'], [0.5, null]]],
    ['two degrees and a half', [[2, 'deg'], [0.5, null]]],
  ];
  for (const [said, sizes] of cases) assert.deepEqual(read(said), sizes, said);

  const p = withParams({ t: { label: 'Wall thickness', value: 2, unit: 'mm', source: 'guess' }, w: { label: 'Overall width', value: 40, unit: 'mm', source: 'guess' } });
  const edits = (said) => quickEdits(said, p)?.map((x) => [x.param, x.value, x.unit]) ?? null;
  for (const [said, ...lines] of [
    ['the wall is a millimetre and a half', ['t', 1.5, 'mm']],
    ['make the wall a millimetre and a half thick', ['t', 1.5, 'mm']],
    ['make the wall a millimetre', ['t', 1, 'mm']],
    ['make the wall a millimetre thicker', ['t', 3, 'mm']],
    ['make the wall a tenth of a millimetre thicker', ['t', 2.1, 'mm']],
    ['make the wall quarter of a millimetre', ['t', 0.25, 'mm']],
    ['the wall is a millimetre and a half and the width is five centimetres and a half', ['t', 1.5, 'mm'], ['w', 5.5, 'cm']],
    ['the wall is a millimetre and a half, the width is 50 mm', ['t', 1.5, 'mm'], ['w', 50, 'mm']],
  ]) assert.deepEqual(edits(said), lines, said);
  for (const said of [
    'make the wall 2 mm and half the width', 'make the wall a millimetre or two', 'make the wall a millimetre or two thicker',
    'make the wall a fraction of a millimetre thicker',
    'make the wall a thousandth of a millimetre',
  ]) assert.equal(edits(said), null, said);
});

test('"a foot long", "a metre long" and "quarter inch" are sizes', () => {
  const read = (said) => readSizes(said).sizes.map((x) => [+x.value.toFixed(9), x.unit]);
  for (const [said, ...sizes] of [
    ['a foot long', [12, 'in']],
    ['a foot in length', [12, 'in']],
    ['a foot and a half long', [18, 'in']],
    ['one foot and a half', [18, 'in']],
    ['a foot and 2 inches long', [14, 'in']],
    ['a foot and a half inch long', [12.5, 'in']],
    ['a metre', [100, 'cm']],
    ['a meter and a half', [150, 'cm']],
    ['a metre and 20 centimetres', [120, 'cm']],
    ['a metre and half the width', [100, 'cm'], [0.5, null]],
    ['quarter inch', [0.25, 'in']],
    ['eighth of an inch', [0.125, 'in']],
    ['sixteenth inch', [0.0625, 'in']],
    ['two and quarter inches', [2.25, 'in']],
    ['quarter of a foot', [3, 'in']],
    ['a foot'], ['a foot and a half', [0.5, null]], ['add a foot wide'], ['the third in the row'], ['the third foot'], ['the third hole'], ['an eighth hole', [0.125, null]], ['eighth'],
  ]) assert.deepEqual(read(said), sizes, said);

  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ l: size('Overall length', 250), h: size('Overall height', 30), d: size('Hole diameter', 6) });
  for (const [said, same] of [
    ['make it a foot long', 'make it one foot long'],
    ['make it a foot longer', 'make it one foot longer'],
    ['make it a meter long', 'make it one meter long'],
    ['the length is a metre', 'the length is one metre'],
    ['the hole is quarter inch', 'the hole is a quarter inch'],
    ['the hole is eighth of an inch', 'the hole is an eighth of an inch'],
    ['make the holes quarter inch', 'make the holes a quarter inch'],
    ['make it quarter inch longer', 'make it a quarter inch longer'],
  ]) {
    assert.ok(quickEdits(same, p), same);
    assert.deepEqual(quickEdits(said, p), quickEdits(same, p), said);
  }
  for (const said of [
    'add a foot', 'add a foot under it', 'put a foot under it', 'put a foot on each corner', 'add a foot 2 inches high', 'give it a foot 2 inches high', 'make a foot wide',
    'add a foot wider than the base', 'the third hole is 5 mm', 'the third in the row is 5 mm', 'make the third foot 5 mm high', 'the hole is third',
  ]) assert.equal(quickEdits(said, p), null, said);
});

test('a fraction in digits and tenths "of a" unit are one size', () => {
  const read = (said) => readSizes(said).sizes.map((x) => [+x.value.toFixed(9), x.unit]);
  for (const [said, value, unit] of [
    ['3/8 of an inch', 0.375, 'in'],
    ['1 3/8 of an inch', 1.375, 'in'],
    ['1-3/8 of an inch', 1.375, 'in'],
    ['one and 3/8 of an inch', 1.375, 'in'],
    ['⅜ of an inch', 0.375, 'in'],
    ['1/2 of a millimetre', 0.5, 'mm'],
    ['1/2 of a foot', 6, 'in'],
    ['a tenth of an inch', 0.1, 'in'],
    ['three tenths inch', 0.3, 'in'],
    ['two tenths of a millimetre', 0.2, 'mm'],
    ['two tenths of a centimetre', 0.2, 'cm'],
    ['five and two tenths millimetres', 5.2, 'mm'],
    ['two and a tenth inches', 2.1, 'in'],
    ['2 mm and a tenth of a millimetre', 2.1, 'mm'],
    ['five thousandths of an inch', 0.005, 'in'],
  ]) assert.deepEqual(read(said), [[value, unit]], said);
  for (const said of ['a tenth', 'the tenth hole', 'a tenth hole', 'a tenth of the width']) assert.deepEqual(read(said), [], said);

  const p = withParams({
    d: { label: 'Hole diameter', value: 6, unit: 'mm', source: 'guess' },
    t: { label: 'Wall thickness', value: 2, unit: 'mm', source: 'guess' },
    c: { label: 'Lid clearance', value: 0.4, unit: 'mm', source: 'guess' },
    w: { label: 'Overall width', value: 40, unit: 'mm', source: 'guess' },
  });
  const edits = (said, unit) => quickEdits(said, p, unit)?.map((x) => [x.param, x.value, x.unit]) ?? null;
  for (const [said, line] of [
    ['the hole is 3/8 of an inch', ['d', 0.375, 'in']],
    ['the wall is a tenth of an inch', ['t', 0.1, 'in']],
    ['the lid clearance is two tenths of a millimetre', ['c', 0.2, 'mm']],
  ]) assert.deepEqual(edits(said), [line], said);
  for (const said of ['the hole is 3/8 of the width', 'the wall is a tenth', 'the wall is two tenths', 'the wall is two and a tenth', 'the wall is a tenth of the width', 'the wall is a tenth thicker', 'the tenth hole is a tenth', 'the hole is a tenth in diameter']) {
    for (const unit of ['mm', 'in']) assert.equal(edits(said, unit), null, `${said}, on a page in ${unit}`);
  }
});

test('other words around such sizes still go to Claude', () => {
  const p = withParams({ t: { label: 'Wall thickness', value: 3, unit: 'mm', source: 'guess' } });
  for (const said of ['a hundred percent', 'a hundred thousand', 'a quarter of the width', 'half of a hundred', 'point twenty five', 'a hundred by point five', 'a bit']) {
    assert.equal(quickEdit(`wall thickness is ${said}`, p), null, said);
  }
  for (const said of ['a hole', 'a point', 'the point here']) assert.equal(readSizes(said).sizes.length, 0, said);
});

test('a unit of another kind than the size is refused with a sentence', () => {
  const kinds = [
    [['mm', 'cm', 'in'], 'Size is a length. Type it in mm or inches.'],
    [['deg'], 'Size is an angle. Type it in degrees.'],
    [[''], 'Size is a number. Type it without a unit.'],
  ];
  for (const [units, sentence] of kinds) {
    for (const unit of units) {
      for (const [others] of kinds) for (const other of others) assert.equal(wrongKind({ label: 'Size', unit }, other), others === units ? null : sentence);
    }
  }
});

test('typed sizes', () => {
  const typed = (t) => {
    const r = typedSize(t);
    return r && [r.value, r.unit];
  };
  assert.deepEqual(typed('1,200'), [1200, null]);
  assert.deepEqual(typed('3 m'), [300, 'cm']);
  assert.deepEqual(typed('3m'), [300, 'cm']);
  assert.deepEqual(typed('6 ft'), [72, 'in']);
  assert.deepEqual(typed('6ft 2in'), [74, 'in']);
  assert.deepEqual(typed('45°'), [45, 'deg']);
  assert.deepEqual(typed('1 1/2 in'), [1.5, 'in']);
  assert.deepEqual(typed('-5'), [-5, null]);
  for (const t of ['', '-', 'abc', 'abc 5 xyz', '5 xyz', '60, 40', '12,5', '-5 mm']) assert.equal(typed(t), null, t);
});

test('typed foot and inch marks', () => {
  const inches = [["2'", 24], ["5'", 60], ["2.5'", 30], ["1/2'", 6], ["1 1/2'", 18], ["1,200'", 14400], [`6' 2"`, 74], ["6' 2", 74], [`6'2"`, 74], ["6 ' 2 \"", 74],
    [`5' 3 1/2"`, 63.5], ["5' 3-1/2", 63.5], [`5' 3½"`, 63.5], [`5' 1/2"`, 60.5], [`6' 0"`, 72], [`1 1/2"`, 1.5]];
  for (const [t, value] of inches) {
    for (const [foot, inch] of [["'", '"'], ['’', '”'], ['′', '″']]) {
      const typed = t.replace("'", foot).replace('"', inch);
      assert.deepEqual(typedSize(typed), { value, unit: 'in' }, typed);
      assert.deepEqual(typedSize(typed, { decimalComma: true, size: { value: 10, unit: 'mm' }, shownIn: 'mm' }), { value, unit: 'in' }, typed);
    }
  }
  assert.deepEqual(typedSize("5,5'", { decimalComma: true }), { value: 66, unit: 'in' });
  for (const t of ["'", `' 2"`, "6' 2'", "6' 14\"", "6' 2 mm", "it's 5", "the lid's 5 mm", "5's"]) assert.equal(typedSize(t), null, t);
  assert.deepEqual(readSizes("the lid's 5 mm").sizes.map(({ value, unit }) => [value, unit]), [[5, 'mm']]);
});

test('what is typed beside a slider is an angle or a length, and stays between the ends', () => {
  const elbow = { type: 'hinge', min: -60, max: 110 };
  for (const [t, to] of [['37', 37], ['37°', 37], ['37.5 degrees', 37.5], ['37,5', 37.5], ['-30°', -30], ['−30', -30], ['0', 0], ['200', 110], ['-90 deg', -60]]) assert.equal(typedPlace(t, elbow, 'in'), to, t);
  for (const t of ['', '-', '--5', 'abc', '37 abc', '5 mm']) assert.equal(typedPlace(t, elbow, 'mm'), null, t);
  const drawer = { type: 'slide', min: -10, max: 60 };
  for (const [t, unit, to] of [['12', 'mm', 12], ['1', 'in', 25.4], ['1 in', 'mm', 25.4], ['1 1/2 in', 'cm', 38.1], ['2', 'cm', 20], ['-5 mm', 'in', -5], ['9 in', 'mm', 60]]) assert.equal(typedPlace(t, drawer, unit), to, t);
  const lift = { type: 'slide', min: -1000, max: 1000 };
  for (const [t, to] of [["2'", 609.6], ["-2’", -609.6], [`1′ 6″`, 457.2]]) assert.equal(typedPlace(t, lift, 'mm'), to, t);
  assert.equal(typedPlace("5'", elbow, 'mm'), null);
  for (const t of ['', 'abc', '20 degrees', '20°']) assert.equal(typedPlace(t, drawer, 'mm'), null, t);
});

test('what is typed beside a slider and not taken as it is gets a line that says why, with a sentence that limitSaid() takes', () => {
  const joint = (group, more) => ({ id: `${group}_joint`, group, type: 'hinge', axis: '+Z', at: [0, 0, 0], min: 0, max: 90, now: 0, ...more });
  const joints = [joint('forearm'), joint('elbow', { min: -60, max: 60 }), joint('flap', { min: -90, max: 0 }), joint('drawer', { type: 'slide', max: 60 }), joint('tray', { type: 'slide', min: 10, max: 60 }), joint('sled', { type: 'slide', min: -50, max: 50 })];
  const part = { ...emptyPart(), name: 'Arm', features: joints.map(({ group }) => ({ id: `${group}_body`, group })), joints };
  const hint = (group, typed, { unit = 'mm', now, on = part, canFollow } = {}) => {
    const j = joints.find((x) => x.group === group);
    return typedPlaceHint(typed, { ...j, now: now ?? typedPlace(typed, j, unit) ?? j.now }, on, unit, canFollow);
  };
  for (const [group, typed, end, words, from, at, unit] of [
    ['forearm', '120', '90°', 'let the forearm open to 120 degrees', undefined, 120],
    ['forearm', '-20', '0°', 'the forearm should go from -20 to 90 degrees', -20, 90],
    ['elbow', '80°', '60°', 'the elbow should go from -60 to 80 degrees', -60, 80],
    ['elbow', '-80', '-60°', 'the elbow should go from -80 to 60 degrees', -80, 60],
    ['flap', '-120', '-90°', 'the flap should go from -120 to 0 degrees', -120, 0],
    ['drawer', '80', '60 mm', 'let the drawer slide out 80 mm', undefined, 80],
    ['drawer', '10', '6 cm', 'let the drawer slide out 10 cm', undefined, 100, 'cm'],
    ['tray', '80', '60 mm', 'the tray should go from 10 mm to 80 mm', 10, 80],
    ['sled', '-70', '-50 mm', 'the sled should go from -70 mm to 50 mm', -70, 50],
  ]) {
    assert.equal(hint(group, typed, { unit }), `It stops at ${end}. To let it go further, say "${words}".`);
    const found = limitSaid(plainWords(words), part);
    assert.deepEqual([found.joint.group, found.from, found.at], [group, from, at], words);
  }
  for (const typed of ['abc', '2 in', '-']) assert.equal(hint('forearm', typed), 'Type an angle, such as 45.', typed);
  for (const [unit, size] of [['mm', '20 mm'], ['cm', '2 cm'], ['in', '2 in']]) assert.equal(hint('drawer', '45°', { unit }), `Type a distance, such as ${size}.`);
  for (const [group, typed] of [['forearm', ''], ['forearm', ' '], ['forearm', '45'], ['forearm', '90'], ['drawer', '20'], ['drawer', '60 mm']]) assert.equal(hint(group, typed), '', typed);
  assert.equal(hint('forearm', '120', { now: 40 }), '', 'something else stopped it');
  assert.equal(hint('forearm', '120', { canFollow: () => false }), 'It stops at 90°.', 'what is tied to it holds it too');
});

test('a ruler distance may have a decimal comma', () => {
  const typed = (t) => {
    const r = typedSize(t, { decimalComma: true });
    return r && [r.value, r.unit];
  };
  assert.deepEqual(typed('3,5 mm'), [3.5, 'mm']);
  assert.deepEqual(typed('3,5'), [3.5, null]);
  assert.deepEqual(typed('0,125 in'), [0.125, 'in']);
  assert.deepEqual(typed('1,200'), [1200, null]);
  assert.deepEqual(typed('10 mm'), [10, 'mm']);
  for (const t of ['', 'abc', '3,5,2', '60, 40', '3,5 xyz']) assert.equal(typed(t), null, t);
});

test('instant edits only fire on an exact, unambiguous size name', () => {
  const p = withParams({
    t: { label: 'Wall thickness', value: 3, unit: 'mm', source: 'guess' },
    d: { label: 'Hole diameter', value: 5, unit: 'mm', source: 'guess' },
    a: { label: 'Tilt angle', value: 30, unit: 'deg', source: 'guess' },
  });
  assert.deepEqual(quickEdit('make the wall thickness four millimeters', p), { param: 't', value: 4, unit: 'mm', source: 'said', label: 'Wall thickness' });
  assert.equal(quickEdit('the hole diameter is 1/4 inch', p).unit, 'in');
  assert.equal(quickEdit('tilt angle is 45', p).unit, 'deg');
  assert.equal(quickEdit('wall thickness 2', p, 'in').unit, 'in');
  assert.deepEqual(quickEdit('wall thickness six feet', p), { param: 't', value: 72, unit: 'in', source: 'said', label: 'Wall thickness' });
  assert.equal(quickEdit('wall thickness 1,200 mm', p).value, 1200);
  assert.equal(quickEdit('tilt angle is 45 mm', p), null);
  assert.equal(quickEdit('the hole is 5 from the edge', p), null);
  assert.equal(quickEdit('the second hole diameter is 6', p), null);
  assert.equal(quickEdit('40', p), null);
  assert.equal(quickEdit('wall thickness is 4 by 6', p), null);
});

test('a size is changed at once when only general words of its label are left out', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ t: size('Wall thickness', 2), w: size('Overall width', 50), h: size('Base height', 50), d: size('Hole diameter', 5) });
  assert.deepEqual(quickEdit('make the wall three millimetres', p), { param: 't', value: 3, unit: 'mm', source: 'said', label: 'Wall thickness' });
  assert.deepEqual(quickEdit('the width is 60', p), { param: 'w', value: 60, unit: 'mm', source: 'said', label: 'Overall width' });
  assert.equal(quickEdit('the base is 60 mm', p), null, 'height is not a general word');
  assert.equal(quickEdit('the hole is 5 from the edge', p), null);
  assert.equal(quickEdit('the thickness is 3', p), null, 'which thickness was not said');
  assert.equal(quickEdit('make the wall 3 degrees', p), null);
  for (const far of ['0.8', '5']) assert.equal(quickEdit(`make the wall ${far}`, p), null, 'too far from the present size');

  const two = withParams({ a: size('Hole diameter', 5), b: size('Hole diameter', 6) });
  assert.equal(quickEdit('the hole is 5.5', two), null, 'two holes fit');
  const full = withParams({ a: size('Width', 10), b: size('Overall width', 50) });
  assert.equal(quickEdit('the width is 60', full).param, 'a', 'a label that matches in full wins');
});

test('a clear order with a unit corrects a guess that is far off', () => {
  const read = (said, source = 'guess', asked = []) => {
    const size = (label, value) => ({ label, value, unit: 'mm', source });
    const p = withParams({ h: size('Overall height', 40), l: size('Overall length', 120), t: size('Wall thickness', 3), d: size('Hole diameter', 6) });
    return quickEdits(said, p, 'mm', asked)?.map((x) => [x.param, x.value, x.unit, x.source]) ?? null;
  };
  for (const [said, param, value, unit = 'mm'] of [
    ['make it 101 mm tall', 'h', 101],
    ['make the height 101 mm', 'h', 101],
    ['set the height to 200 mm', 'h', 200],
    ['make the height 200 mm', 'h', 200],
    ['make the height 10 mm', 'h', 10],
    ['make the length 400 mm', 'l', 400],
    ['set the length to 40 cm', 'l', 40, 'cm'],
    ['make the wall 10 mm', 't', 10],
    ['can you make the wall 10 mm thick please', 't', 10],
    ['no, the wall should be 10 mm', 't', 10],
    ['the height is 200 mm', 'h', 200],
    ["let's go with 200 mm for the height", 'h', 200],
  ]) {
    assert.deepEqual(read(said), [[param, value, unit, 'said']], said);
    for (const source of ['said', 'typed', 'measured']) assert.equal(read(said, source), null, `${said}, with a size that was ${source}`);
  }
  assert.deepEqual(read('make it 99 mm tall', 'said'), [['h', 99, 'mm', 'said']]);
  for (const said of [
    'make the height 200', 'make the wall 10', // no unit
    'the hole is 100 mm from the edge', 'make the hole 60 mm from the edge', 'make the wall 10 mm at the base', // about something else
    'make a 30 mm hole', 'make a hole 30 mm', 'make the 30 mm hole', // may be another hole
    'make the wall 10 mm?', 'give it 10 mm walls', 'take the wall down to 0.5 mm',
    'make the height 900 mm', 'make the height 2 mm', 'make the wall 2 feet', // misheard
  ]) assert.equal(read(said), null, said);
  assert.equal(read('make it 60 mm', 'guess', ['d']), null, 'no size is named');
  assert.equal(read('make it 200 mm tall', 'guess', ['d']), null, 'it may be what Claude asked about');
});

test('a plain statement with a unit corrects a guess that is far off, when it can only be about that size', () => {
  const size = (label, value, source = 'guess') => ({ label, value, unit: 'mm', source });
  const sizes = { t: size('Wall thickness', 2), d: size('Hole diameter', 5), s: size('Slot depth', 4), w: size('Slot width', 8) };
  const read = (said, params = sizes) => quickEdits(said, withParams(params))?.map((x) => [x.param, x.value, x.unit, x.source]) ?? null;
  for (const [said, param, value, unit = 'mm'] of [
    ['the wall is 5 mm thick', 't', 5],
    ['the wall is 0.8 mm', 't', 0.8],
    ['okay, the walls are 5 mm in thickness', 't', 5],
    ['no, the wall is actually 1 cm', 't', 1, 'cm'],
    ['the slot is 20 mm deep', 's', 20],
    ['the hole is 20 mm', 'd', 20],
    ['the hole is 20 mm wide', 'd', 20],
    ['the hole is 1 mm across', 'd', 1],
  ]) {
    assert.deepEqual(read(said), [[param, value, unit, 'said']], said);
    for (const source of ['said', 'typed', 'ruler', 'tap']) assert.equal(read(said, { ...sizes, [param]: { ...sizes[param], source } }), null, `${said}, with a size that was ${source}`);
  }
  for (const said of [
    'the wall is 5', 'the slot is 20 mm', 'it is 5 mm thick', 'the wall is 50 mm thick', 'the wall is 0.05 mm', 'is the wall 5 mm thick', 'the wall is 5 mm thick?',
    'there is a 20 mm hole', "there's a hole 20 mm wide", 'a hole is 20 mm', 'this is a 20 mm hole', 'the 20 mm hole', 'the hole is 20 mm deep', 'the hole is 20 mm from the edge', 'the wall is 5 mm thick at the base',
  ]) assert.equal(read(said), null, said);

  const back = { ...sizes, b: size('Back wall thickness', 3, 'said') };
  for (const said of ['the wall is 5 mm thick', 'the wall is 0.8 mm']) assert.equal(read(said, back), null, `${said}, with two walls`);
  const high = { ...sizes, h: size('Wall height', 40) };
  assert.equal(read('the wall is 5 mm', high), null, 'it may be the height');
  assert.deepEqual(read('the wall is 5 mm thick', high), [['t', 5, 'mm', 'said']]);
  assert.equal(read('the hole is 20 mm across', { ...sizes, r: size('Cable hole radius', 6) }), null, 'a radius is such a size too');
});

test('a describing word after the number stands for its kind of size', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ t: size('Wall thickness', 3), h: size('Base height', 12), w: size('Overall width', 70), l: size('Arm length', 50), s: size('Slot depth', 6), d: size('Hole diameter', 5) });
  const edit = (...args) => {
    const line = quickEdit(...args);
    return line && [line.param, line.value];
  };
  assert.deepEqual(quickEdit('The wall is 4 mm thick.', p), { param: 't', value: 4, unit: 'mm', source: 'said', label: 'Wall thickness' });
  assert.deepEqual(edit('the base is 14 mm high', p), ['h', 14]);
  assert.deepEqual(edit('make the base 14 tall please', p), ['h', 14]);
  assert.deepEqual(edit('it is 80 mm wide', p), ['w', 80]);
  assert.deepEqual(edit('the arm is 60 mm long', p), ['l', 60]);
  assert.deepEqual(edit('the slot is 8 mm deep', p), ['s', 8]);
  assert.deepEqual(edit('the hole is 6 mm across', p), ['d', 6]);
  for (const said of ['make it 5 mm thicker', 'it is 80 mm wider', 'the arm is 60 mm longer', 'the arm is twice as long', 'the wall is 70 mm thick', 'the wall is 0.1 mm thick', 'it is 4 mm thick', 'the wall is 4 mm wide', 'the wall is 4 mm thick at the base', 'the wall is 4 mm too thick', 'add a 4 mm thick wall', 'make a 4 mm thick wall', 'is the wall 4 mm thick', 'the arm is half long']) {
    assert.equal(quickEdit(said, p), null, said);
  }

  const two = withParams({ a: size('Width', 70), b: size('Overall width', 75) });
  assert.equal(quickEdit('it is 80 mm wide', two), null, 'two widths fit');
  assert.equal(quickEdit('it is 80 mm wide', p, 'mm', ['s']), null, 'it may be what Claude asked about');
  assert.deepEqual(edit('it is 80 mm wide', p, 'mm', ['w']), ['w', 80]);
});

test('"in diameter" after the number names the kind of size, and its "in" is not inches', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ d: size('Hole diameter', 6), w: size('Overall width', 50), h: size('Base height', 12), l: size('Arm length', 50), s: size('Slot depth', 6), t: size('Wall thickness', 3), r: size('Corner radius', 2), b: size('Shaft diameter', 1.25, 'in') });
  const edit = (...args) => {
    const line = quickEdit(...args);
    return line && [line.param, line.value, line.unit];
  };
  assert.deepEqual(quickEdit('Make the hole 8 mm in diameter.', p), { param: 'd', value: 8, unit: 'mm', source: 'said', label: 'Hole diameter' });
  const cases = [
    ['the holes are eight millimeters in diameter', 'd', 8],
    ["it's 58 mm in width", 'w', 58],
    ['the whole thing is 150 mm in width', 'w', 150],
    ['the base is 14 mm in height', 'h', 14],
    ['make the arm 6 cm in length please', 'l', 6, 'cm'],
    ['the slot is 8 mm in depth', 's', 8],
    ['the wall is 4 mm in thickness', 't', 4],
    ['the corner is 3 mm in radius', 'r', 3],
    ['the shaft is 1 in in diameter', 'b', 1, 'in'],
    ['the shaft is an inch in diameter', 'b', 1, 'in'],
    ['the shaft is an inch and a half in diameter', 'b', 1.5, 'in'],
  ];
  for (const [said, param, value, unit = 'mm'] of cases) assert.deepEqual(edit(said, p), [param, value, unit], said);

  const toClaude = [
    '8 in diameter', 'make the hole 8 in diameter', 'the shaft is 1 in diameter', "it's 58 in width", 'the whole thing is 58 in width', // inches or not
    'the hole is 8 mm in depth', '8 mm in diameter', // no such size, or more than one
    'is the hole 8 mm in diameter', 'the hole is 140 mm in diameter', 'the hole is 8 mm in diameter at the top', 'add a hole 8 mm in diameter', 'the hole is 8 mm in from the edge',
  ];
  for (const said of toClaude) assert.equal(quickEdit(said, p), null, said);
  assert.equal(quickEdit('8 in diameter', p, 'mm', ['d']), null, 'also as an answer');
  assert.equal(quickEdit("it's 58 mm in width", p, 'mm', ['l']), null, 'it may be what Claude asked about');
  const two = withParams({ a: size('Hole diameter', 6), b: size('Hole diameter', 7) });
  assert.equal(quickEdit('the hole is 8 mm in diameter', two), null, 'two holes fit');
});

test('a radius said for a diameter is worked out, and a diameter said for a radius', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ d: size('Hole diameter', 6), k: size('Knob radius', 12), c: size('Corner radius', 2), s: size('Shaft diameter', 0.5, 'in'), t: size('Wall thickness', 3) });
  const line = (param, value, unit = 'mm') => ({ param, value, unit, source: 'said', label: p.params[param].label });
  const cases = [
    ['The radius of the hole is 4 mm.', line('d', 8)],
    ['the hole has a radius of 4 mm', line('d', 8)],
    ['no, the hole has a radius of 4 mm', line('d', 8)],
    ['the wall has a thickness of 4 mm', line('t', 4)],
    ['make the hole 4 mm in radius', line('d', 8)],
    ['the holes are 4 mm in radius', line('d', 8)],
    ['the shaft radius is 3/8 inch', line('s', 0.75, 'in')],
    ['the hole radius is 1/4 inch', line('d', 0.5, 'in')],
    ['the diameter of the knob is 30 mm', line('k', 15)],
    ['the knob is 30 mm in diameter', line('k', 15)],
    ['the corner radius is 5 mm', line('c', 5)],
    ['make the hole radius 1 mm bigger', line('d', 8)],
    ['take 1 mm off the radius of the hole', line('d', 4)],
    ['make the knob diameter 1 mm smaller', line('k', 11.5)],
    ['reduce the hole radius to 2 mm', line('d', 4)],
    ['increase the hole radius by 10 percent', line('d', 6.6)],
    ['double the radius of the hole', line('d', 12)],
    ['change the hole radius from 3 mm to 4 mm', line('d', 8)],
    ['the hole radius is 4 mm, not 3', line('d', 8)],
  ];
  for (const [said, wanted] of cases) assert.deepEqual(quickEdits(said, p), [wanted], said);
  assert.deepEqual(quickEdits('the hole radius is 4 mm and the knob diameter is 30 mm', p), [line('d', 8), line('k', 15)]);
  assert.deepEqual(quickEdits('make the radius 1 mm bigger', withParams({ d: size('Diameter', 6) }))?.map((l) => l.value), [8]);
  for (const said of ['the radius is 4 mm', 'make a hole that has a radius of 4 mm', 'the hole has a radius of 4 mm?', 'the wall radius is 4 mm', 'is the hole radius 4 mm', 'the hole radius is 4 degrees', 'the hole radius is 4 mm at the top', 'the hole is 40 mm in radius', 'the hole radius is not the diameter 4 mm', 'change the hole radius from 6 mm to 8 mm']) {
    assert.equal(quickEdits(said, p), null, said);
  }

  const both = withParams({ d: size('Hole diameter', 6), r: size('Hole radius', 3) });
  for (const [said, param, value] of [['the radius of the hole is 4 mm', 'r', 4], ['the hole diameter is 8 mm', 'd', 8], ['make the hole radius 1 mm bigger', 'r', 4]]) {
    const [{ param: changed, value: now }] = quickEdits(said, both);
    assert.deepEqual([changed, now], [param, value], said);
  }
  const two = withParams({ a: size('Left hole diameter', 6), b: size('Right hole diameter', 7) });
  for (const said of ['the radius is 4 mm', 'the radius of the hole is 4 mm', 'make the hole radius 1 mm bigger']) assert.equal(quickEdits(said, two), null, said);
});

test('a size is changed at once by what a thing has, and a radius by rounding', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ c: size('Corner radius', 2), d: size('Hole diameter', 6), s: size('Slot depth', 6), t: size('Wall thickness', 3), b: size('Round boss height', 9) });
  const edit = (...args) => quickEdits(...args)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  const cases = [
    ['the corners have a radius of 5 mm', ['c', 5, 'mm']],
    ['The corners have a 5 mm radius.', ['c', 5, 'mm']],
    ['round the corners to 5 mm', ['c', 5, 'mm']],
    ['round the corners by 5 mm', ['c', 5, 'mm']],
    ['can you round the corners to 5 mm please', ['c', 5, 'mm']],
    ['no, round the corner to 5', ['c', 5, 'mm']],
    ['the corners have a radius of 5', ['c', 5, 'mm']],
    ['no, the corners should have a 20 mm radius', ['c', 20, 'mm']],
    ['the corners have a quarter inch radius', ['c', 0.25, 'in']],
    ['the hole has an 8 mm diameter', ['d', 8, 'mm']],
    ['the holes have an 8 mm diameter', ['d', 8, 'mm']],
    ['the holes have a 4 mm radius', ['d', 8, 'mm']],
    ['the hole has an inch diameter', ['d', 1, 'in']],
    ['the slots have an 8 mm depth', ['s', 8, 'mm']],
    ['the walls have a 4 mm thickness', ['t', 4, 'mm']],
    ['round the corners to 5 mm and make the wall 4 mm', ['c', 5, 'mm'], ['t', 4, 'mm']],
    ['the round boss height is 8 mm and the wall is 4 mm', ['b', 8, 'mm'], ['t', 4, 'mm']],
  ];
  for (const [said, ...wanted] of cases) assert.deepEqual(edit(said, p), wanted, said);

  const toClaude = [
    'make a knob that has a 5 mm radius', 'the corners have a 5 mm radius?', 'round the corners to 5 mm?', "the corners don't have a 5 mm radius",
    'the hole has an 8 in diameter', 'the hole has an 8 mm diameter at the top', 'the plate has a hole with an 8 mm diameter', 'the holes have an 8 mm width',
    'round the hole to 5 mm', 'round the wall to 4 mm', 'round the corners to 5 mm at the top', 'round the corners to 5 degrees', 'round the corners by 10 percent',
    'round the corners to 5 mm and the wall to 4 mm', // the wall is to be rounded too
  ];
  for (const said of toClaude) assert.equal(edit(said, p), null, said);

  const without = withParams({ d: size('Hole diameter', 6), k: size('Knob radius', 12), w: size('Corner width', 5) });
  const two = withParams({ a: size('Top corner radius', 2), b: size('Bottom corner radius', 3) });
  const same = withParams({ a: size('Corner radius', 2), b: size('Corner radius', 3) });
  for (const said of ['the corners have a radius of 5 mm', 'the corners have a 5 mm radius', 'round the corners to 5 mm']) {
    for (const part of [without, two, same]) assert.equal(edit(said, part), null, said);
  }
  assert.deepEqual(edit('round the corners to 5 mm and the edges to 3 mm', withParams({ c: size('Corner radius', 2), e: size('Edge radius', 2) })), [['c', 5, 'mm'], ['e', 3, 'mm']]);
});

test('a size is changed at once by an amount', () => {
  const size = (label, value, unit = 'mm', source = 'said') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Width', 50), t: size('Wall thickness', 3), s: size('Slot width', 0.5, 'in'), a: size('Tilt angle', 30, 'deg'), d: size('Hole depth', 6) });
  const edit = (...args) => {
    const line = quickEdit(...args);
    return line && [line.param, line.value, line.unit];
  };
  assert.deepEqual(quickEdit('Make the length 10 mm longer.', p), { param: 'l', value: 170, unit: 'mm', source: 'said', label: 'Overall length' });
  const cases = [
    ['the width 5 mm wider', 'w', 55],
    ['the wall 1 mm thinner', 't', 2],
    ['add 10 mm to the length', 'l', 170],
    ['take 5 mm off the width', 'w', 45],
    ['the length is 10 mm too short', 'l', 170],
    ['the length is 10 mm too long', 'l', 150],
    ['the length is too short by 10 mm', 'l', 170],
    ['the wall is too thin by 1 mm', 't', 4],
    ['okay, make the length ten millimeters shorter please', 'l', 150],
    ['the wall should be half a millimeter thicker', 't', 3.5],
    ['make the hole 2 mm deeper', 'd', 8],
    ['make the length 1 inch longer', 'l', 185.4],
    ['make the slot width 2.54 mm wider', 's', 0.6, 'in'],
    ['make the tilt angle 5 degrees bigger', 'a', 35, 'deg'],
  ];
  for (const [said, param, value, unit = 'mm'] of cases) assert.deepEqual(edit(said, p), [param, value, unit], said);
  assert.deepEqual(edit('make the length 1 longer', p, 'in'), ['l', 185.4, 'mm']);

  const toClaude = [
    'make it 10 mm thicker', 'make the arm 10 mm longer', 'add 5 mm to the slot', 'take 5 mm off the top', // no known size
    'the wall 3 mm thinner', 'take 60 mm off the width', // nothing left
    'make the length 1 mm thinner', 'make the width 5 mm longer', 'the wall is 1 mm too short', 'make the length 5 degrees longer', 'add 5 mm to the tilt angle', // does not fit
    'is the length 10 mm too short', 'the length is 10 mm too short?', 'can you make the length 10 mm longer?', 'should the wall be 1 mm thinner',
    'do not make the length 10 mm longer', "don't add 10 mm to the length", 'the length is not 10 mm too short', 'the length is not too short by 10 mm', 'is the length too short by 10 mm', 'the wall is too short by 1 mm', 'make the length not 10 mm longer',
    'the length is 10 mm longer', 'make the length 10 mm longer at the end', 'make the length 10 mm longer and the width 5 mm wider', 'make the length half longer', 'make the length and width 5 mm bigger',
  ];
  for (const said of toClaude) assert.equal(quickEdit(said, p), null, said);
  const two = withParams({ a: size('Arm length', 50), b: size('Arm length', 60) });
  assert.equal(quickEdit('make the arm length 5 mm longer', two), null, 'two sizes fit');
});

test('a count is changed at once when the total is said with the thing that is counted', () => {
  const size = (label, value, unit = '') => ({ label, value, unit, source: 'guess' });
  const things = [
    ['Number of ribs', 'rib', 'ribs'],
    ['Rib count', 'rib', 'ribs'],
    ['Tooth count', 'tooth', 'teeth'],
    ['Number of teeth', 'tooth', 'teeth'],
    ['How many cooling fins', 'cooling fin', 'cooling fins'],
    ['Set screw count', 'set screw', 'set screws'],
    ['Slots', 'slot', 'slots'],
  ];
  for (const [label, one, many] of things) {
    const p = withParams({ n: size(label, 3), t: size('Wall thickness', 3, 'mm'), h: size(`${one} height`, 4, 'mm'), o: size('Number of bosses', 2) });
    const line = (value) => ({ param: 'n', value, unit: '', source: 'said', label });
    const accepted = [`5 ${many}`, `five ${many}`, `There are 5 ${many}.`, `there should be five ${many}`, `it has 5 ${many}`, `make it five ${many}`, `make that 5 ${many}`, `I count 5 ${many}`, `Okay, so there are 5 ${many} now`];
    for (const said of accepted) assert.deepEqual(quickEdit(said, p), line(5), `${said}: ${label}`);
    const corrected = [
      `there are only five ${many}`, `there are just 5 ${many}`, `There are actually five ${many}.`, `there are actually only 5 ${many}`, `there should only be 5 ${many}`,
      `there should be only 5 ${many}`, `it has only five ${many}`, `it has just 5 ${many}`, `it has actually 5 ${many}`, `it only has five ${many}`, `it just has 5 ${many}`, `I count only 5 ${many}`,
    ];
    for (const said of corrected) {
      assert.deepEqual(quickEdit(said, p), line(5), `${said}: ${label}`);
      assert.deepEqual(quickEdits(said, p), [line(5)], `${said}: ${label}`);
    }
    assert.deepEqual(quickEdit(`make it one ${one}`, p), line(1), label);
    assert.deepEqual(quickEdit(`there are twenty four ${many}`, p), line(24), label);
    const toClaude = [
      `add 5 ${many}`, `there are 5 more ${many}`, `5 ${many} on the left`, `5 mm ${many}`, `make it 5 mm ${many}`, `5 of the ${many}`, `remove 5 ${many}`,
      `2.5 ${many}`, `half ${many}`, `two and a half ${many}`, `1/2 ${many}`, `0 ${many}`, `there are zero ${many}`,
      `5 ${many}?`, `there are 5 ${many}?`, `are there 5 ${many}`, `should there be 5 ${many}`, `5 or 6 ${many}`, `there are 5 knobs`, `5 left ${many}`,
      `are there only 5 ${many}?`, `are there only 5 ${many}`, `there are only 5 ${many}?`, `does it only have 5 ${many}?`, `there are only 5 knobs`, `there are only 5 ${many} and a knob`,
      `there are only 5 ${many} on the left`, `it only has 5 mm ${many}`, `there are only 5 more ${many}`,
    ];
    for (const said of toClaude) assert.equal(quickEdit(said, p), null, `${said}: ${label}`);
    for (const other of [`Number of ${many}`, `Left ${one} count`]) {
      const two = withParams({ a: size(label, 3), b: size(other, 4) });
      for (const said of [`5 ${many}`, `make it 5 ${many}`]) assert.equal(quickEdit(said, two), null, `${said}: ${label}, ${other}`);
    }
  }
  assert.equal(quickEdit('there are 5 ribs', withParams({ n: size('Left rib count', 3) })), null, 'only the ribs on the left are counted');
  assert.equal(quickEdit('there are 5 screws', withParams({ n: size('Set screw count', 3) })), null, 'other screws may be meant');
});

test('a count is changed at once by a wish for a number of things', () => {
  const size = (label, value, unit = '') => ({ label, value, unit, source: 'guess' });
  const things = [['Number of ribs', 'rib', 'ribs'], ['Hole count', 'hole', 'holes'], ['Slots', 'slot', 'slots'], ['Number of teeth', 'tooth', 'teeth']];
  for (const [label, one, many] of things) {
    const p = withParams({ n: size(label, 4), t: size(`${one} thickness`, 3, 'mm'), o: size('Number of bosses', 2) });
    const wishes = [
      `give it 6 ${many}`, `I want 6 ${many}`, `I'd like 6 ${many}`, `use 6 ${many}`, `I’d like six ${many}, please.`, `we would like 6 ${many}`, `I need 6 ${many}`,
      `Okay, can you give it 6 ${many}`, `let's use 6 ${many}`, `no, I want 6 ${many}`, `I think I want 6 ${many}`,
    ];
    for (const said of wishes) assert.deepEqual(quickEdits(said, p), [{ param: 'n', value: 6, unit: '', source: 'said', label }], said);
    assert.deepEqual(quickEdits(`give it 6 ${many} and 3 bosses`, p)?.map((l) => [l.param, l.value]), [['n', 6], ['o', 3]]);
    for (const wish of ['give it', 'I want', "I'd like", 'use']) {
      const toClaude = [
        `${wish} 6 more ${many}`, `${wish} 6 mm ${many}`, `${wish} 6 ${many} on the left`, `${wish} 6 of the ${many}`, `${wish} 6 left ${many}`, `${wish} 6 knobs`,
        `${wish} 2.5 ${many}`, `${wish} 0 ${many}`, `${wish} 6 or 7 ${many}`, `${wish} 6 ${many}?`, `${wish} #6 ${many}`,
      ];
      for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
      assert.equal(quickEdits(`${wish} 6 ${many}`, withParams({ n: size(`Left ${one} count`, 4) })), null, 'only those on the left are counted');
      assert.equal(quickEdits(`${wish} 6 ${many}`, withParams({ n: size(label, 4), l: size(`Left ${one} count`, 2) })), null, 'two counts fit');
      assert.equal(quickEdits(`${wish} 6 ${many}`, withParams({ t: size(`${one} thickness`, 3, 'mm') })), null, 'nothing counts them');
    }
    for (const said of [`add 6 ${many}`, `don't use 6 ${many}`, `maybe give it 6 ${many}`, `maybe use 6 ${many}`]) assert.equal(quickEdits(said, p), null, said);
  }
  assert.equal(quickEdits('make 6 ribs', withParams({ n: size('Number of ribs', 4) })), null, 'new ones may be meant');
});

test('an amount is taken off a size at once', () => {
  const size = (label, value, unit = 'mm', source = 'said') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Width', 50, 'mm', 'guess'), t: size('Wall', 2), a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, '') });
  const edit = (said, part = p) => quickEdits(said, part)?.map((l) => [l.param, l.value]) ?? null;
  const cases = [
    ['remove 3 mm from the length', ['l', 157]],
    ['Can you remove 3 mm from the length, please.', ['l', 157]],
    ['no, cut 1 cm off the length', ['l', 150]],
    ['shave 1 mm off the wall', ['t', 1]],
    ['shave the wall by 1 mm', ['t', 1]],
    ['remove 10 percent from the length', ['l', 144]],
    ['cut 5 degrees off the tilt angle', ['a', 25]],
    ['remove one from the rib count', ['n', 3]],
    ['remove 3 mm from the length and 5 mm from the width', ['l', 157], ['w', 45]],
    ['remove one rib and 3 mm from the length', ['n', 3], ['l', 157]],
  ];
  for (const [said, ...want] of cases) assert.deepEqual(edit(said), want, said);
  assert.equal(quickEdit('remove 3 mm from the width', p).source, 'guess', 'a guess made smaller is still a guess');

  const toClaude = [
    'remove 3 mm from the wall', 'cut 3 from the wall', 'cut 3 from the length', 'remove 3 mm from the top', 'remove 3 mm from the length at the end',
    'remove 3 mm from the length?', "don't remove 3 mm from the length", 'cut a hole 3 mm from the wall', 'remove 3 degrees from the length', 'remove 3 mm from the length and the width 45',
  ];
  for (const said of toClaude) assert.equal(edit(said), null, said);
});

test('"trim", "plus" and "minus" change a size at once by an amount', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 120), h: size('Overall height', 40, 'mm', 'said'), t: size('Wall thickness', 3), a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, '') });
  const edit = (said, ...more) => quickEdits(said, p, ...more)?.map((l) => [l.param, l.value]) ?? null;
  const cases = [
    ['trim 5 mm off the length', ['l', 115]],
    ['Can you trim 5 mm from the length, please.', ['l', 115]],
    ['trim 5 off the length', ['l', 115]],
    ['trim 5 mm off the length and 2 mm off the height', ['l', 115], ['h', 38]],
    ['the length minus 5', ['l', 115]],
    ['The length minus 5 mm.', ['l', 115]],
    ['length plus one centimeter', ['l', 130]],
    ['okay, the overall height plus 5', ['h', 45]],
    ['minus 5 on the height', ['h', 35]],
    ['minus 5 mm on the height', ['h', 35]],
    ['plus 5 on the length', ['l', 125]],
    ['plus 5 mm on the length', ['l', 125]],
    ['the wall thickness plus half a millimeter', ['t', 3.5]],
    ['the length minus 10 percent', ['l', 108]],
    ['the tilt angle minus 5 degrees', ['a', 25]],
    ['the rib count plus 1', ['n', 5]],
    ['the length minus 5 and the height plus 3', ['l', 115], ['h', 43]],
  ];
  for (const [said, ...want] of cases) assert.deepEqual(edit(said), want, said);
  assert.deepEqual(edit('the length minus 1', 'in'), [['l', 94.6]], 'the unit of the page');
  assert.equal(quickEdit('the length minus 5', p).source, 'guess');
  assert.equal(quickEdit('plus 5 on the height', p).source, 'said');

  const toClaude = [
    'trim the edge to 2 mm', 'trim 5 mm off the edge', 'trim 5 mm off the length?', "don't trim 5 mm off the length",
    'the length minus the wall', 'the length minus the wall thickness', 'the length minus 2 walls', 'the length minus the 3 mm wall', 'the height plus the length minus 5', 'the length and height minus 5', 'minus 5 on the length and height',
    'the height minus 40', 'minus 50 mm on the height', 'trim 40 mm off the height', // nothing left
    'the length minus 5?', 'is the length minus 5', 'the length minus 5 plus 3', 'the length minus 5 degrees', 'the length minus 5 at the end', 'plus 5 mm on the length at the end', 'the rib count minus half a millimeter',
    'the tilt angle is minus 5 degrees', 'set the tilt angle to minus 5 degrees', 'make the length minus 5', 'the height is the length minus 5', 'the length minus 5 instead', 'minus 5', 'plus 5 mm on the top',
  ];
  for (const said of toClaude) {
    assert.equal(edit(said), null, said);
    if (said !== 'minus 5') assert.equal(edit(said, 'mm', ['h']), null, `${said}: asked for the height`);
  }

  for (const said of ['trim 5 mm off the length', 'the length minus 5', 'minus 5 on the length']) {
    const lines = quickEdits(said, p);
    assert.equal(stepMade(said, lines[0], p.params.l, null).unclear, false, `${said}: "a bit more" goes on`);
    assert.equal(correctable(said, lines, 'mm'), null, said);
  }
  assert.deepEqual(correctable('trim the length to 100', quickEdits('trim the length to 100', p), 'mm'), { name: 'l', unit: 'mm' });
});

test('a count is changed at once by a whole number', () => {
  const size = (label, value, unit = '', source = 'said') => ({ label, value, unit, source });
  const things = [['Rib count', 'rib', 'ribs'], ['Number of teeth', 'tooth', 'teeth'], ['Set screw count', 'set screw', 'set screws']];
  for (const [label, one, many] of things) {
    const p = withParams({ n: size(label, 4, '', 'guess'), h: size(`${one} height`, 4, 'mm'), o: size('Number of bosses', 2) });
    const cases = [
      [`add two more ${many}`, 6], [`Okay, can you add 2 more ${many} please`, 6], [`two more ${many}`, 6], [`two ${many} more`, 6], [`one more ${one}`, 5], [`add one more ${one}`, 5],
      [`two fewer ${many}`, 2], [`two ${many} less`, 2], [`one ${one} less`, 3], [`one less ${one}`, 3], [`remove one ${one}`, 3], [`remove one more ${one}`, 3], [`remove three ${many}`, 1],
    ];
    for (const [said, value] of cases) assert.deepEqual(quickEdits(said, p), [{ param: 'n', value, unit: '', source: 'guess', label }], said);
    const toClaude = [
      `remove the ${one}`, `remove a ${one}`, `add one ${one}`, `add two more ${many} on the left`, `one ${one} less on the left`, `remove one ${one} from the back`, `remove one of the ${many}`,
      `remove four ${many}`, `five ${many} less`, `half a ${one} less`, `1.5 more ${many}`, `two more ${many}?`, `don't add two more ${many}`, `there are two more ${many}`, `two more ${one} height`, 'two more knobs', `two more 5 mm ${many}`,
      `two more ${many} and two bosses`, `okay, two fewer ${many} and three bosses`, `add two more ${many} and two bosses`, // two more bosses, or two in all?
    ];
    for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
    const two = withParams({ a: size(label, 4), b: size(`Left ${one} count`, 4) });
    assert.equal(quickEdit(`two more ${many}`, two), null, 'two counts fit');
    assert.equal(quickEdit(`two more left ${many}`, two)?.param, 'b');
  }
  assert.equal(quickEdit('two more ribs on the left', withParams({ n: size('Ribs on the left', 4) })), null, 'a place goes to Claude');
});

test('a count is changed at once by one more, or by a factor', () => {
  const size = (label, value, unit = '', source = 'said') => ({ label, value, unit, source });
  const things = [['Number of ribs', 'rib', 'ribs'], ['Hole count', 'hole', 'holes'], ['Number of teeth', 'tooth', 'teeth'], ['How many cooling fins', 'cooling fin', 'cooling fins'], ['Slots', 'slot', 'slots']];
  for (const [label, one, many] of things) {
    const p = withParams({ n: size(label, 4, '', 'guess'), t: size(`${one} thickness`, 3, 'mm'), h: size(`${one} height`, 10, 'mm'), o: size('Number of bosses', 2) });
    const cases = [
      [`add a ${one}`, 5], [`add another ${one}`, 5], [`Okay, can you add a ${one} please`, 5],
      [`twice as many ${many}`, 8], [`make the ${many} twice as many`, 8], [`Double the ${many}.`, 8], [`three times as many ${many}`, 12],
      [`half as many ${many}`, 2], [`make the ${many} half as many`, 2],
    ];
    for (const [said, value] of cases) assert.deepEqual(quickEdits(said, p), [{ param: 'n', value, unit: '', source: 'guess', label }], said);
    const toClaude = [
      `add a ${one} on the left`, `add a ${one} under the shelf`, `add a ${one} here`, `add a 5 mm ${one}`, `add a ${one} 5 mm thick`, `add a ${one}?`, `don't add a ${one}`, `add a ${one} and a knob`, `add ${many}`,
      `twice as many ${many} on the left`, `twice as many ${many} as bosses`, `twice as many ${many}?`, `are there twice as many ${many}`, `2 as many ${many}`, `double the ${one}`, `double the ${many} on the left`,
      'add a knob', 'twice as many knobs', 'double the knobs',
    ];
    for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
    const three = withParams({ n: size(label, 3) });
    assert.equal(quickEdits(`half as many ${many}`, three), null, 'no whole number');
    assert.equal(quickEdits(`half as many ${many}`, withParams({ n: size(label, 1) })), null, 'none left');
    const two = withParams({ a: size(label, 4), b: size(`Left ${one} count`, 4) });
    const none = withParams({ t: size(`${one} thickness`, 3, 'mm'), h: size(`${one} height`, 10, 'mm') });
    for (const said of [`add a ${one}`, `twice as many ${many}`, `double the ${many}`]) {
      assert.equal(quickEdits(said, two), null, `${said}: two counts fit`);
      assert.equal(quickEdits(said, none), null, `${said}: nothing counts them`);
    }
  }
  const round = withParams({ n: size('Hole count', 4), d: size('Hole diameter', 6, 'mm') });
  assert.equal(quickEdits('double the holes', round), null, 'the diameter may be meant');
  assert.equal(quickEdits('twice as many holes', round)?.[0].value, 8);
  assert.equal(quickEdits('add a rib under the shelf', withParams({ n: size('Ribs under shelf', 4) })), null, 'a place goes to Claude');
  assert.equal(correctable('add a rib', [{ param: 'n', value: 5, unit: '' }], 'mm'), null, '"no, two" is not the new count');
});

test('a size is changed at once when it is named in the plural', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ t: size('Wall thickness', 3), d: size('Hole diameter', 6), n: size('Hole count', 3, ''), r: size('Ribs height', 10), b: size('Boss diameter', 9), c: size('Cavity depth', 12), e: size('Edge radius', 2) });
  const edit = (...args) => {
    const line = quickEdit(...args);
    return line && [line.param, line.value];
  };
  const cases = [
    ['the walls are 2 mm thick', 't', 2],
    ['the walls are 2 thick', 't', 2],
    ['make the walls 1 mm thinner', 't', 2],
    ['the walls are 1 mm too thick', 't', 2],
    ['the holes are 8 mm', 'd', 8],
    ['the holes are 8 mm across', 'd', 8],
    ['the rib is 12 mm high', 'r', 12],
    ['make the rib 2 mm taller', 'r', 12],
    ['the bosses are 10 mm', 'b', 10],
    ['the cavities are 14 mm deep', 'c', 14],
    ['the edges radius is 3 mm', 'e', 3],
    ['add 1 mm to the edges radius', 'e', 3],
  ];
  for (const [said, param, value] of cases) assert.deepEqual(edit(said, p), [param, value], said);
  for (const said of ['the holes are 4', 'make the holes 4', 'the holes are 40 mm', 'are the walls 2 mm thick', 'the holes are 8 mm apart', 'the walls are 2 mm thick at the base', 'the edges are 3 mm']) {
    assert.equal(quickEdit(said, p), null, said);
  }
  assert.equal(quickEdit('the holes are 4', withParams({ d: size('Hole diameter', 6) })), null, 'it may be how many there are');
  assert.equal(quickEdit('add 1 to the hole', withParams({ n: size('Holes', 3, '') })), null, 'a count is no size of the hole');

  for (const [a, b] of [['Hole diameter', 'Hole diameter'], ['Left hole diameter', 'Right hole diameter'], ['Hole diameter', 'Large hole diameter']]) {
    const two = withParams({ a: size(a, 6), b: size(b, 7) });
    for (const said of ['the holes are 8 mm', 'make the holes 1 mm wider']) assert.equal(quickEdit(said, two), null, `${said}: ${a}, ${b}`);
  }
  const both = withParams({ one: size('Wall thickness', 3), all: size('Walls thickness', 4) });
  assert.deepEqual(edit('the walls are 5 mm thick', both), ['all', 5], 'an exact match goes first');
  assert.deepEqual(edit('make the wall 1 mm thinner', both), ['one', 2]);
});

test('a bare number with a fraction after a plural is a size, as it can be no count', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ hole_d: size('Hole diameter', 5), n: size('Number of holes', 4, ''), t: size('Rib thickness', 2), r: size('Rib count', 3, '') });
  const line = (param, value, label, unit = 'mm') => [{ param, value, unit, source: 'said', label }];
  for (const said of ['make the holes 5.5', 'the holes are 5.5', 'make the holes five and a half', 'the holes should be 5.5', 'change the holes to 5.5', 'make all the holes 5.5', 'make the holes 5.5 mm']) {
    assert.deepEqual(quickEdits(said, p), line('hole_d', 5.5, 'Hole diameter'), said);
  }
  for (const said of ['make the ribs 2.5', 'the ribs are two and a half']) assert.deepEqual(quickEdits(said, p), line('t', 2.5, 'Rib thickness'), said);
  for (const said of ['make the holes 6', 'the holes are 6', 'the holes are six', 'make the ribs 3', 'are the holes 5.5', '5.5 holes', 'add holes 5.5', 'make the holes 5.5 apart', 'make the holes 55.5']) {
    assert.equal(quickEdits(said, p), null, said);
  }
  const inches = withParams({ hole_d: size('Hole diameter', 1, 'in'), n: size('Number of holes', 4, '') });
  assert.deepEqual(quickEdits('make the holes 1.5', inches, 'in'), line('hole_d', 1.5, 'Hole diameter', 'in'));
  const called = withParams({ hole_d: size('Hole diameter', 5), n: size('Holes', 4, '') });
  assert.deepEqual(quickEdits('make the holes 5.5', called), line('hole_d', 5.5, 'Hole diameter'), 'not 5.5 holes');
  assert.deepEqual(quickEdits('make the turns 5.5', withParams({ n: size('Turns', 5, '') })), line('n', 5.5, 'Turns', ''), 'a spring may have half a turn');
  for (const [a, b] of [['Left hole diameter', 'Right hole diameter'], ['Hole diameter', 'Corner hole diameter']]) {
    const two = withParams({ a: size(a, 5), b: size(b, 5), n: size('Number of holes', 4, '') });
    for (const said of ['make the holes 5.5', 'the holes are 5.5']) assert.equal(quickEdits(said, two), null, `${said}: ${a}, ${b}`);
  }
});

test('"all", "both" and "all four" before a name mean that thing in the plural', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ d: size('Hole diameter', 7), n: size('Hole count', 3, ''), m: size('Mounting screw diameter', 5), t: size('Wall thickness', 3), r: size('Rib height', 10), s: size('Slot width', 5), o: size('Post diameter', 9), g: size('Post spacing', 40), f: size('Foot height', 12), z: size('Tooth depth', 4) });
  const line = (param, value) => ({ param, value, unit: 'mm', source: 'said', label: p.params[param].label });
  const cases = [
    ['all the holes are 8 mm', 'd', 8],
    ['all holes are 8 mm', 'd', 8],
    ['All of the holes are 8 mm.', 'd', 8],
    ['both holes are 6 mm', 'd', 6],
    ['both holes are six mil', 'd', 6],
    ['both the holes are 6 mm', 'd', 6],
    ['all four holes are 8 mm', 'd', 8],
    ['make all 4 holes 8 mm', 'd', 8],
    ['all of the twenty four holes are 8 mm', 'd', 8],
    ['all four of the holes are 8 mm', 'd', 8],
    ['no, all four holes should be 8 mm', 'd', 8],
    ['can you make both holes 8 mm in diameter', 'd', 8],
    ['make all the mounting screws 6 mm', 'm', 6],
    ['both mounting screws should be 6 mm', 'm', 6],
    ['all four walls are 4 mm thick', 't', 4],
    ['all the ribs are 12 mm high', 'r', 12],
    ['both slots are 6 mm wide', 's', 6],
    ['all three posts are 10 mm', 'o', 10],
    ['all four posts are 45 mm apart', 'g', 45],
    ['both feet are 14 mm high', 'f', 14],
    ['all the teeth are 5 mm deep', 'z', 5],
  ];
  for (const [said, param, value] of cases) assert.deepEqual(quickEdits(said, p), [line(param, value)], said);
  assert.deepEqual(quickEdits('All four holes are 8 mm, and both walls are 4 mm', p), [line('d', 8), line('t', 4)]);
  assert.deepEqual(quickEdits('make all four holes 1 mm wider', p), [{ ...line('d', 8), source: 'guess' }]);

  const mounting = withParams({ d: size('Hole diameter', 5), m: size('Mounting hole diameter', 5) });
  for (const said of ['make all the mounting holes 6 mm', 'both mounting holes should be 6 mm']) assert.equal(quickEdits(said, mounting)?.[0].param, 'm', said);

  const toClaude = [
    'all the holes are 8', 'all four holes', 'make all 8 holes', 'are both holes 6 mm', 'not all holes are 8 mm', 'all but two holes are 8 mm', 'all the other holes are 8 mm',
    'all 8 mm holes are 6 mm', 'all eight millimeter holes are 6 mm', 'the hole is 8 mm all the way through', 'all the wall is 4 mm', 'both holes and slots are 6 mm', 'make both 6 mm', 'all the knobs are 8 mm',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);

  for (const [a, b] of [['Hole diameter', 'Hole diameter'], ['Left hole diameter', 'Right hole diameter'], ['Hole diameter', 'Large hole diameter'], ['Holes diameter', 'Large hole diameter'], ['Holes', 'Large hole diameter']]) {
    const two = withParams({ a: size(a, 6), b: size(b, 7) });
    for (const said of ['all the holes are 8 mm', 'both holes are 8 mm', 'all four holes are 8 mm', 'make all the holes 1 mm wider']) assert.equal(quickEdits(said, two), null, `${said}: ${a}, ${b}`);
  }
});

test('a hole is given by the metric screw that goes through it', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const hole = (id, d, more = {}) => ({ id, type: 'hole', axis: '-Z', at: [0, 0, 5], d, depth: 'through', ...more });
  const withHoles = (params, ...features) => ({ ...withParams({ t: size('Wall thickness', 3), ...params }), features });
  const one = withHoles({ d: size('Hole diameter', 4) }, hole('hole_1', 'd'), hole('hole_2', 'd'));
  const line = (param, value, label) => ({ param, value, unit: 'mm', source: 'said', label });
  const m5 = line('d', 5.5, 'Hole diameter (M5)');

  const sayings = [
    'make the holes M5', 'Make the holes m 5.', 'make the holes M five', 'can you make the holes M5 please', 'no, make the holes M5', 'make all the holes M5', 'make both holes M5',
    'the holes should fit an M5 screw', 'the holes are for M5 screws', 'the hole is for an M5 screw', 'the holes need to fit M5 bolts', 'the holes need to be M5', 'the hole takes an M5 bolt',
    'make the holes big enough for M5 screws', 'make the holes fit an M5 screw', 'change the holes to M5', 'set the hole diameter to M5', 'M5 holes', 'm 5 holes', 'M five holes',
  ];
  for (const said of sayings) assert.deepEqual(quickEdits(said, one), [m5], said);
  const table = { M2: 2.4, 'M2.5': 2.9, M3: 3.4, M4: 4.5, M5: 5.5, M6: 6.6, M8: 9, M10: 11, M12: 13.5 };
  for (const [screw, value] of Object.entries(table)) assert.deepEqual(quickEdits(`make the holes ${screw}`, one), [line('d', value, `Hole diameter (${screw})`)], screw);
  assert.equal(quickEdits('make the holes M two point five', one)?.[0].value, 2.9);

  const two = withHoles({ a: size('Mounting hole diameter', 4), b: size('Cable hole diameter', 8) }, hole('mount', 'a', { label: 'Corner holes' }), hole('cable', 'b'));
  for (const said of sayings) assert.equal(quickEdits(said, two), null, `${said}: two sizes fit`);
  const mounting = line('a', 5.5, 'Mounting hole diameter (M5)');
  for (const said of ['make the mounting holes M5', 'the mounting holes should fit an M5 screw', 'the mounting hole is for an M5 screw', 'M5 mounting holes', 'make the corner holes M5']) assert.deepEqual(quickEdits(said, two), [mounting], said);

  const toClaude = [
    'tap the holes for M5', 'add an M5 hole', 'add M5 holes', 'make an M5 hole', 'make holes for M5 screws', 'an M5 hole', 'I want an M5 hole', 'make the holes tapped M5', 'make the holes M5 threaded',
    'the threaded holes are M5', 'the holes are for M5 countersunk screws', 'the holes are for M5 nuts', 'the holes should fit an M5 insert', 'the holes are not M5', 'are the holes M5', 'the holes are M5?',
    'make the holes M7', 'make the holes M5 or M6', 'make the holes M5 on the left', 'make the holes M5 x 20', 'make the left holes M5', 'make the wall M5', 'make the holes 5 m', 'make it M5',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, one), null, said);

  const unclear = {
    'has a thread': [{ d: size('Hole diameter', 4) }, hole('h', 'd', { thread: 'M4' })],
    'has room for the head': [{ d: size('Hole diameter', 4) }, hole('h', 'd', { cbore: { d: 8, depth: 3 } })],
    'is for an insert': [{ d: size('Insert hole diameter', 4) }, hole('h', 'd')],
    'has a plain number': [{ d: size('Hole diameter', 4) }, hole('h', 4)],
    'has a size worked out': [{ d: size('Hole diameter', 4) }, hole('h', 'd + 1')],
    'is not the only one': [{ d: size('Hole diameter', 4), c: size('Finger hole diameter', 20) }, hole('h', 'd'), { id: 'finger', type: 'cylinder', op: 'cut', d: 'c' }],
  };
  for (const [why, [params, ...features]] of Object.entries(unclear)) assert.equal(quickEdits('make the holes M5', withHoles(params, ...features)), null, why);
  const shared = withHoles({ d: size('Hole diameter', 4) }, hole('left_hole', 'd'), hole('right_hole', 'd'));
  assert.equal(quickEdits('make the left hole M5', shared), null, 'the right one would change too');
});

test('the screw in the label of a hole goes when the hole gets another size', () => {
  const p = { ...withParams({ d: { label: 'Hole diameter', value: 4, unit: 'mm', source: 'guess' } }), features: [{ id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 5], d: 'd', depth: 'through' }] };
  const say = (said) => {
    for (const line of quickEdits(said, p)) applyLine(p, line);
    return [p.params.d.value, p.params.d.label];
  };
  assert.deepEqual(say('make the holes M5'), [5.5, 'Hole diameter (M5)']);
  assert.deepEqual(say('make the holes M6'), [6.6, 'Hole diameter (M6)']);
  assert.deepEqual(say('the hole is 7 mm'), [7, 'Hole diameter']);
  say('make the holes M5');
  assert.deepEqual(say('make the hole 1 mm bigger'), [6.5, 'Hole diameter']);
  say('make the holes M5');
  assert.deepEqual(say('the hole radius is 4 mm'), [8, 'Hole diameter']);
  say('make the holes M5');
  applyLine(p, { param: 'd', value: 5.5, unit: 'mm', source: 'typed' });
  assert.equal(p.params.d.label, 'Hole diameter (M5)');
  applyLine(p, { param: 'd', value: 6, unit: 'mm', source: 'typed' });
  assert.equal(p.params.d.label, 'Hole diameter');
  say('make the holes M5');
  scaleWhole(p, 2);
  assert.deepEqual([p.params.d.value, p.params.d.label], [11, 'Hole diameter']);
  p.params.d.label = 'M4 hole diameter';
  assert.deepEqual(say('make the holes M5'), [5.5, 'M5 hole diameter']);
});

test('the distance between equal things is changed at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ s: size('Hole spacing', 40), d: size('Hole diameter', 6), e: size('Hole edge distance', 8), g: size('Rib gap', 10), t: size('Rib thickness', 2), n: size('Rib count', 4, ''), f: size('Distance between cooling fins', 5) });
  const line = (param, value, unit = 'mm') => ({ param, value, unit, source: 'said', label: p.params[param].label });
  const cases = [
    ['the holes are 45 mm apart', line('s', 45)],
    ['The holes are forty five apart.', line('s', 45)],
    ['make the holes 45 mm apart', line('s', 45)],
    ['space the holes 45 mm apart please', line('s', 45)],
    ['can you space the holes 45 mm apart', line('s', 45)],
    ['no, space the holes 45 mm apart', line('s', 45)],
    ['no, the holes need to be 45 mm apart', line('s', 45)],
    ['the holes are spaced 2 inches apart', line('s', 2, 'in')],
    ['the holes are 45 mm center to center', line('s', 45)],
    ['the holes are 45 mm centre to centre', line('s', 45)],
    ['the holes are 45 mm center-to-center', line('s', 45)],
    ['the holes are 45 mm on center', line('s', 45)],
    ['the holes are 45 mm apart on center', line('s', 45)],
    ['space the ribs 12 mm apart', line('g', 12)],
    ['the cooling fins are 6 mm apart', line('f', 6)],
  ];
  for (const [said, want] of cases) assert.deepEqual(quickEdits(said, p), [want], said);
  assert.deepEqual(quickEdits('space the holes 45 mm apart and the ribs 12 mm apart', p), [line('s', 45), line('g', 12)]);
  assert.equal(quickEdit('the holes are 2 apart', p, 'in').unit, 'in');

  const toClaude = [
    'the ribs are 12 mm center to center', 'the ribs are 12 mm on center', // the gap is the clear space
    'the holes are 45 mm apart?', 'are the holes 45 mm apart', 'the holes are not 45 mm apart', 'the holes are 45 degrees apart', 'the holes are 45 percent apart',
    'the holes are 45 mm apart at the base', 'the bosses are 45 mm apart', 'make them 45 mm apart', 'make holes 45 mm apart', 'add the holes 45 mm apart', 'the holes are 5 mm further apart',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);

  const between = ['Hole pitch', 'Bottom hole spacing', 'Hole spacing X', 'Holes apart', 'How far apart the holes are', 'Hole center distance', 'Hole-to-hole distance', 'Center to center distance of holes', 'Spacing between holes along X', 'Gap between the two holes'];
  for (const label of between) assert.equal(quickEdits('the holes are 45 mm apart', withParams({ a: size(label, 40) }))?.[0].value, 45, label);
  const other = ['Hole diameter', 'Hole edge distance', 'Hole to edge distance', 'Distance from slot to hole', 'Distance between hole and slot', 'Hole row spacing', 'Hole gap depth', 'Rib spacing'];
  for (const label of other) {
    const one = withParams({ a: size(label, 6) });
    assert.equal(quickEdits('the holes are 7 mm apart', one), null, label);
    assert.equal(one.params.a.value, 6);
  }
  for (const [a, b] of [['Hole spacing X', 'Hole spacing Y'], ['Hole spacing', 'Bottom hole spacing'], ['Hole spacing', 'Hole gap']]) {
    assert.equal(quickEdits('the holes are 45 mm apart', withParams({ a: size(a, 40), b: size(b, 30) })), null, `${a}, ${b}`);
  }
  assert.equal(quickEdit('the holes are 45 mm center to center', withParams({ a: size('Hole gap', 30), b: size('Hole spacing', 40) })).param, 'b');
});

test('the distance from the edge is changed at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ d: size('Hole diameter', 6), h: size('Hole depth', 10), e: size('Hole distance from edge', 8), s: size('Slot edge offset', 5), w: size('Slot width', 4), r: size('Rib to edge distance', 7), t: size('Rib thickness', 2) });
  const line = (param, value, unit = 'mm') => ({ param, value, unit, source: 'said', label: p.params[param].label });
  const cases = [
    ['make the holes 12 mm from the edge', line('e', 12)],
    ['Put the holes 12 mm from the edge.', line('e', 12)],
    ['can you put the holes 12 mm from the edge please', line('e', 12)],
    ['move the hole 12 mm from the edge', line('e', 12)],
    ['set the holes to 12 mm from the edge', line('e', 12)],
    ['the holes are 12 mm from the edge', line('e', 12)],
    ['the holes should be 12 mm in from the edge', line('e', 12)],
    ['no, the holes need to be twelve from the edge', line('e', 12)],
    ['all the holes are 12 mm from the edge', line('e', 12)],
    ['the hole distance is 12 mm from the edge', line('e', 12)],
    ['put the slot half an inch from the edge', line('s', 0.5, 'in')],
    ['make the ribs 9 mm from the edges', line('r', 9)],
  ];
  for (const [said, want] of cases) assert.deepEqual(quickEdits(said, p), [want], said);
  assert.equal(quickEdit('the holes are 2 in from the edge', p, 'in').unit, 'in');

  const toClaude = [
    'a 6 mm hole 10 mm from the edge', 'put a hole 10 mm from the edge', 'make the 7 mm holes 10 mm from the edge', 'add a hole 10 mm from the edge',
    'the hole is 7 mm and 10 mm from the edge', 'the holes are 7 mm wide and 10 mm from the edge', 'the hole is 7 mm deep, 10 mm from the edge',
    'put the bosses 12 mm from the edge', 'put the holes 12 mm from the left edge', 'put the holes 12 mm from the edge of the slot', 'put the holes and slots 12 mm from the edge',
    'are the holes 12 mm from the edge', 'the holes are 12 mm from the edge?', 'the holes are not 12 mm from the edge', 'the holes are 12 degrees from the edge',
    'move the holes 5 mm further from the edge', 'move the holes 5 mm in from the edge', 'move the holes 5 mm away from the edge', 'the holes are 12 in from the edge',
    'the hole diameter is 7 mm from the edge', 'the hole depth is 7 mm from the edge',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  assert.equal(quickEdits('the holes are 7 mm from the edge', p, 'mm', ['d'])[0].param, 'e', 'also when Claude asked for the diameter');

  const said = (text, ...labels) => quickEdits(text, withParams(Object.fromEntries(labels.map((label, i) => [`p${i}`, size(label, 8)]))))?.map((l) => [l.param, l.value]) ?? null;
  for (const label of ['Edge distance', 'Edge margin', 'Hole inset from the edge', 'Hole-to-edge distance', 'Distance from hole center to edge', 'Edge offset of the holes', 'Hole from edge', 'Hole distance from left edge']) {
    assert.deepEqual(said('put the holes 12 mm from the edge', 'Hole diameter', label), [['p1', 12]], label);
  }
  for (const label of ['Edge radius', 'Edge distance between holes', 'Hole edge to slot distance', 'Hole edge diameter', 'Slot edge distance', 'Large hole edge distance', 'Hole spacing', 'Hole inset']) {
    assert.equal(said('put the holes 12 mm from the edge', 'Hole diameter', label), null, label);
  }
  for (const sides of [['Hole distance from left edge', 'Hole distance from right edge'], ['Left edge distance', 'Right edge distance'], ['Hole edge distance (left)', 'Hole edge distance (right)']]) {
    assert.equal(said('put the holes 12 mm from the edge', ...sides), null, sides[0]);
    assert.deepEqual(said('put the holes 12 mm from the left edge', ...sides), [['p0', 12]], sides[0]);
    assert.deepEqual(said('the holes are 12 mm from the right edge', ...sides), [['p1', 12]], sides[0]);
    assert.equal(said('put the holes 12 mm from the top edge', ...sides), null, sides[0]);
  }
  assert.equal(said('put the holes 12 mm from the edge', 'Hole edge distance', 'Large hole edge distance'), null);
  assert.equal(said('put the holes 12 mm from the left edge', 'Left hole edge distance'), null, 'the left hole, not the left edge');
  assert.deepEqual(said('put the left hole 12 mm from the edge', 'Left hole edge distance', 'Right hole edge distance'), [['p0', 12]]);

  const used = { ...withParams({ e: size('Edge distance', 8), d: size('Hole diameter', 6) }), features: [{ id: 'hole_1', type: 'hole', d: 'd', at: ['e', 0, 0] }] };
  assert.equal(quickEdits('put the holes 12 mm from the edge', used)[0].param, 'e');
  assert.equal(quickEdits('put the slots 12 mm from the edge', used), null, 'only the holes use it');
});

test('equal things are moved apart or together at once, with a number or without', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ s: size('Hole spacing', 40), d: size('Hole diameter', 6), g: size('Rib gap', 10), l: size('Slot pitch', 1, 'in'), o: size('Distance between posts', 30), x: size('Peg spacing X', 20), y: size('Peg spacing Y', 20) });
  const edit = (said) => quickEdits(said, p)?.map((l) => [l.param, l.value, l.source]) ?? null;
  const cases = [
    ['move the holes 50 mm apart', 's', 50, 'said'],
    ['put the holes 50 mm apart', 's', 50, 'said'],
    ['set the holes 50 mm apart', 's', 50, 'said'],
    ['can you move the holes 50 mm apart', 's', 50, 'said'],
    ['no, move the holes 50 mm apart', 's', 50, 'said'],
    ['make the holes further apart', 's', 48],
    ['Move the holes farther apart, please.', 's', 48],
    ['can you move the holes further apart', 's', 48],
    ['I want to put all the holes further apart', 's', 48],
    ['the holes should be further apart', 's', 48],
    ['make the holes closer together', 's', 32],
    ['make the holes a bit closer together', 's', 36],
    ['move the holes a little further apart', 's', 44],
    ['make the ribs slightly further apart', 'g', 11],
    ['move the slots closer together', 'l', 0.8],
    ['move the posts further apart', 'o', 36],
    ['make the holes much further apart', 's', 60],
    ['move the holes a lot closer together', 's', 27],
  ];
  for (const [said, param, value, source = 'guess'] of cases) assert.deepEqual(edit(said), [[param, value, source]], said);
  assert.deepEqual(edit('move the holes 50 mm apart and the ribs 12 mm apart'), [['s', 50, 'said'], ['g', 12, 'said']]);

  const toClaude = [
    'move the holes 5 mm to the left', 'can you move the holes 5 mm to the left', 'no, move the holes 5 mm to the left', 'move the holes 5 mm further apart', 'move the holes 5 mm closer together', 'move the holes apart',
    'move the pegs further apart', 'move the pegs 25 mm apart', 'move the bosses further apart', 'move them further apart', // two spacings, or none
    'make the holes further apart?', 'are the holes further apart', "don't move the holes further apart", 'maybe move the holes further apart', 'maybe move the holes 50 mm apart',
    'make the holes further apart at the base', 'make the holes further apart again', 'make the holes further apart instead', 'move the holes closer to the edge',
  ];
  for (const said of toClaude) assert.equal(edit(said), null, said);
});

test('a size is changed at once by a verb such as increase or reduce', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Length', 100), w: size('Width', 40), t: size('Wall thickness', 3), h: size('Overall height', 20), b: size('Base height', 8), r: size('Arm length', 50), a: size('Tilt angle', 30, 'deg') });
  const cases = [
    ['increase the length by 10 mm', 'l', 110],
    ['Reduce the width by 5 mm.', 'w', 35],
    ['make the width 5 mm less', 'w', 35],
    ['make the width 5 mm more', 'w', 45],
    ['shorten the length by 5 mm', 'l', 95],
    ['okay, lengthen the arm by 1 cm please', 'r', 60],
    ['extend the length by ten millimeters', 'l', 110],
    ['raise the height by 5', 'h', 25],
    ['lower the height of the base by 2 mm', 'b', 6],
    ['decrease the wall thickness by half a millimeter', 't', 2.5],
    ['cut the length by 1 inch', 'l', 74.6],
    ['increase the tilt angle by 5 degrees', 'a', 35, 'deg'],
  ];
  for (const [said, param, value, unit = 'mm'] of cases) {
    assert.deepEqual(quickEdit(said, p), { param, value, unit, source: 'guess', label: p.params[param].label }, said);
  }
  const newSizes = [
    ['increase the length to 120 mm', 'l', 120],
    ['reduce the length to 80', 'l', 80],
    ['increase the length to 5 inches', 'l', 5, 'in'],
    ['lower the height to 15 mm', 'h', 15],
  ];
  for (const [said, param, value, unit = 'mm'] of newSizes) {
    assert.deepEqual(quickEdit(said, p), { param, value, unit, source: 'said', label: p.params[param].label }, said);
  }

  const toClaude = [
    'reduce the length to 120 mm', 'increase the length to 80 mm', 'increase the length to 100 mm', 'reduce the length to 5 inches', // not in that direction
    'reduce the width by 50 mm', 'reduce the width by 40 mm', // nothing left
    'lengthen the width by 5 mm', 'shorten the wall thickness by 1 mm', 'lower the width by 5 mm', 'raise the length to 120 mm', 'increase the length by 5 degrees', 'increase the tilt angle to 40 mm', // does not fit
    'lower the base by 2 mm', 'raise the base to 10 mm', // may move it
    'increase the slot by 5 mm', 'cut the wall by 1 mm', 'increase it by 5 mm', // no known size
    'increase the length by 10 mm?', 'should I reduce the width by 5 mm', "don't increase the length by 10 mm",
    'increase the length by 3/8',
    'increase the length by 10 mm at the end', 'increase the length and width by 5 mm', 'increase the length by 10 mm and reduce the width by 5 mm', 'increase the length to 120 mm on the left',
  ];
  for (const said of toClaude) assert.equal(quickEdit(said, p), null, said);
  const two = withParams({ a: size('Arm length', 50), b: size('Arm length', 60) });
  for (const said of ['increase the arm length by 5 mm', 'lengthen the arm by 5 mm', 'increase the arm length to 70 mm']) assert.equal(quickEdit(said, two), null, 'two sizes fit');
  const cut = withParams({ d: size('Depth', 10), c: size('Cut depth', 4) });
  assert.equal(quickEdit('cut depth to 5 mm', cut).param, 'c', 'the name of a size, not a verb');
  assert.equal(quickEdit('cut depth by 5 mm', cut), null);
});

test('a verb that names a direction changes the matching size at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const sizes = { l: size('Overall length', 160), w: size('Overall width', 40), h: size('Overall height', 30), t: size('Wall thickness', 3), s: size('Slot width', 5), d: size('Slot depth', 8) };
  const p = withParams(sizes);
  const edit = (said, part = p) => quickEdits(said, part)?.map((l) => [l.param, l.value]) ?? null;
  const cases = [
    ['shorten it to 150', ['l', 150]],
    ['shorten it by 10 mm', ['l', 150]],
    ['can you shorten the whole thing to 15 cm', ['l', 15]],
    ['shorten it by 10 percent', ['l', 144]],
    ['lengthen it to 170', ['l', 170]],
    ['lengthen it by 10 mm', ['l', 170]],
    ['stretch it to 170', ['l', 170]],
    ['Stretch the part by 10 mm.', ['l', 170]],
    ['widen it by 5 mm', ['w', 45]],
    ['widen it to 50', ['w', 50]],
    ['narrow it to 35', ['w', 35]],
    ['narrow the part by 5 mm', ['w', 35]],
    ['widen the slot to 6 mm', ['s', 6]],
    ['narrow the slot by 1 mm', ['s', 4]],
    ['shorten the height to 20', ['h', 20]],
    ['shorten it to 150 and widen it to 50', ['l', 150], ['w', 50]],
  ];
  for (const [said, ...want] of cases) assert.deepEqual(edit(said), want, said);

  const toClaude = [
    'shorten it to 200', 'shorten it to 160', 'lengthen it to 150', 'stretch it to 150', 'widen it to 30', 'narrow it to 50', 'widen the slot to 4 mm', // not in that direction
    'shorten it', 'widen it', 'stretch the part', 'shorten it by 160 mm', // no number, or nothing left
    'widen the wall by 1 mm', 'stretch the slot to 6 mm', 'widen the lid by 5 mm', // no such size
    'widen it to 50 mm?', "don't shorten it to 150", 'widen it to 50 at the top',
  ];
  for (const said of toClaude) assert.equal(edit(said), null, said);
  const { l, ...noLength } = sizes;
  for (const said of ['shorten it by 10 mm', 'shorten it to 20', 'stretch it by 10 mm']) assert.equal(edit(said, withParams(noLength)), null, 'no overall length');
  const round = withParams({ ...sizes, r: size('Overall diameter', 50) });
  for (const said of ['widen it by 5 mm', 'narrow it to 35']) assert.equal(edit(said, round), null, 'two sizes fit');
  assert.equal(edit('widen the slot to 6 mm', withParams({ ...sizes, u: size('Slot width', 4) })), null, 'two slots');

  const narrow = withParams({ l, n: size('Narrow slot width', 5), w: size('Wide slot width', 9) });
  assert.deepEqual(edit('the narrow slot is 6 wide, and the length 150', narrow), [['n', 6], ['l', 150]], 'a name, not a verb');
  assert.deepEqual(edit('I think the narrow slot width is 6 mm', narrow), [['n', 6]]);
});

test('a size is changed at once in other everyday words for it', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ t: size('Wall thickness', 2), l: size('Overall length', 160), d: size('Hole diameter', 6), s: size('Shelf thickness', 18), n: size('Rib count', 4, '') });
  const edit = (said, part = p) => quickEdits(said, part)?.map((l) => [l.param, l.value]) ?? null;
  const cases = [
    ['increase the wall to 3 mm', ['t', 3]],
    ['increase the wall by 1 mm', ['t', 3]],
    ['reduce the wall to 1 mm', ['t', 1]],
    ['decrease the walls by 0.5 mm', ['t', 1.5]],
    ['add 2 mm to the wall', ['t', 4]],
    ['increase the hole by 2 mm', ['d', 8]],
    ['Bring the length down to 150 mm.', ['l', 150]],
    ['bring the length down to 150', ['l', 150]],
    ['bring down the length to 150', ['l', 150]],
    ['bring the length up by 10 mm', ['l', 170]],
    ['can you bring the wall up to 3 mm', ['t', 3]],
    ['bring the wall up to 3 mm and the length down to 150 mm', ['t', 3], ['l', 150]],
    ['the wall is supposed to be 3 mm', ['t', 3]],
    ["No, the wall's supposed to be 3 mm thick.", ['t', 3]],
    ['the walls are supposed to be 3 mm', ['t', 3]],
    ["it's supposed to be 170 mm long", ['l', 170]],
    ['the length is supposed to be 10 mm longer', ['l', 170]],
    ['can we make the wall 3 mm', ['t', 3]],
    ['Could we please make the wall 3 mm?', ['t', 3]],
    ['can we reduce the length to 150 mm', ['l', 150]],
  ];
  for (const [said, ...want] of cases) assert.deepEqual(edit(said), want, said);

  const toClaude = [
    'is the wall supposed to be 3 mm', 'is the wall 3 mm', 'the wall is not supposed to be 3 mm', "the wall isn't supposed to be 3 mm", 'the wall was supposed to be 3 mm',
    'increase the wall to 1 mm', 'reduce the wall to 3 mm', 'bring the wall up to 1 mm', 'bring the length down to 170 mm', // not in that direction
    'increase the wall to 40 mm', 'add 10 mm to the wall', 'reduce the wall by 2 mm', // may be its height, or nothing left
    'extend the wall by 1 mm', 'cut the wall by 1 mm', 'bring the shelf down by 5 mm', 'bring the wall to the front by 3 mm', // another size, or a move
    'bring it down to 150 mm', 'increase the wall to 3 mm at the base', "don't increase the wall to 3 mm", 'can we see the wall 3 mm', 'can we make a 5 mm hole', 'increase the ribs by 1 mm',
  ];
  for (const said of toClaude) assert.equal(edit(said), null, said);
  const two = withParams({ a: size('Wall thickness', 2), b: size('Total wall thickness', 2) });
  for (const said of ['increase the wall to 3 mm', 'add 1 mm to the wall', 'bring the wall up to 3 mm']) assert.equal(edit(said, two), null, 'two sizes fit');
});

test('a size called wrong and then given, or bumped up, changes at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ h: size('Overall height', 30), t: size('Wall thickness', 3), d: size('Hole diameter', 6), e: size('Hole distance from left edge', 10) });
  const cases = [
    ['the height is wrong, it is 45', 'h', 45],
    ['the height is wrong it should be 45', 'h', 45],
    ['The height is wrong. It is 45.', 'h', 45],
    ["the wall is not right, it's 4 mm", 't', 4],
    ["No, the walls aren't quite right, they're 4 mm thick", 't', 4],
    ['the height is incorrect, it needs to be 2 inches', 'h', 2, 'in'],
    ['the total height is wrong, make it 45', 'h', 45],
    ['the hole radius is wrong, it is 4', 'd', 8],
    ['bump the height up to 60', 'h', 60],
    ['can you bump up the height to 60 please', 'h', 60],
    ['bump the wall up to 4', 't', 4],
    ['bring the wall up to 4', 't', 4],
  ];
  for (const [said, param, value, unit = 'mm'] of cases) assert.deepEqual(quickEdits(said, p), [{ param, value, unit, source: 'said', label: p.params[param].label }], said);

  const toClaude = [
    'the hole is wrong, it is on the left', 'the hole is wrong, it is 8 mm from the left edge', 'the height is wrong', // no new size of what is wrong
    'the height is wrong, it is 30', // that is what is wrong
    'the height is not wrong, it is 45', 'the height is wrong, it is not 45', 'the height is wrong, it is 45?', 'is the height wrong, it is 45', 'if the height is wrong it is 45',
    'the wall and the height are wrong, it is 45', 'the height is wrong, it is 45 or 50', 'the height is wrong, the wall is 4', 'the lid is wrong, it is 45', 'it is wrong, it is 45',
    'the height is wrong, it is 5 mm longer', 'the height is wrong, it is 45 degrees', 'the height is wrong, it is 45 mm wide', 'the wall is wrong, it is 40', // may be about another size
    'bump the wall up to 2 mm', "don't bump the height up to 60", 'bump the lid up to 60',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  const two = withParams({ a: size('Wall thickness', 2), b: size('Total wall thickness', 2) });
  for (const said of ['the wall is wrong, it is 3 mm', 'bump the wall up to 3 mm']) assert.equal(quickEdits(said, two), null, `${said}: two sizes fit`);
});

test('a polite or corrective sentence changes a size at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ t: size('Wall thickness', 2), l: size('Overall length', 160), d: size('Hole diameter', 9.525), s: size('Shelf depth', 24, 'in'), a: size('Tilt angle', 30, 'deg') });
  const cases = [
    ['the wall needs to be 3 mm', 't', 3],
    ['the wall has to be 3 mm', 't', 3],
    ['The walls must be 3 mm thick.', 't', 3],
    ['I want the wall to be 3 mm', 't', 3],
    ['I’d like the tilt angle to be 35', 'a', 35, 'deg'],
    ['I need you to make the length 170', 'l', 170],
    ['I want to change the hole to 10 mm', 'd', 10],
    ['can you make the wall 3 mm', 't', 3],
    ['Okay, could you please set the length to 170 mm?', 'l', 170],
    ['would you make the hole 8 mm please', 'd', 8],
    ['can you increase the length by 10 mm', 'l', 170],
    ['could you add 10 mm to the length', 'l', 170],
    ['the length needs to be 10 mm longer', 'l', 170],
    ['I want the whole thing to be 170 long', 'l', 170],
    ['no the wall is 3 mm', 't', 3],
    ['No, no, the length should be 170 mm.', 'l', 170],
    ['no, can you make the wall 3 mm', 't', 3],
    ["no, it's 170 mm long", 'l', 170],
    ['change the wall from 2 mm to 3 mm', 't', 3],
    ['change the wall from 2 to 3 mm', 't', 3],
    ['make the wall from 2 mm to 3', 't', 3],
    ['set the length from 160 to 170', 'l', 170],
    ['can you change the hole from 9.5 mm to 10 mm please', 'd', 10],
    ['change the hole from 3/8 to 1/2 inch', 'd', 0.5, 'in'],
    ['change the shelf depth from 2 feet to 3', 's', 36, 'in'],
    ['change the tilt angle from 30 to 35 degrees', 'a', 35, 'deg'],
    ['make the wall thicker by 1 mm', 't', 3],
    ['make the length longer by 10 mm', 'l', 170],
    ['can you make the length shorter by 1 cm', 'l', 150],
  ];
  for (const [said, param, value, unit = 'mm'] of cases) {
    assert.deepEqual(quickEdit(said, p), { param, value, unit, source: 'said', label: p.params[param].label }, said);
  }
  for (const said of ['it needs to be 170', 'no, it has to be 170', 'change it from 160 to 170']) assert.equal(quickEdit(said, p, 'mm', ['l'])?.value, 170, said);

  const toClaude = [
    'can you make the wall 3 mm and round it', 'I want the wall to be 3 mm at the base', 'can you make sure the wall is 3 mm', 'would you say the wall is 3 mm',
    'is the wall 3 mm', 'no, is the wall 3 mm', 'does the wall need to be 3 mm', 'can you measure is the wall 3 mm', 'I need to measure the wall 3 mm',
    "it's no 160", 'no wall 3 mm', 'no hole is 8 mm', 'no, the 8 mm hole', "the wall doesn't need to be 3 mm", 'the wall used to be 3 mm',
    'I want a 10 mm hole', 'I need 10 mm holes', 'can you make a 10 mm hole', // may be another hole
    'change the wall from 5 mm to 3 mm', 'change the wall from 2 inches to 3 mm', 'change the wall from 2 degrees to 3', 'change the shelf depth from 2 to 3 feet and the wall', 'change the slot from 2 mm to 3 mm', 'change it from 2 mm to 3 mm',
    'change the wall from 2 mm to 3 mm at the base', 'the wall is from 2 mm to 3 mm', 'make the length from 160 mm to 10 mm longer', 'move the wall from 2 mm to 3 mm',
    'make the wall longer by 1 mm', 'make it thicker by 1 mm', 'make the wall thinner by 2 mm', 'make the wall thicker by 1 mm at the base',
  ];
  for (const said of toClaude) assert.equal(quickEdit(said, p), null, said);
  const two = withParams({ a: size('Arm length', 50), b: size('Arm length', 60) });
  for (const said of ['the arm length needs to be 55 mm', 'change the arm length from 50 to 55 mm', 'make the arm length longer by 5 mm']) assert.equal(quickEdit(said, two), null, 'two sizes fit');
});

test('words that add nothing to a size do not keep it from changing at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = { ...withParams({ t: size('Wall thickness', 2), l: size('Overall length', 160), w: size('Overall width', 60) }), features: [{ id: 'base', type: 'extrude', label: 'Base plate' }] };
  const values = (said) => quickEdits(said, p)?.map((l) => [l.param, l.value]) ?? null;
  for (const said of [
    'make the wall 3 mm for me', 'can you make the wall 3 mm for me', 'Can you make the wall 3 mm for me?', 'make the wall 3 mm for now', 'make the wall 3 mm then', 'make the wall 3 mm again',
    'Make the wall 3 mm thick for me, please.', 'make the wall 3 mm again now please', 'make the wall 1 mm thicker again',
    "let's say the wall is 3 mm", 'Let’s say the wall is 3 mm.', 'say the wall is 3 mm', 'Okay, say the wall is 3 mm for now.',
  ]) assert.deepEqual(values(said), [['t', 3]], said);
  assert.deepEqual(values('the length is 170 and the width is 50 for now'), [['l', 170], ['w', 50]]);
  assert.deepEqual(values('make it 170 by 50 then'), [['l', 170], ['w', 50]]);
  assert.deepEqual(values('make the width half the length for me'), [['w', 80]]);
  assert.equal(correctedSize("no, let's say 4 mm then", p, 'mm', 't')?.value, 4);
  for (const [said, factor] of [['make it 10 percent bigger for me', 1.1], ['can you make it twice as big for now please', 2], ['double it again', 2]]) assert.equal(wholeFactor(said, p), factor, said);

  for (const said of [
    'make the wall 3 mm on the left side', 'make the wall 3 mm at the bottom', 'make the wall 3 mm at the bottom for now', 'make the wall 3 mm then round it', 'make the wall 3 mm and then',
    'make the wall thinner again', 'make the length half as long again', 'would you say the wall is 3 mm', 'is the wall 3 mm then', 'then make the wall 3 mm at the bottom',
  ]) assert.equal(values(said), null, said);
  for (const said of ['make it half as big again', 'make it 10 percent bigger for me?', 'make it 10 percent bigger at the bottom']) assert.equal(wholeFactor(said, p), null, said);
});

test('a size is changed at once with "give it", "I want", "use" or "with" ahead of it', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ t: size('Wall thickness', 3), d: size('Hole diameter', 6), c: size('Corner radius', 2), l: size('Overall length', 160), a: size('Tilt angle', 40, 'deg'), r: size('Rib thickness', 3), n: size('Rib count', 4, ''), s: size('Slot depth', 6), h: size('Handle length', 22), m: size('Screw diameter', 3.5) });
  const edits = (said, part = p) => quickEdits(said, part)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  const cases = [
    ['give it 2 mm walls', ['t', 2, 'mm']],
    ['give it a 2 mm wall', ['t', 2, 'mm']],
    ['I want 2 mm walls', ['t', 2, 'mm']],
    ['use a 2 mm wall', ['t', 2, 'mm']],
    ['give it a wall thickness of 2 mm', ['t', 2, 'mm']],
    ['I’d like 2 mm walls', ['t', 2, 'mm']],
    ['with 2 mm walls', ['t', 2, 'mm']],
    ['Okay, can you give it two millimeter walls please', ['t', 2, 'mm']],
    ['no, use walls of about 2 mm', ['t', 2, 'mm']],
    ['give it walls 2 mm thick', ['t', 2, 'mm']],
    ['use a wall thickness of 2', ['t', 2, 'mm']],
    ['give it a 5 mm corner radius', ['c', 5, 'mm']],
    ['I want a hole diameter of 5 mm', ['d', 5, 'mm']],
    ['use a hole radius of 4 mm', ['d', 8, 'mm']],
    ['give it a length of 170 mm', ['l', 170, 'mm']],
    ['give it a total length of 170 mm', ['l', 170, 'mm']],
    ['use a tilt angle of 45 degrees', ['a', 45, 'deg']],
    ['give it a rib thickness of 2 mm', ['r', 2, 'mm']],
    ['I want 2 mm walls and 5 ribs', ['t', 2, 'mm'], ['n', 5, '']],
    ['use a rib count of 5', ['n', 5, '']],
    ['give it 2 mm walls and a 5 mm corner radius', ['t', 2, 'mm'], ['c', 5, 'mm']],
  ];
  for (const [said, ...wanted] of cases) assert.deepEqual(edits(said), wanted, said);

  const toClaude = [
    'add a 3 mm wall', 'give it a 5 mm hole', 'I want a 5 mm hole here', 'use 3 mm screws for the lid', 'use a 3 mm screw', 'give it a 20 mm handle', // may be new
    'give it 5 mm holes', 'give it a hole of 5 mm', 'give it a hole 5 mm in diameter', 'give it a 5 mm diameter hole', 'give it a slot 8 mm deep', 'give it a 3 mm rib', 'give it 2 mm ribs', 'give it another 2 mm wall',
    'give it 2 mm walls and a 5 mm hole', 'give it 2 mm walls and a hole of 5 mm',
    'give it 2 mm walls on the left', 'use a 2 mm wall at the base', 'give it 2 mm walls and round it', 'give it 2 mm thicker walls', 'give it 10 mm more length',
    'use 2 walls', 'I want two walls', 'should I use 2 mm walls', 'use 2 mm walls?', 'maybe give it 2 mm walls', "don't give it 2 mm walls", 'give it 20 mm walls',
  ];
  for (const said of toClaude) assert.equal(edits(said), null, said);
  const two = withParams({ a: size('Left wall thickness', 3), b: size('Right wall thickness', 3) });
  assert.equal(edits('give it 2 mm walls', two), null, 'two walls fit');
});

test('the openings of someone who is still deciding change a size at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ t: size('Wall thickness', 2), d: size('Hole diameter', 5), l: size('Overall length', 160), n: size('Rib count', 4, '') });
  const edits = (said, part = p, asked = []) => quickEdits(said, part, 'mm', asked)?.map((x) => [x.param, x.value]) ?? null;

  const asks = ['how about', 'what about', 'can we try', 'can we do', 'Okay, how about'];
  for (const opening of ["let's do", 'let’s do', "let's try", 'try', 'go for', "let's go for", "no, let's do", "let's just try", ...asks]) {
    for (const mark of asks.includes(opening) ? ['', '?'] : ['', '.']) {
      const said = (rest) => `${opening} ${rest}${mark}`;
      for (const wall of ['3 mm walls', 'a 3 mm wall', 'a wall thickness of 3 mm', '3 mm for the wall']) assert.deepEqual(edits(said(wall)), [['t', 3]], said(wall));
      for (const hole of ['a hole diameter of 8 mm', '8 mm for the hole']) assert.deepEqual(edits(said(hole)), [['d', 8]], said(hole));
      for (const length of ['an overall length of 170 mm', '170 for the length']) assert.deepEqual(edits(said(length)), [['l', 170]], said(length));
      for (const other of ['a 5 mm hole', 'the lid', 'a 3 mm wall at the bottom', '3 mm screws for the lid', '5 mm taller']) assert.equal(edits(said(other)), null, said(other));
    }
  }
  for (const [name, param, value] of [['the wall', 't', 3], ['the hole diameter', 'd', 8], ['the hole', 'd', 8], ['the overall length', 'l', 170]]) {
    for (const said of [`make sure ${name} is ${value} mm`, `Make sure that ${name} is ${value} mm.`, `what if ${name} was ${value} mm`, `What if ${name} were ${value} mm?`, `${name} can be ${value} mm`, `okay, ${name} can be ${value} mm`]) {
      assert.deepEqual(edits(said), [[param, value]], said);
    }
  }
  assert.deepEqual(edits('how about 3 mm walls and a hole diameter of 8 mm?'), [['t', 3], ['d', 8]]);
  assert.deepEqual(edits('what if the wall was 3 mm and the hole was 8 mm?'), [['t', 3], ['d', 8]]);
  assert.deepEqual(edits('how about 5 ribs?'), [['n', 5]]);

  for (const said of ['that wall is too thin, make it 3 mm', 'this wall is too thin, make it 3 mm', 'those walls are too thin, make them 3 mm', 'those walls are 3 mm', 'make sure that wall is 3 mm', 'that wall can be 3 mm']) assert.deepEqual(edits(said), [['t', 3]], said);
  const two = withParams({ a: size('Left wall thickness', 2), b: size('Right wall thickness', 2) });
  const inner = withParams({ a: size('Wall thickness', 2), b: size('Inner wall thickness', 2) });
  for (const said of ['that wall is too thin, make it 3 mm', 'those walls are 3 mm']) for (const part of [two, inner]) assert.equal(edits(said, part), null, said);

  for (const said of [
    'How about the lid?', 'what about the wall?', 'what if the wall is 3 mm', 'what if the wall was 3 mm, would it break?', 'how about 3 mm walls, is that enough?', "let's do a 3 mm wall?", 'try a 3 mm wall?', 'can the wall be 3 mm?', 'the wall can be 3 mm?',
    'do 3 mm walls fit', "don't try a 3 mm wall", "let's not do 3 mm walls", 'maybe try a 3 mm wall', 'how about 3 or 4 mm walls', 'make sure the wall is not 3 mm', 'make sure the wall is at least 3 mm', 'make sure a 3 mm screw fits',
    'make sure there is a 5 mm hole', 'the wall can be 3 mm at the base', 'the wall can be up to 3 mm', 'the wall can be 3 mm or 4 mm', "the wall can't be 3 mm", 'how about the 5 mm hole', 'the wall was 3 mm', 'what if the wall was 3 mm at the base',
  ]) assert.equal(edits(said), null, said);
});

test('"go with", "bump up to" and "wide" for a round thing change a size at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ t: size('Wall thickness', 2.5), d: size('Hole diameter', 5), k: size('Knob diameter', 25), s: size('Slot width', 5), sd: size('Slot diameter', 7), c: size('Corner radius', 2), n: size('Rib count', 4, '') });
  const cases = [
    ["let's go with a 3 mm wall", 't', 3],
    ['Okay, let’s go with 3 mm walls, please.', 't', 3],
    ['go with a 3 mm wall', 't', 3],
    ['go with a hole diameter of 6 mm', 'd', 6],
    ["let's go with a 3 mm corner radius", 'c', 3],
    ["let's go with 5 ribs", 'n', 5, ''],
    ['bump the wall up to 3 mm', 't', 3],
    ['bump the wall down to 2 mm', 't', 2],
    ['bump the knob down to 20 mm', 'k', 20],
    ['make the holes 6 mm wide', 'd', 6],
    ['can you make all the holes 6 mm wide', 'd', 6],
    ['the hole should be 6 wide', 'd', 6],
    ['the knob is 30 mm wide', 'k', 30],
    ['make the slot 6 mm wide', 's', 6], // its width, not its diameter
  ];
  for (const [said, param, value, unit = 'mm'] of cases) assert.deepEqual(quickEdits(said, p), [{ param, value, unit, source: 'said', label: p.params[param].label }], said);

  for (const said of [
    "don't go with a 3 mm wall", "let's not go with a 3 mm wall", 'maybe go with a 3 mm wall', 'should we go with a 3 mm wall', "let's go with a 3 mm wall?", "let's go with a 3 mm wall at the bottom", 'make the wall 3 mm at the bottom',
    "let's go with a 6 mm hole", 'make a hole 6 mm wide', 'make holes 6 mm wide', 'add a hole 6 mm wide', // may be new
    "don't bump the wall up to 3 mm", 'bump the wall down to 3 mm', 'bump the wall up to 3 mm at the bottom',
    'are the holes 6 mm wide', 'the holes are not 6 mm wide', 'make the holes 6 mm wide at the top', 'make the holes 6 mm long', 'make the wall 3 mm wide', 'make the holes 60 mm wide and the wall 3 mm at the bottom',
  ]) assert.equal(quickEdits(said, p), null, said);

  const both = { ...p.params, w: size('Hole width', 5) };
  assert.deepEqual(quickEdits('make the holes 6 mm wide', withParams(both))?.map((l) => l.param), ['w']);
  const two = withParams({ a: size('Left hole diameter', 5), b: size('Right hole diameter', 5) });
  assert.equal(quickEdits('make the holes 6 mm wide', two), null, 'two holes fit');
});

test('a size is changed at once when the wrong number is said along with the right one', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 160), d: size('Hole diameter', 6), t: size('Wall thickness', 3), s: size('Slot width', 0.5, 'in'), b: size('Bolt diameter', 9.525), a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, '') });
  const cases = [
    ['the length is 170, not 160', 'l', 170],
    ["it's 170, not 160 long", 'l', 170],
    ['the hole is 8 mm, not 6', 'd', 8],
    ["it's not 160 mm long, it's 170", 'l', 170],
    ['No, the length is 170 mm, not 160 mm.', 'l', 170],
    ["it's 17 cm long, not 16", 'l', 17, 'cm'],
    ["it's 17 cm long, not 16, please", 'l', 17, 'cm'],
    ['the hole is 8, not 6 mm', 'd', 8],
    ['the hole is 8 mm in diameter, not 6', 'd', 8],
    ["the hole isn't 6 mm, it's 8", 'd', 8],
    ['the length should be 170 and not 160', 'l', 170],
    ['the wall is not 3 but 4 mm thick', 't', 4],
    ['the slot is 0.6 inches wide, not 0.5', 's', 0.6, 'in'],
    ['the slot is 0.6 wide, not 0.5', 's', 0.6, 'in'],
    ['the bolt is 1/2 inch, not 3/8', 'b', 0.5, 'in'],
    ['the bolt is 10 mm, not 9.5', 'b', 10],
    ['the tilt angle is 35, not 30 degrees', 'a', 35, 'deg'],
    ['there are 5 ribs, not 4', 'n', 5, ''],
  ];
  for (const [said, param, value, unit = 'mm'] of cases) {
    assert.deepEqual(quickEdits(said, p), [{ param, value, unit, source: 'said', label: p.params[param].label }], said);
  }
  assert.equal(quickEdits('the length is 170, not 160', p, 'in')[0].unit, 'mm', 'the unit of the size on a page in inches');
  assert.equal(quickEdits("it's 170, not 160", p, 'mm', ['l'])[0].value, 170);

  const toClaude = [
    'the length is 170, not 150', 'the hole is 8 mm, not 6 inches', "it's not 150 mm long, it's 170", 'the slot is 0.6 mm wide, not 0.5', // not the present size
    'the wall is not 3 mm', "it's not 160 long", "it's 170, not 160", // no new size, or none named
    'the length is 170, not 160?', 'is the length 170, not 160', "the length is not 170, not 160", 'the length was 170, not 160',
    'the hole is 8 mm, not 6 mm from the edge', 'the length is 170, not 160 at the base', 'the length is 170, not 160, and round the end',
    "it's not 160 long, it's 170 wide", "it's not 160 long, the hole is 170", 'the hole is 8, the wall is not 3', 'the length is 10 mm longer, not 160',
    'the holes are 8, not 6', 'make it 8 holes, not 6', // may be how many
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  const two = withParams({ a: size('Arm length', 50), b: size('Arm length', 60) });
  assert.equal(quickEdits('the arm length is 55, not 50', two), null, 'two sizes fit');
});

test('a size is changed at once when the old one is said behind "instead of" or "rather than"', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 160), t: size('Wall thickness', 3), d: size('Hole diameter', 6), s: size('Slot width', 0.5, 'in'), n: size('Rib count', 4, '') });
  const cases = [
    ['make the wall 4 mm instead of 3', 't', 4],
    ['make the wall 4 instead of 3 mm', 't', 4],
    ['the length is 170 instead of 160', 'l', 170],
    ['I want the hole 8 mm rather than 6', 'd', 8],
    ['Can you make the wall 4 mm thick instead of 3 mm, please.', 't', 4],
    ['make it 17 cm long rather than 16', 'l', 17, 'cm'],
    ['reduce the length to 150 instead of 160', 'l', 150],
    ['go with 4 mm instead of 3 for the wall', 't', 4],
    ['make the slot 0.6 inches wide rather than 0.5', 's', 0.6, 'in'],
    ['there should be 5 ribs instead of 4', 'n', 5, ''],
  ];
  for (const [said, param, value, unit = 'mm'] of cases) {
    assert.deepEqual(quickEdits(said, p), [{ param, value, unit, source: 'said', label: p.params[param].label }], said);
  }

  const toClaude = [
    'make the wall 4 mm instead of 2', 'the length is 170 rather than 150', 'make the hole 8 mm instead of 6 inches', // not the present size
    'instead of the hole make a 5 mm slot', 'make a slot instead of the hole', 'make a 5 mm slot instead of the 6 mm hole', 'make a 5 mm slot rather than the hole',
    'make the wall 1 mm thicker instead of 3', 'make the wall 4 mm thicker rather than 3', // longer than what
    'make the wall 4 mm instead of 3 at the base', 'make the wall 4 mm instead of 3 and add a slot', "don't make the wall 4 mm instead of 3",
    'make the wall 4 mm instead of 3?', 'should the wall be 4 mm instead of 3', 'why is the wall 4 mm rather than 3', 'is the length 170 instead of 160',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  assert.equal(quickEdits('170 instead of 160', p, 'mm', ['l'])[0].value, 170);
  assert.equal(quickEdits('170 instead of 150', p, 'mm', ['l']), null);
});

test('a size is changed at once when only its value now is said', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const box = withParams({ l: size('Overall length', 80), w: size('Overall width', 50), t: size('Wall thickness', 3), n: size('Rib count', 6, '') });
  const lamp = withParams({ arm: size('Shoulder to elbow', 80), rod: size('Rod diameter', 9.525), tilt: size('Tilt angle', 30, 'deg'), base: size('Base height', 4.5, 'cm') });
  const edits = (said, part, unit = 'mm', shownIn = unit) => quickEdits(said, part, unit, [], '', shownIn)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  const sentences = (old, next) => [
    `make it ${next} instead of ${old}`, `change the ${old} to ${next}`, `change ${old} to ${next}`, `it should be ${next}, not ${old}`, `the ${old} should be ${next}`,
    `No, make it ${next} rather than ${old}, please.`, `can you change the ${old} to ${next}?`, `change it from ${old} to ${next}`, `how about ${next} instead of ${old}?`,
  ];
  for (const [part, name] of [[box, 'l'], [lamp, 'arm']]) {
    for (const [old, next] of [['80', '100'], ['80 mm', '100 mm'], ['80 mm', '100'], ['80', '100 mm'], ['eighty', 'a hundred']]) {
      for (const said of sentences(old, next)) assert.deepEqual(edits(said, part), [[name, 100, 'mm']], said);
    }
    for (const said of sentences('3.15', '4')) assert.deepEqual(edits(said, part, 'in'), [[name, 4, 'in']], said);
    for (const said of sentences('3.15 inches', '4 inches')) assert.deepEqual(edits(said, part), [[name, 4, 'in']], said);
    for (const said of sentences('8 cm', '10 cm')) assert.deepEqual(edits(said, part), [[name, 10, 'cm']], said);

    const twice = withParams({ ...part.params, other: size('Slot length', 8, 'cm') });
    for (const said of [...sentences('80', '100'), ...sentences('80 mm', '100 mm')]) assert.equal(edits(said, twice), null, `${said}, with two of 80`);
    for (const said of sentences('3.15', '4')) assert.equal(edits(said, twice, 'in'), null, `${said}, with two of 3.15`);
    for (const said of [...sentences('81', '100'), ...sentences('80', '0'), ...sentences('80 degrees', '100 degrees')]) assert.equal(edits(said, part), null, said);
    assert.equal(edits('change the 80 to 100', part, 'in'), null, 'nothing reads 80 on a page in inches');
  }
  assert.deepEqual(quickEdits('change the 80 to 100', box), [{ param: 'l', value: 100, unit: 'mm', source: 'said', label: 'Overall length' }]);

  assert.deepEqual(edits('change the 3/8 to 1/2', lamp, 'in'), [['rod', 0.5, 'in']]);
  assert.deepEqual(edits('make it 10 instead of 9.53', lamp), [['rod', 10, 'mm']], 'as it is rounded on the page');
  assert.deepEqual(edits('change the 45 to 50', lamp), [['base', 50, 'mm']]);
  assert.deepEqual(edits('change the 4.5 to 5', lamp, 'mm', null), [['base', 5, 'cm']], 'each size in its own unit');
  assert.equal(edits('change the 45 to 50', lamp, 'mm', null), null);

  assert.deepEqual(edits('change the 6 to 8', box), [['n', 8, '']]);
  assert.deepEqual(edits('make it 45 instead of 30', lamp), [['tilt', 45, 'deg']]);
  assert.deepEqual(edits('change the 30 degrees to 45', lamp), [['tilt', 45, 'deg']]);
  for (const said of ['change the 6 mm to 8', 'change the 6 to 8 mm', 'change the 6 to 6.5']) assert.equal(edits(said, box), null, said);
  for (const said of ['make it 45 mm instead of 30', 'change the 30 to 2 inches']) assert.equal(edits(said, lamp), null, said);

  assert.deepEqual(edits('change the length from 80 to 100', box), [['l', 100, 'mm']]);
  for (const said of ['change the width from 80 to 100', "don't change the 80 to 100", 'should it be 100, not 80', 'change the 80 to 100 at the base', 'change the 80 to 100 and add a hole',
    'make it 20 longer instead of 80', 'change the 80 to half', "it's 100, not 80", 'change the 80 mm hole to 100']) assert.equal(edits(said, box), null, said);
});

test('a size is changed at once with "instead", an equals sign, or the size before its name', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 160), w: size('Overall width', 45), t: size('Wall thickness', 2.5), d: size('Hole diameter', 6), k: size('Lid thickness', 2), s: size('Screw diameter', 3), a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, '') });
  const cases = [
    ['make the length 165 instead', 'l', 165],
    ['the length should be 165 instead', 'l', 165],
    ['No, make the length 16 cm instead, please.', 'l', 16, 'cm'],
    ['make it 165 long instead', 'l', 165],
    ['make the wall 3 mm thick instead', 't', 3],
    ['reduce the length to 150 instead', 'l', 150],
    ['length = 160 mm', 'l', 160],
    ['length=160', 'l', 160],
    ['Wall thickness=3mm', 't', 3],
    ['tilt angle = 45', 'a', 45, 'deg'],
    ["let's go with 165 for the length", 'l', 165],
    ['Okay, let’s go with 165 for the length.', 'l', 165],
    ['go with 3 mm for the wall', 't', 3],
    ['use 3 mm for the wall', 't', 3],
    ['no, use 3 mm for the wall instead', 't', 3],
    ['use 1/8 inch for the wall', 't', 0.125, 'in'],
    ['use 4 mm for the hole radius', 'd', 8],
    ['go with 5 for the rib count', 'n', 5, ''],
  ];
  for (const [said, param, value, unit = 'mm'] of cases) {
    assert.deepEqual(quickEdits(said, p), [{ param, value, unit, source: 'said', label: p.params[param].label }], said);
  }
  assert.equal(quickEdits('length = 6', p, 'in')[0].unit, 'in', 'the unit of the page');
  assert.equal(quickEdits('165 instead', p, 'mm', ['l'])[0].value, 165);
  for (const said of ['length=165, width=40', 'go with 165 for the length and 40 for the width', 'make the length 165 and the width 40 instead']) {
    assert.deepEqual(quickEdits(said, p)?.map((l) => [l.param, l.value]), [['l', 165], ['w', 40]], said);
  }

  const toClaude = [
    'Use a 3 mm screw for the lid', 'use 3 mm screws for the lid', 'instead of the hole make a slot', 'instead of the hole make a 5 mm slot',
    'make a 5 mm hole instead', 'make 5 mm holes instead', "let's make a 5 mm hole instead", 'make it 165 instead', // another hole, or no known size
    'make the length 10 mm longer instead', 'reduce the length by 80 instead', 'double the length instead', 'make the length 10 mm longer and the wall 3 mm instead', // longer than what?
    'use two for the lid', 'use 3 for the wall', 'use 3 mm for a wall', 'use 3 mm for the wall on the left', 'use 3 mm for the wall and add a slot',
    'maybe go with 165 for the length', 'go with maybe 165 for the length', "don't use 3 mm for the wall", 'we could go with 165 for the length',
    'use 30 mm for the wall', 'use 3 degrees for the wall', 'go with 165 or 170 for the length', // does not fit
    'length != 160', 'length = -5', 'length = width', 'length = 160 + 5',
    'can you use 3 mm for the wall?', 'length = 160?', 'make the length 165 instead?',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
});

test('a size is changed at once by a factor', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Width', 50, 'mm', 'said'), t: size('Wall thickness', 3), d: size('Hole diameter', 6), n: size('Holes', 3, ''), s: size('Slot width', 0.5, 'in'), a: size('Tilt angle', 30, 'deg') });
  const cases = [
    ['make it twice as long', 'l', 320],
    ['Okay, make the whole thing twice as long please.', 'l', 320],
    ['it should be half as long', 'l', 80],
    ['make the wall half as thick', 't', 1.5],
    ['make the walls twice as thick', 't', 6],
    ['the wall should be one and a half times as thick', 't', 4.5],
    ['double the wall thickness', 't', 6],
    ['double the thickness of the wall', 't', 6],
    ['halve the length', 'l', 80],
    ['triple the width', 'w', 150],
    ['three times as wide', 'w', 150],
    ['make it 1.5 times as wide', 'w', 75],
    ['make the slot a quarter as wide', 's', 0.125],
    ['make the hole twice as big', 'd', 12],
    ['make the holes twice as large', 'd', 12],
    ['double the tilt angle', 'a', 60],
  ];
  for (const [said, param, value] of cases) {
    const { unit, source, label } = p.params[param];
    assert.deepEqual(quickEdit(said, p), { param, value, unit, source, label }, said);
    assert.equal(quickEdit(`${said}?`, p), null, `${said}?`);
  }
  assert.equal(quickEdit('twice as wide', p, 'mm', ['s']), null, 'it may be what Claude asked about');

  const toClaude = [
    'is it twice as long', 'should the wall be half as thick', 'can you make it twice as long', "don't make it twice as long", 'the wall is twice as thick',
    'make the wall as thick', 'make the width half', 'make the width twice', 'make the wall 2 as thick', 'make the wall 2 mm as thick',
    'make it twice as thick', 'make it twice as big', 'make the arm twice as long', 'make the wall twice as long', 'make the wall twice as thin', 'make it zero times as long', // no size fits
    'double it', 'double the hole', 'double the holes', 'make the second hole twice as big',
    'make it twice as long as the width', 'make it twice as long at the end', 'make it twice as long and half as wide', 'double the length and the width', 'double the wall thickness to 6 mm', 'make it three times longer',
  ];
  for (const said of toClaude) assert.equal(quickEdit(said, p), null, said);

  const two = withParams({ a: size('Length', 50), b: size('Overall length', 60), c: size('Arm height', 5), d: size('Arm height', 6) });
  for (const said of ['make it twice as long', 'make the arm twice as high', 'double the arm height']) assert.equal(quickEdit(said, two), null, `${said}: two sizes fit`);
});

test('bigger and smaller change the only size of the thing they name', () => {
  const size = (label, value, unit = 'mm', source = 'said') => ({ label, value, unit, source });
  const p = withParams({ d: size('Hole diameter', 6), n: size('Holes', 3, ''), g: size('Hole spacing', 20), t: size('Wall thickness', 0.25, 'in', 'guess'), p: size('Pocket depth', 5), c: size('Corner radius', 4) });
  const cases = [
    ['make the hole 1 mm bigger', 'd', 7],
    ['make the holes 1 mm larger', 'd', 7],
    ['the hole should be half a millimeter smaller', 'd', 5.5],
    ['make the wall 2.54 mm bigger', 't', 0.35],
  ];
  for (const [said, param, value] of cases) {
    const { unit, source, label } = p.params[param];
    assert.deepEqual(quickEdit(said, p), { param, value, unit, source, label }, said);
  }
  const toClaude = [
    'make the hole 1 mm bigger?', 'is the hole 1 mm bigger', 'the hole is 1 mm bigger', 'make the hole 6 mm smaller', 'make the hole 5 degrees bigger', 'make it 1 mm bigger', 'make the diameter 1 mm bigger', 'make the arm 1 mm bigger',
    'make the pocket 1 mm bigger', 'make the corner 1 mm bigger', // not what bigger says
  ];
  for (const said of toClaude) assert.equal(quickEdit(said, p), null, said);
  for (const other of ['Hole diameter', 'Hole depth', 'Hole radius', 'Large hole diameter', 'Hole top diameter']) {
    const two = withParams({ a: size('Hole diameter', 6), b: size(other, 7) });
    for (const said of ['make the hole 1 mm bigger', 'make the hole twice as big']) assert.equal(quickEdit(said, two), null, `${said}: ${other}`);
  }
});

test('"too small" and "too thin by 1 mm" change a size at once, as "too big" does', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ d: size('Hole diameter', 5), t: size('Wall thickness', 2), w: size('Overall width', 40), h: size('Overall height', 60), l: size('Overall length', 160), s: size('Slot depth', 8), c: size('Corner radius', 4) });
  const cases = [
    ['the hole is 1 mm too small', 'd', 6],
    ['the hole is 1 mm too big', 'd', 4],
    ['the holes are 1 mm too small', 'd', 6],
    ['the wall is 1 mm too small', 't', 3],
    ['it is too wide by 5 mm', 'w', 35],
  ];
  const [little, much] = [{ short: 'l', narrow: 'w', low: 'h', thin: 't', shallow: 's', small: 'd' }, { long: 'l', wide: 'w', high: 'h', tall: 'h', thick: 't', deep: 's', big: 'd', large: 'd' }];
  const names = { l: 'length', w: 'width', h: 'height', t: 'wall', s: 'slot', d: 'hole' };
  for (const [words, change] of [[little, 1], [much, -1]]) {
    for (const [word, param] of Object.entries(words)) cases.push([`the ${names[param]} is too ${word} by 1 mm`, param, p.params[param].value + change]);
  }
  for (const [said, param, value] of cases) assert.deepEqual(quickEdits(said, p)?.map((l) => [l.param, l.value]), [[param, value]], said);
  assert.deepEqual(quickEdits('the hole is too small by 1 mm and the wall is too thin by 1 mm', p)?.map((l) => [l.param, l.value]), [['d', 6], ['t', 3]]);

  const toClaude = ['the hole is 1 mm too small?', 'is the hole 1 mm too small', 'the hole is not 1 mm too small', 'the hole is too big by 5 mm', 'the hole is too small by 1 degree', 'the hole is too small by 1 mm at the top',
    'the corner is 1 mm too small', 'the slot is 1 mm too small', 'the arm is 1 mm too small', 'the hole is too small by 10 percent'];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  const two = withParams({ a: size('Hole diameter', 5), b: size('Large hole diameter', 7) });
  for (const said of ['the hole is 1 mm too small', 'the hole is too small by 1 mm']) assert.equal(quickEdits(said, two), null, `${said}: two holes fit`);
});

test('a size is set at once from another size', () => {
  const size = (label, value, unit = 'mm', source = 'said') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Width', 50, 'mm', 'guess'), h: size('Height', 30), t: size('Wall thickness', 2), s: size('Slot width', 0.5, 'in'), a: size('Tilt angle', 30, 'deg'), b: size('Bevel angle', 40, 'deg'), n: size('Hole count', 3, ''), r: size('Rib count', 5, '') });
  const cases = [
    ['Make the width the same as the height.', 'w', 30],
    ['make the width equal to the height', 'w', 30],
    ['the width is the same as the length', 'w', 160],
    ['the width equals the height', 'w', 30],
    ['set the width to the same as the height', 'w', 30],
    ['okay, can you make the width the same as the height please', 'w', 30],
    ['the width needs to be the same as the overall length', 'w', 160],
    ['make the width half the length', 'w', 80],
    ['the width should be half of the length', 'w', 80],
    ['make the width a quarter of the length', 'w', 40],
    ['make the width 80% of the length', 'w', 128],
    ['make the length twice the width', 'l', 100],
    ['make the length double the width', 'l', 100],
    ['set the length to one and a half times the width', 'l', 75],
    ['make the width twice the slot width', 'w', 25.4],
    ['make the slot width half the width', 's', 0.984252],
    ['make the tilt angle the same as the bevel angle', 'a', 40],
    ['make the hole count the same as the rib count', 'n', 5],
  ];
  for (const [said, param, value] of cases) {
    const { label, unit } = p.params[param];
    for (const shown of ['mm', 'in']) assert.deepEqual(quickEdits(said, p, shown), [{ param, value, unit, source: 'said', label }], said);
  }

  const toClaude = [
    'is the width the same as the height', 'Is the width half the length?', 'the width is the same as the height?', 'should the width be the same as the height', 'why is the width the same as the height', // questions
    'the width is not the same as the height', "the width isn't the same as the height", "don't make the width the same as the height", 'the width is not half the length', 'the width was the same as the height',
    'make the tilt angle the same as the height', 'make the width equal to the tilt angle', 'make the tilt angle half the length', 'make the width the same as the hole count', // another kind
    'make the width the same as the depth', 'make the arm the same as the height', 'make the width the same as the wall', 'make it the same as the height', 'make the width the same as it is now', // no known size
    'make the width and length the same as the height', 'make the width the same as the length and height', 'make the width the same as the height and the wall 3 mm', 'make the width half the length and the height',
    'make the width the same as the width', 'make the width 10 the length', 'make the width 10 mm the length', 'make the width half inch of the length', 'the width is about the same as the height', 'if the width is the same as the height',
    'make the width the same as the height plus 5 mm', 'make the rib count half the hole count', 'width = height',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);

  const two = withParams({ w: size('Width', 50), a: size('Total height', 30), b: size('Overall height', 40) });
  for (const said of ['make the width the same as the height', 'make the height half the width']) assert.equal(quickEdits(said, two), null, 'two sizes fit');
  const arm = withParams({ l: size('Overall length', 160), w: size('Arm width', 20), a: size('Arm length', 60) });
  assert.equal(quickEdits('make the arm width half the length', arm), null, 'the length of the arm or of the part');
  assert.equal(quickEdits('make the arm width half the arm length', arm)[0].value, 30);

  const guessed = withParams({ l: size('Length', 160, 'mm', 'guess'), w: size('Width', 100, 'mm', 'guess'), h: size('Height', 30, 'mm', 'guess') });
  assert.deepEqual(applySizes(guessed, quickEdits('make the width the same as the height', guessed), 160), []);
  assert.deepEqual(Object.values(guessed.params).map((x) => [x.value, x.source]), [[160, 'guess'], [30, 'guess'], [30, 'guess']], 'the other guesses stay as they are');
});

test('a size is set at once from another one of the same kind', () => {
  const size = (label, value, unit = 'mm', source = 'said') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Wall thickness', 2), t: size('Lid thickness', 3), b: size('Lid width', 40), d: size('Hole diameter', 6), s: size('Slot width', 0.5, 'in'), sd: size('Slot depth', 4), h: size('Post height', 25), g: size('Base height', 8), a: size('Tilt angle', 30, 'deg') });
  const cases = [
    ['make the lid as thick as the wall', 't', 2],
    ['make the lid the same thickness as the wall', 't', 2],
    ['the wall should be as thick as the lid', 'w', 3],
    ['Okay, can you make the lid just as thick as the walls please.', 't', 2],
    ['the lid needs to be the same thickness as the wall', 't', 2],
    ['set the lid to the same thickness as the wall', 't', 2],
    ['make the lid thickness as thick as the wall thickness', 't', 2],
    ['make the lid as wide as the length', 'b', 160],
    ['make the lid as wide as the slot', 'b', 12.7],
    ['make the hole as wide as the slot', 'd', 12.7],
    ['make the post as tall as the base', 'h', 8],
    ['make the base as high as the post', 'g', 25],
    ['make the slot as deep as the wall thickness', 'sd', 2],
    ['make the length as long as the lid width', 'l', 40],
  ];
  for (const [said, param, value] of cases) {
    const { label, unit } = p.params[param];
    for (const shown of ['mm', 'in']) assert.deepEqual(quickEdits(said, p, shown), [{ param, value, unit, source: 'said', label }], said);
  }

  const toClaude = [
    'make the lid as thick as the wall?', 'is the lid as thick as the wall', 'should the lid be the same thickness as the wall', 'why is the lid as thick as the wall', // questions
    'make the lid 2 mm as thick as the wall', 'make the lid as thick as the wall plus 1 mm', 'make the lid as thick as 2 walls', // a number
    'make the lid almost as thick as the wall', 'make the lid nearly the same thickness as the wall', 'make the lid about as thick as the wall', 'make the lid at least as thick as the wall', 'the lid is not as thick as the wall', "don't make the lid as thick as the wall",
    'make the post as thick as the wall', 'make the lid as thick as the post', 'make the wall as wide as the length', 'make the lid as thick as possible', 'make it as thick as the wall', 'make the lid as thick as it is now', // no known size
    'make the lid width as thick as the wall', 'make the lid as wide as the tilt angle', 'make the lid as thick as the wall is wide', // another kind
    'make the lid as big as the wall', 'make the lid the same size as the wall', 'make the lid the same colour as the wall',
    'make the lid as thick as the lid', 'make the lid as thick as the wall and the post', 'make the lid and the post as thick as the wall', 'make the lid as thick as the wall at the base',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);

  const two = withParams({ a: size('Lid width', 40), b: size('Lid width', 50), c: size('Wall thickness', 2), e: size('Wall thickness', 4), t: size('Lid thickness', 3), l: size('Overall length', 160) });
  for (const said of ['make the lid as wide as the length', 'make the lid as thick as the wall', 'make the wall as thick as the lid']) assert.equal(quickEdits(said, two), null, `${said}: two sizes fit`);
  const long = withParams({ l: size('Overall length', 160), w: size('Lid width', 40), a: size('Lid length', 60) });
  assert.equal(quickEdits('make the lid as wide as the length', long), null, 'the length of the lid or of the part');
});

test('one overall size is set at once from another on "make it as wide as it is long"', () => {
  const size = (label, value, unit = 'mm', source = 'said') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 150), w: size('Overall width', 80), h: size('Height', 40), b: size('Lid width', 30), c: size('Lid length', 60) });
  const cases = [
    ['make it as wide as it is long', 'w', 150],
    ['Okay, can you make it as wide as it is long please.', 'w', 150],
    ["make it just as wide as it's long", 'w', 150],
    ['make it as tall as it is wide', 'h', 80],
    ['the part should be as high as it is long', 'h', 150],
    ['make the whole thing as long as it is tall', 'l', 40],
    ['make it twice as wide as it is long', 'w', 300],
    ['make it 20 mm wider than it is long', 'w', 170],
  ];
  for (const [said, param, value] of cases) {
    const { label } = p.params[param];
    for (const shown of ['mm', 'in']) assert.deepEqual(quickEdits(said, p, shown), [{ param, value, unit: 'mm', source: 'said', label }], said);
  }
  const toClaude = ['make it as wide as it is long?', 'is it as wide as it is long', 'it is not as wide as it is long', "don't make it as wide as it is long", 'make it almost as wide as it is long',
    'make it as wide as it is wide', 'make it as wide as it is now', 'make it as wide as it is deep', 'make it as big as it is long', 'make it as wide as it is heavy', 'make it as wide as it is long and tall',
    'make it as wide as the lid is long', 'make the lid as wide as it is long', 'make it as wide as it is long plus 5 mm'];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  assert.equal(quickEdits('make it as wide as it is long', p, 'mm', ['h']), null, 'Claude asked about another size');

  const round = withParams({ d: size('Diameter', 50), h: size('Height', 20, 'mm', 'guess') });
  assert.equal(quickEdits('make it as tall as it is wide', round)[0].value, 50);
  const two = withParams({ l: size('Length', 150), a: size('Width', 80), b: size('Overall width', 90) });
  for (const said of ['make it as wide as it is long', 'make it as long as it is wide']) assert.equal(quickEdits(said, two), null, `${said}: two widths fit`);
});

test('two sizes are swapped at once', () => {
  const size = (label, value, unit = 'mm', source = 'said') => ({ label, value, unit, source });
  const part = () => withParams({ l: size('Overall length', 150), w: size('Overall width', 80, 'mm', 'guess'), h: size('Height', 4, 'cm', 'ruler'), t: size('Wall thickness', 2, 'mm', 'guess'), a: size('Tilt angle', 30, 'deg'), n: size('Hole count', 3, ''), r: size('Rib count', 5, '') });
  const p = part();
  const cases = [
    ['Swap the length and the width.', 'l', 'w'],
    ['swap length and width', 'l', 'w'],
    ['okay, can you swap the length with the width please', 'l', 'w'],
    ['no, swap the width and the length around', 'w', 'l'],
    ['switch the width and the height', 'w', 'h'],
    ['swap the hole count and the rib count', 'n', 'r'],
  ];
  for (const [said, one, other] of cases) {
    const line = (to, from) => ({ ...p.params[from], param: to, label: p.params[to].label });
    for (const shown of ['mm', 'in']) assert.deepEqual(quickEdits(said, p, shown), [line(one, other), line(other, one)], said);
  }
  const toClaude = ['swap the length and the width?', "don't swap the length and the width", 'swap the length', 'swap the length and the length', 'swap the length and the depth', 'swap the length and the tilt angle', 'swap the hole count and the length',
    'swap the length and the width and the height', 'swap the length and the width and make the wall 3 mm', 'swap the front and the back', 'switch to inches', 'switch the length to the width'];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);

  // A guess takes the place of a size they gave, the other guesses keep their scale, and swapping again puts all back.
  for (const said of ['swap the length and the width', 'switch the width and the height']) {
    const q = part();
    assert.deepEqual(applySizes(q, quickEdits(said, q), 150), []);
    assert.notDeepEqual(q, part());
    assert.equal(q.params.t.value, 2);
    applySizes(q, quickEdits(said, q), 150);
    assert.deepEqual(q, part());
  }
  const q = part();
  applySizes(q, quickEdits('swap the length and the width', q), 150);
  assert.deepEqual([q.params.l, q.params.w], [size('Overall length', 80, 'mm', 'guess'), size('Overall width', 150)]);

  const two = withParams({ l: size('Length', 150), a: size('Total width', 80), b: size('Overall width', 90) });
  assert.equal(quickEdits('swap the length and the width', two), null, 'two widths fit');
  const arm = withParams({ l: size('Overall length', 150), w: size('Overall width', 80), a: size('Arm length', 60), b: size('Arm width', 20) });
  for (const said of ['swap the arm length and the width', 'swap the width and the length of the arm']) assert.equal(quickEdits(said, arm), null, `${said}: the width of the arm or of the part`);
  assert.deepEqual(quickEdits('swap the arm length and the arm width', arm).map((l) => [l.param, l.value]), [['a', 20], ['b', 60]]);
});

test('a size is changed at once by a factor or a percentage', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Width', 50, 'mm', 'said'), t: size('Wall thickness', 2), s: size('Slot width', 0.5, 'in', 'measured'), a: size('Tilt angle', 30, 'deg'), h: size('Base height', 8), d: size('Hole diameter', 6), n: size('Hole count', 3, '') });
  const cases = [
    ['Make the wall twice as thick.', 't', 4],
    ['okay, make the walls twice as thick please', 't', 4],
    ['the wall should be half as thick', 't', 1],
    ['make the length three times as long', 'l', 480],
    ['make the length one and a half times as long', 'l', 240],
    ['make the length 1.5 times as long', 'l', 240],
    ['make the base a quarter as high', 'h', 2],
    ['make the hole twice as wide', 'd', 12],
    ['make the tilt angle twice as big', 'a', 60],
    ['double the wall thickness', 't', 4],
    ['double the thickness of the wall', 't', 4],
    ['halve the wall thickness', 't', 1],
    ['Halve the width', 'w', 25],
    ['triple the slot width', 's', 1.5],
    ['double the hole count', 'n', 6],
    ['make the length 10 percent longer', 'l', 176],
    ['make the length 10% longer', 'l', 176],
    ['make the length ten per cent shorter', 'l', 144],
    ['make the slot 20 percent wider', 's', 0.6],
    ['reduce the width by 10 percent', 'w', 45],
    ['increase the tilt angle by 50%', 'a', 45],
    ['add 10 percent to the length', 'l', 176],
    ['take 10% off the width', 'w', 45],
  ];
  for (const [said, param, value] of cases) {
    const { label, unit, source } = p.params[param];
    for (const shown of ['mm', 'in']) assert.deepEqual(quickEdit(said, p, shown), { param, value, unit, source, label }, said);
  }

  const toClaude = [
    'Is the wall twice as thick?', 'is the wall twice as thick', 'should the wall be twice as thick', 'make the wall twice as thick?', 'can you double the width', 'the wall is twice as thick', // a question or a remark
    'make it twice as big', 'make the part twice as big', 'make the whole thing twice as big', 'double it', 'double', 'make it 10 percent bigger', // the whole part
    'make the arm twice as long', 'double the slot depth', 'double the wall', 'double the holes', // no known size
    'make the wall twice as long', 'make the wall 10 percent longer', // does not fit
    'make the wall twice as thick as the base', 'make the wall twice as thick at the base', 'double the length and width', 'double the width to 80 mm', 'make the length twice the width', "don't double the width", 'make the wall not twice as thick',
    'make the length three times longer', 'make the wall 2 as thick', 'make the wall 2 mm as thick', 'make the wall # as thick', // not clear
    'make the wall 2 percent', 'the width is 50%', 'reduce the width to 50 percent', 'the length is 10 percent too short', 'lower the base by 10 percent',
    'reduce the width by 100 percent', 'halve the hole count', 'increase the hole count by 10 percent', // nothing left, or part of a hole
  ];
  for (const said of toClaude) assert.equal(quickEdit(said, p), null, said);
  for (const said of ['2 percent', '2%', 'make it 2 percent', 'make it twice as big']) assert.equal(quickEdit(said, p, 'mm', ['t']), null, `${said} as an answer`);

  const two = withParams({ a: size('Arm length', 50), b: size('Arm length', 60) });
  for (const said of ['make the arm twice as long', 'double the arm length', 'make the arm 10 percent longer']) assert.equal(quickEdit(said, two), null, 'two sizes fit');
  assert.equal(quickEdit('double wall thickness', withParams({ t: size('Wall thickness', 2), d: size('Double wall gap', 4) })), null, 'the name of a size, not a verb');
  assert.equal(quickEdit('undo twice', p), null);
  assert.equal(stepsToUndo('undo twice'), 2);
});

test('a size is changed at once by a fraction of itself', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Width', 50, 'mm', 'said'), t: size('Wall thickness', 3), s: size('Slot width', 0.5, 'in', 'measured'), a: size('Tilt angle', 30, 'deg'), d: size('Hole diameter', 6), n: size('Holes', 3, '') });
  const cases = [
    ['cut the length in half', 'l', 80],
    ['Okay, can you cut the length in half please', 'l', 80],
    ['cut the length by half', 'l', 80],
    ['reduce the length by half', 'l', 80],
    ['cut the overall length of the part in half', 'l', 80],
    ['cut the tilt angle in half', 'a', 15],
    ['cut the slot width in half', 's', 0.25],
    ['reduce the length by a third', 'l', 106.666667],
    ['reduce the length by two thirds', 'l', 53.333333],
    ['make it a third longer', 'l', 213.333333],
    ['a third longer', 'l', 213.333333],
    ['make the wall thickness double', 't', 6],
    ['make the width triple', 'w', 150],
  ];
  const inMillimetres = [
    ['make the length a quarter longer', 'l', 200],
    ['increase the wall by a quarter', 't', 3.75],
    ['make the wall a quarter thinner', 't', 2.25],
    ['make the hole a quarter bigger', 'd', 7.5],
    ['take a quarter off the width', 'w', 37.5],
    ['add a quarter to the length', 'l', 200],
  ];
  const line = (param, value) => ({ param, value, unit: p.params[param].unit, source: p.params[param].source, label: p.params[param].label });
  for (const [said, param, value] of cases) for (const shown of ['mm', 'in']) assert.deepEqual(quickEdits(said, p, shown), [line(param, value)], said);
  for (const [said, param, value] of inMillimetres) {
    assert.deepEqual(quickEdits(said, p), [line(param, value)], said);
    assert.equal(quickEdits(said, p, 'in'), null, `${said}: it may be a quarter of an inch`);
  }
  for (const [said] of [...cases, ...inMillimetres]) assert.equal(quickEdits(`${said}?`, p), null, `${said}?`);
  assert.deepEqual(quickEdits('cut the length in half and make the wall a third thicker', p)?.map((l) => [l.param, l.value]), [['l', 80], ['t', 4]]);

  assert.equal(quickEdit('make the wall half a millimetre thicker', p).value, 3.5, 'an amount');
  assert.equal(quickEdit('make the slot a quarter inch wider', p).value, 0.75, 'an amount');
  assert.equal(quickEdit('make it a quarter inch longer', p).value, 166.35, 'an amount');

  const toClaude = [
    'cut it in half', 'slice it in half', 'cut the box in half', 'cut the wall in half', 'cut the holes in half', 'increase the holes by a third', // no known size
    'make it 1.5 times longer', 'make the length one and a half times longer', 'make the length an eighth longer', 'reduce the wall by a sixteenth', // not clear
    'reduce the length to a third', 'the length is a third too short', 'the length is a third longer', "don't cut the length in half", 'should the length be a third longer',
    'cut the length in half at the end', 'cut the length and width in half', 'increase the wall by half a', 'make the wall a third longer', 'make it a third bigger', 'make it double', 'make the wall double', 'make it half longer', 'make the wall thickness half thicker',
    'half', 'a third', 'make the width half', 'cut the length in half instead',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
});

test('a size gets a little bigger or smaller at once without a number', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Overall width', 45, 'mm', 'said'), t: size('Wall thickness', 2), d: size('Hole diameter', 6, 'mm', 'measured'), h: size('Lid height', 3, 'cm'), s: size('Slot width', 0.5, 'in', 'said'), k: size('Shelf depth', 12, 'in'), a: size('Tilt angle', 30, 'deg'), g: size('Gap width', 0.3), n: size('Rib count', 4, '') });
  const cases = [
    ['make the wall a little thicker', 't', 2.2],
    ['Make the wall thicker.', 't', 2.4],
    ['make the walls thinner', 't', 1.6],
    ['okay, can you make the wall just a little bit thicker please', 't', 2.2],
    ['the wall should be slightly thinner', 't', 1.8],
    ['the wall needs to be thicker', 't', 2.4],
    ['make the hole smaller', 'd', 4.8],
    ['make the hole slightly smaller', 'd', 5.4],
    ['make all the holes a bit bigger', 'd', 6.6],
    ['make the hole radius a bit bigger', 'd', 6.6],
    ['make the lid a bit taller', 'h', 3.3],
    ['make the lid height a bit lower', 'h', 2.7],
    ['make it a bit longer', 'l', 176],
    ['make the whole thing slightly wider', 'w', 50],
    ['make the slot a bit wider', 's', 0.55],
    ['make the shelf deeper', 'k', 14.4],
    ['make the tilt angle a little smaller', 'a', 27],
    ['make the gap a bit wider', 'g', 0.4],
    ['make the gap a bit narrower', 'g', 0.2],
  ];
  for (const [said, param, value] of cases) {
    const { unit, source, label } = p.params[param];
    assert.deepEqual(quickEdits(said, p), [{ param, value, unit, source, label }], said);
    assert.equal(quickEdits(`${said}?`, p), null, `${said}?`);
  }
  const toClaude = [
    'make the wall not much thicker', 'make the tilt angle much smaller', 'make the rib count a lot bigger', 'make it much thicker', 'make the wall a bit too thick', 'make the wall no thicker',
    'the wall is thicker', 'is the wall thicker', 'should the wall be thicker', "don't make the wall thicker", 'thicker', 'a bit longer',
    'make the wall thicker at the base', 'make the wall thicker than the lid', 'make the wall thicker and the hole nicer', 'make the wall a bit thicker instead',
    'make it bigger', 'make it a bit smaller', 'make it thicker', 'make the wall longer', 'make the arm longer', // which size?
    'make the lid a bit higher', 'make the lid lower', // may move it
    'make the ribs bigger', 'make the rib count a bit bigger', // a count
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  assert.equal(quickEdits('make it wider', p, 'mm', ['s']), null, 'it may be what Claude asked about');
  assert.equal(quickEdits('make the gap smaller', withParams({ g: size('Gap width', 0.1) })), null, 'nothing left');

  for (const [one, other] of [['Hole diameter', 'Large hole diameter'], ['Left hole diameter', 'Right hole diameter']]) {
    const two = withParams({ a: size(one, 6), b: size(other, 9) });
    for (const said of ['make the hole bigger', 'make the hole a bit wider', 'make the holes smaller']) assert.equal(quickEdits(said, two), null, `${said}: ${other}`);
    assert.equal(quickEdits(`make the ${one.toLowerCase()} bigger`, two)[0].value, 7.2);
  }
});

test('two or three changes without a number in one sentence are done at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const box = { l: size('Overall length', 160), w: size('Overall width', 50), h: size('Overall height', 40), t: size('Wall thickness', 2), d: size('Hole diameter', 5) };
  const p = withParams(box);
  const edit = (said, part = p, ...more) => quickEdits(said, part, 'mm', ...more)?.map((l) => [l.param, l.value]) ?? null;
  const cases = [
    ['make it wider and taller', [['w', 60], ['h', 48]]],
    ['make it a bit wider and taller', [['w', 55], ['h', 44]]],
    ['Can you make it a bit longer and wider, please.', [['l', 176], ['w', 55]]],
    ['make it wider and a bit taller', [['w', 60], ['h', 44]]],
    ['Okay, so, make it longer, wider and taller', [['l', 192], ['w', 60], ['h', 48]]],
    ['No, make it wider and taller', [['w', 60], ['h', 48]]],
    ['no no, make it wider and taller', [['w', 60], ['h', 48]]],
    ['okay, no, make it wider and taller', [['w', 60], ['h', 48]]],
    ['no, make the wall thicker and the holes bigger', [['t', 2.4], ['d', 6]]],
    ['make it a bit wider and much taller', [['w', 55], ['h', 60]]],
    ['make it longer, wider and taller', [['l', 192], ['w', 60], ['h', 48]]],
    ['make it wider and make it taller', [['w', 60], ['h', 48]]],
    ['make it wider and then make it a bit taller', [['w', 60], ['h', 44]]],
    ['make it less wide and also taller', [['w', 40], ['h', 48]]],
    ['it should be wider and taller', [['w', 60], ['h', 48]]],
    ["it's too wide and too tall", [['w', 40], ['h', 32]]],
    ['make the wall thicker and the holes bigger', [['t', 2.4], ['d', 6]]],
    ['make the wall a bit thicker and the holes bigger', [['t', 2.2], ['d', 6]]],
    ['make the wall thicker and the hole smaller', [['t', 2.4], ['d', 4]]],
    ['the wall needs to be thicker and the holes bigger', [['t', 2.4], ['d', 6]]],
    ['the wall is too thin and the holes are too small', [['t', 2.4], ['d', 6]]],
    ['make it wider and the wall thicker', [['w', 60], ['t', 2.4]]],
    ['thicker walls and bigger holes', [['t', 2.4], ['d', 6]]],
  ];
  for (const [said, wanted] of cases) {
    assert.deepEqual(edit(said), wanted, said);
    assert.equal(edit(`${said}?`), null, `${said}?`);
  }
  const toClaude = [
    'make it longer but not wider', 'make it longer and not wider', 'make it wider, no, taller', 'make it wider, not taller', 'make it wider and no taller', 'make it wider and taller but not longer', "don't make it wider and taller", 'make it wider or taller',
    'make it wider and shorter', // the length or the height
    'make it wider and thicker', 'make it wider and nicer', 'make it wider and the arm longer', 'make it wider and bigger',
    'make it wider and narrower', 'make it wider and wider', 'make it wider and taller at the base', 'make it wider and add a hole', 'make it 5 mm wider and taller',
    'make the wall and the holes bigger', 'make the wall thicker and make it taller', 'make the wall thicker and it should be taller', 'make it wider, taller, longer and the wall thicker',
  ];
  for (const said of toClaude) assert.equal(edit(said), null, said);

  const { l, ...flat } = box;
  assert.deepEqual(edit('make it wider and shorter', withParams(flat)), [['w', 60], ['h', 32]], 'only the height can get shorter');
  const lid = withParams({ ...box, a: size('Lid width', 30), b: size('Lid height', 10) });
  assert.deepEqual(edit('make the lid wider and taller', lid), [['a', 36], ['b', 12]]);
  for (const said of ['make the lid wider and make it taller', 'make the lid wider and the height bigger']) assert.equal(edit(said, lid), null, `${said}: of the lid?`);
  assert.equal(edit('make the holes bigger', withParams({ ...box, e: size('Large hole diameter', 9) })), null);
  assert.equal(edit('make the wall thicker and the holes bigger', withParams({ ...box, e: size('Large hole diameter', 9) })), null, 'which holes?');
  assert.equal(edit('make it wider and taller', p, ['t']), null, 'it may be what Claude asked about');
  assert.deepEqual(edit('make it wider and taller', p, ['w']), [['w', 60], ['h', 48]]);
});

test('two sizes get bigger or smaller at once in one sentence', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 120), w: size('Overall width', 80), h: size('Lid height', 8), t: size('Wall thickness', 2), d: size('Hole diameter', 6), k: size('Lid width', 50) });
  const edits = (said, asked = []) => quickEdits(said, p, 'mm', asked)?.map((x) => [x.param, x.value]) ?? null;
  const cases = [
    ['make it longer and wider', { l: 144, w: 96 }],
    ['Okay, can you make it longer, and wider please.', { l: 144, w: 96 }],
    ['make the lid taller and the wall thicker', { h: 9.6, t: 2.4 }],
    ['make the lid taller and then make the walls thicker', { h: 9.6, t: 2.4 }],
    ['make the lid taller and wider', { h: 9.6, k: 60 }],
    ['make the wall thicker and the hole smaller', { t: 2.4, d: 4.8 }],
    ['make it a bit longer and 5 mm wider', { l: 132, w: 85 }],
    ['make it 5 mm longer and a bit wider', { l: 125, w: 88 }],
    ['make it two and a half mm longer and the wall thicker', { l: 122.5, t: 2.4 }],
    ['make it a bit longer and wider', { l: 132, w: 88 }],
    ['make it 10 percent longer and the wall thinner', { l: 132, t: 1.6 }],
    ['make it longer and make it wider', { l: 144, w: 96 }],
    ['make the wall 3 mm and the lid taller', { t: 3, h: 9.6 }],
    ['make the lid taller and the wall 3 mm', { h: 9.6, t: 3 }],
    ['the lid should be taller and the wall thicker', { h: 9.6, t: 2.4 }],
    ["it's too long and too wide", { l: 96, w: 64 }],
    ['the wall is too thin and the hole too big', { t: 2.4, d: 4.8 }],
  ];
  for (const [said, wanted] of cases) {
    assert.deepEqual(edits(said), Object.entries(wanted), said);
    assert.equal(edits(`${said}?`), null, `${said}?`);
  }
  const toClaude = [
    'make it longer and nicer', 'make it nicer and longer', 'make it longer and thicker', 'make the arm longer and the wall thicker', // half of it is not clear
    'make it longer and longer', 'make the wall thicker and thinner', 'make the lid taller and the lid height bigger', // the same size
    'make it 5 mm longer and wider', 'make the lid taller and 3 mm', // what is the number about?
    'make the lid taller and make it wider', 'make the lid and the wall thicker', 'make it longer and wider and taller', 'make it longer and wider at the base',
    "don't make it longer and wider", 'make it longer and not wider', "make it longer and don't make it wider", 'is it longer and wider', 'the lid is taller and wider',
    'longer and wider', 'make it longer and wider instead', 'make it longer and add a hole',
  ];
  for (const said of toClaude) assert.equal(edits(said), null, said);
  assert.equal(edits('make it longer and wider', ['k']), null, 'it may be what Claude asked about');
});

test('a strong word such as "a lot" or "way too" changes a size by half, or down by a third', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ t: size('Wall thickness', 2), h: size('Overall height', 40), d: size('Hole diameter', 5), n: size('Rib count', 4, ''), a: size('Tilt angle', 30, 'deg') });
  const edit = (said, part = p) => quickEdits(said, part)?.map((l) => [l.param, l.value]) ?? null;
  for (const strong of ['much', 'a lot', 'way', 'far', 'quite a bit']) {
    for (const [said, param, value] of [
      [`make the wall ${strong} thicker`, 't', 3], [`make the wall ${strong} thinner`, 't', 1.3], [`make it ${strong} taller`, 'h', 60], [`make the holes ${strong} bigger`, 'd', 7.5],
      [`the holes should be ${strong} smaller`, 'd', 3.3], [`the wall is ${strong} too thin`, 't', 3], [`it is ${strong} too tall`, 'h', 27],
    ]) {
      assert.deepEqual(edit(said), [[param, value]], said);
      assert.equal(edit(`${said}?`), null, `${said}?`);
    }
    for (const said of [`make the ribs ${strong} bigger`, `make the tilt angle ${strong} bigger`]) assert.equal(edit(said), null, said);
  }
  assert.deepEqual(edit('make the wall even thicker'), [['t', 2.4]]);
  assert.deepEqual(edit('make the wall a bit thicker'), [['t', 2.2]]);
  assert.equal(edit('make the cable way wider', withParams({ c: size('Cable way width', 10) })), null, 'the name of a size');
});

test('corners and edges get rounder or sharper at once', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ c: size('Corner radius', 4), e: size('Edge rounding', 2), t: size('Wall thickness', 3), h: size('Corner hole diameter', 5) });
  const edit = (said, part = p) => quickEdits(said, part)?.map((l) => [l.param, l.value]) ?? null;
  const cases = [
    ['make the corners rounder', 'c', 4.8],
    ['Can you make the corners a little rounder, please.', 'c', 4.4],
    ['make all the corners softer', 'c', 4.8],
    ['the corners should be a bit more rounded', 'c', 4.4],
    ['make the corners less round', 'c', 3.2],
    ['make the corners much rounder', 'c', 6],
    ['round the edges a lot more', 'e', 3],
    ['reduce the corner radius a lot', 'c', 2.7],
    ['make the corners slightly sharper', 'c', 3.6],
    ['make the edges softer', 'e', 2.4],
    ['round the edges more', 'e', 2.4],
    ['round the edges a little more', 'e', 2.2],
    ['round the corners less', 'c', 3.2],
    ['increase the corner radius', 'c', 4.8],
    ['increase the radius of the corners a bit', 'c', 4.4],
    ['reduce the corner radius', 'c', 3.2],
    ['decrease the edge radius', 'e', 1.6],
    ['use a 3 mm radius on the edges', 'e', 3],
    ['use a radius of 3 mm on all the edges', 'e', 3],
    ['give it a 5 mm rounding on the corners', 'c', 5],
  ];
  for (const [said, param, value] of cases) {
    assert.deepEqual(edit(said), [[param, value]], said);
    assert.equal(edit(`${said}?`), null, `${said}?`);
  }
  const toClaude = [
    'make the corners sharp', 'make the corners round', 'round the corners', 'round the edges', 'make the corners rounder again',
    'make it rounder', 'make the wall rounder', 'make the top corners rounder', 'round the wall more', 'make the corners and edges rounder', "don't make the corners rounder",
    'increase the corners', 'increase the wall radius', 'use a 3 mm radius on the lid', 'use a 3 mm radius on the top edges', 'use a 3 degree radius on the edges',
  ];
  for (const said of toClaude) assert.equal(edit(said), null, said);

  for (const label of ['Corner radius', 'Edge radius', 'Fillet radius', 'Rounding']) {
    const only = withParams({ r: size(label, 4), t: size('Wall thickness', 3) });
    for (const place of ['corners', 'edges']) {
      assert.deepEqual(edit(`make the ${place} rounder`, only), [['r', 4.8]], `${place}: ${label}`);
      assert.deepEqual(edit(`use a 3 mm radius on the ${place}`, only), [['r', 3]], `${place}: ${label}`);
    }
  }
  const none = withParams({ h: size('Corner hole radius', 4), d: size('Edge distance', 10), w: size('Corner width', 5) });
  const two = withParams({ a: size('Top corner radius', 4), b: size('Bottom corner radius', 3) });
  for (const said of ['make the corners rounder', 'make the edges sharper', 'increase the corner radius', 'use a 3 mm radius on the edges']) {
    for (const part of [none, two]) assert.equal(edit(said, part), null, said);
  }
  assert.deepEqual(edit('make the top corners rounder', two), [['a', 4.8]]);
  const inner = withParams({ a: size('Corner radius', 4), b: size('Inner corner radius', 3) });
  assert.equal(edit('make the corners rounder', inner), null);
  assert.deepEqual(edit('increase the corner radius', inner), [['a', 4.8]]);
});

test('a short wish with the word for the change first is done at once too', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), t: size('Wall thickness', 2), d: size('Hole diameter', 5), s: size('Slot length', 20), h: size('Shelf height', 30), n: size('Rib count', 4, '') });
  const cases = [
    ['thicker walls', 't', 2.4],
    ['I want thicker walls', 't', 2.4],
    ['Thinner walls, please.', 't', 1.6],
    ['slightly thicker walls', 't', 2.2],
    ['less thick walls', 't', 1.6],
    ['much thicker walls', 't', 3],
    ['I want a much longer slot', 's', 30],
    ['even thicker walls', 't', 2.4],
    ['bigger holes', 'd', 6],
    ['okay, use smaller holes', 'd', 4],
    ['a longer slot', 's', 24],
    ['a slightly longer slot', 's', 22],
    ['a little longer slot', 's', 22],
    ['give it a longer slot', 's', 24],
    ['can you give it thicker walls', 't', 2.4],
    ['it needs thicker walls', 't', 2.4],
    ["I'd like a bit thicker walls", 't', 2.2],
    ['make it with thicker walls', 't', 2.4],
    ['bigger hole radius', 'd', 6],
  ];
  for (const [said, param, value] of cases) {
    const { unit, source, label } = p.params[param];
    assert.deepEqual(quickEdits(said, p), [{ param, value, unit, source, label }], said);
    assert.equal(quickEdits(`${said}?`, p), null, `${said}?`);
  }
  const toClaude = [
    'the bigger one', 'bigger one', 'a bigger one', 'the bigger hole', 'the thicker walls', 'bigger',
    'bigger holes in the lid for the screws', 'thicker walls at the base', 'thicker walls than the lid', 'thicker walls instead',
    'no thicker walls', "I don't want thicker walls", 'add a bigger hole', 'make a bigger hole', 'give it 2 mm thicker walls',
    'more holes', 'I want more holes', 'less holes', 'bigger ribs', 'longer walls', 'a longer arm', 'a lower shelf', 'a bigger part', 'would thicker walls help',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);

  const two = withParams({ a: size('Hole diameter', 6), b: size('Large hole diameter', 9) });
  assert.equal(quickEdits('bigger holes', two), null, 'which holes?');
  assert.equal(quickEdits('bigger hole diameter', withParams({ a: size('Hole diameter', 6), b: size('Bigger hole diameter', 9) })), null, 'the name of a size');
});

test('"the wall is too thin" changes that size at once, and "make it 3 mm" after it gives the new one', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), h: size('Overall height', 60), t: size('Wall thickness', 2), d: size('Hole diameter', 6, 'mm', 'measured'), i: size('Lid thickness', 5), s: size('Shelf height', 40), a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, '') });
  const some = [
    ['the wall is too thin', 't', 2.4],
    ['The walls are too thin.', 't', 2.4],
    ['the wall is a bit too thin', 't', 2.2],
    ['No, the wall is slightly too thick.', 't', 1.8],
    ["the wall's a little too thin", 't', 2.2],
    ['the hole is too small', 'd', 7.2],
    ['the hole radius is too big', 'd', 4.8],
    ['the lid is too thick', 'i', 4],
    ['it is too long', 'l', 128],
    ["it's a little bit too short", 'l', null], // the length or the height
    ['it is too tall', 'h', 48],
    ['the shelf height is too low', 's', 48],
    ['the tilt angle is too small', 'a', 36],
  ];
  for (const [said, param, value] of some) {
    const { unit, source, label } = p.params[param];
    assert.deepEqual(quickEdits(said, p), value && [{ param, value, unit, source, label }], said);
  }
  const given = [
    ['the wall is too thick, make it 3 mm', 't', 3, 'mm'],
    ['The wall is a bit too thick. Can you make it 1.5?', 't', null],
    ['The wall is a bit too thick. Make it 1.5 please.', 't', 1.5, 'mm'],
    ['the walls are too thin so make them 3 mm thick', 't', 3, 'mm'],
    ['the wall is too thin, it needs to be 3 mm', 't', 3, 'mm'],
    ['the hole is too small, make it 1 cm', 'd', 1, 'cm'],
    ['the hole radius is too small, make it 5 mm', 'd', 10, 'mm'],
    ['it is too long, make it 150', 'l', 150, 'mm'],
    ['the tilt angle is too big, make it 20 degrees', 'a', 20, 'deg'],
  ];
  for (const [said, param, value, unit] of given) assert.deepEqual(quickEdits(said, p), value && [{ param, value, unit, source: 'said', label: p.params[param].label }], said);

  const toClaude = [
    'Is the wall too thin?', 'is the wall too thin', 'the wall is too thin?', 'the wall is not too thin', "the wall isn't too thin", 'if the wall is too thin', 'I think the wall is too thin',
    'the wall is not much too thin', 'is the wall way too thin', 'the tilt angle is far too small', 'the wall is too thin at the base', 'the wall is too thin for that', 'the wall is too flat', 'the wall is too long', 'the arm is too long',
    'it is too big', 'it is too thin', // which size?
    'the ribs are too big', 'the rib count is too small', 'the rib count is too small, make it 6', // a count
    'it is too high', 'it is too low', 'the shelf is too high', 'the shelf is a bit too low', 'the shelf is too high, make it 30 mm', // may be about the place
    'the wall is too thick, make it 1 mm thinner', 'the wall is too thick, make it 3 mm long', 'the wall is too thick, make it 20 degrees', 'the wall is too thick, make a 3 mm hole', 'the wall is too thick, make it 3 mm at the base', 'the wall is not too thick, make it 3 mm',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  const two = withParams({ a: size('Hole diameter', 6), b: size('Large hole diameter', 9) });
  for (const said of ['the hole is too small', 'the hole is too small, make it 8 mm']) assert.equal(quickEdits(said, two), null, `${said}: two holes fit`);
});

test('"less wide" is narrower, for every direction', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Overall width', 45, 'mm', 'said'), h: size('Overall height', 60), t: size('Wall thickness', 2), d: size('Hole diameter', 6), s: size('Slot width', 0.5, 'in'), k: size('Shelf depth', 12, 'in') });
  const cases = [
    ['make it less wide', 'w', 36],
    ['make it a bit less wide', 'w', 41],
    ['Okay, can you make it a little less wide please.', 'w', 41],
    ['make it less long', 'l', 128],
    ['make it less tall', 'h', 48],
    ['make it less high', 'h', 48],
    ['make the wall less thick', 't', 1.6],
    ['make the wall much less thick', 't', 1.3],
    ['the walls should be slightly less thick', 't', 1.8],
    ['make the hole less wide', 'd', 4.8],
    ['make the slot a bit less wide', 's', 0.45],
    ['make the shelf less deep', 'k', 9.6],
    ['make it 5 mm less wide', 'w', 40],
    ['make it less long by 10 mm', 'l', 150],
    ['it should be 1 cm less tall', 'h', 50],
    ['make the wall 0.5 mm less thick', 't', 1.5],
    ['make the shelf 2 inches less deep', 'k', 10],
    ['make the slot 0.1 inches less wide', 's', 0.4],
    ['make it 10 percent less long', 'l', 144],
  ];
  for (const [said, param, value] of cases) {
    const { unit, source, label } = p.params[param];
    assert.deepEqual(quickEdits(said, p), [{ param, value, unit, source, label }], said);
    assert.equal(quickEdits(`${said}?`, p), null, `${said}?`);
  }
  assert.equal(quickEdits('make it 1 less wide', p, 'in')[0].value, 19.6, 'the unit of the page');
  assert.deepEqual(quickEdits('make it 5 mm less wide and 10 mm less long', p)?.map((l) => [l.param, l.value]), [['w', 40], ['l', 150]]);

  const toClaude = [
    'make it less thick', 'make the wall less long', 'make the arm less long', 'make it less deep', // no such size
    'make the shelf less high', 'make the wall no less thick', 'make the wall less thick at the base', 'make the wall less thick than the lid', 'make the wall less than 3 mm thick',
    'less wide', 'it is less wide', 'is it less wide', "don't make it less wide", 'make it half less wide', 'make it 50 mm less wide', 'make it 5 mm less wide at the end',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  const two = withParams({ a: size('Left hole diameter', 6), b: size('Right hole diameter', 9) });
  for (const said of ['make the hole less wide', 'make the hole 1 mm less wide']) assert.equal(quickEdits(said, two), null, `${said}: two sizes fit`);
});

test('"drop", "cut", "trim" and "take" make a size smaller at once when they come with a goal', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 160), w: size('Overall width', 45), h: size('Overall height', 60), t: size('Wall thickness', 3), d: size('Hole diameter', 6), a: size('Tilt angle', 30, 'deg') });
  const inches = withParams({ l: size('Overall length', 6, 'in'), w: size('Overall width', 2, 'in'), h: size('Overall height', 3, 'in'), t: size('Wall thickness', 0.25, 'in') });
  for (const verb of ['drop', 'cut', 'trim', 'take']) {
    for (const goal of ['to', 'down to']) {
      for (const [name, param, value, inInches] of [['length', 'l', 100, 5.5], ['width', 'w', 35, 1.5], ['height', 'h', 20, 2], ['wall thickness', 't', 2, 0.125]]) {
        const said = `${verb} the ${name} ${goal}`;
        const line = (value, unit) => [{ param, value, unit, source: 'said', label: p.params[param].label }];
        assert.deepEqual(quickEdits(`${said} ${value}`, p), line(value, 'mm'), said);
        assert.deepEqual(quickEdits(`Can you ${said} ${value} mm please`, p), line(value, 'mm'), said);
        assert.deepEqual(quickEdits(`${said} ${inInches} inches`, inches), line(inInches, 'in'), said);
        assert.deepEqual(quickEdits(`${said} ${inInches}`, inches, 'in'), line(inInches, 'in'), said);
        assert.equal(quickEdits(`${said} 200 mm`, p), null, `${said} 200 mm: not smaller`);
        assert.equal(quickEdits(`${said} ${value} mm?`, p), null, `${said}?`);
      }
    }
    assert.equal(quickEdits(`${verb} the tilt angle to 20 degrees`, p)?.[0].value, 20);
    assert.deepEqual(quickEdits(`${verb} the length to 100 and the width to 35`, p)?.map((l) => [l.param, l.value]), [['l', 100], ['w', 35]]);
    for (const said of [`${verb} it to 20 mm`, `${verb} the shelf to 20 mm`, `${verb} the arm length to 20 mm`, `${verb} the length to 100 mm at the end`, `${verb} the length to a third`, `don't ${verb} the length to 100`, `maybe ${verb} the length to 100`]) assert.equal(quickEdits(said, p), null, said);
    const two = withParams({ a: size('Left arm length', 50), b: size('Right arm length', 60) });
    assert.equal(quickEdits(`${verb} the arm length to 40`, two), null, `${verb}: two sizes fit`);
  }
  assert.equal(quickEdits('take the wall down to 2 mm', p)?.[0].value, 2);
  assert.equal(quickEdits('take down the wall to 2 mm', p)?.[0].value, 2);
  const toClaude = [
    'cut a hole', 'cut a 5 mm hole', 'cut a hole to 5 mm', 'cut the corner to a point', 'cut the corner to 5 mm', 'cut the wall to 2 mm', 'drop a 5 mm hole in the wall', 'trim the edge to 2 mm',
    'take the lid to 20 mm', 'take the shelf down to 20 mm', 'take the wall down to 0.5 mm', 'take the length', 'take the wall to the front by 1 mm',
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  for (const verb of ['Drop', 'Trim', 'Take']) assert.equal(quickEdits(`${verb.toLowerCase()} length to 5 mm`, withParams({ a: size('Length', 10), b: size(`${verb} length`, 8) }))?.[0].param, 'b', 'the name of a size, not a verb');
});

test('a guess changed by an amount stays a guess and scales nothing', () => {
  const guess = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ l: guess('Length', 160), w: guess('Width', 50) });
  const old = p.params.l;
  const line = quickEdit('make the length 10 mm longer', p);
  assert.equal(line.source, 'guess');
  assert.equal(applyLine(p, line).changed, true);
  assert.deepEqual(scaleGuesses(p, 'l', old, 160), []);
  assert.deepEqual(p.params, { l: guess('Length', 170), w: guess('Width', 50) });
});

test('a size given for the whole part changes the overall size of that kind', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ l: size('Overall length', 150), w: size('Overall width', 50), h: size('Total height', 25), t: size('Overall thickness', 4), d: size('Overall depth', 20), s: size('Slot length', 18) });
  const edit = (...args) => {
    const line = quickEdit(...args);
    return line && [line.param, line.value];
  };
  assert.deepEqual(quickEdit("it's 160 mm long", p), { param: 'l', value: 160, unit: 'mm', source: 'said', label: 'Overall length' });
  const cases = [
    ['It’s 160 mm long.', 'l', 160],
    ['it is 45 millimeters wide', 'w', 45],
    ['make it 45 wide', 'w', 45],
    ['the whole thing is 30 tall', 'h', 30],
    ['this is 30 high', 'h', 30],
    ['okay, the part is 5 mm thick', 't', 5],
    ['make the whole thing 22 deep', 'd', 22],
    ['the whole thing should be 600 mm long', 'l', 600],
  ];
  for (const [said, param, value] of cases) assert.deepEqual(edit(said, p), [param, value], said);
  assert.deepEqual(edit('the part is 160 mm long', p, 'mm', ['s']), ['l', 160], 'the whole part was named, not what Claude asked about');

  for (const said of ['it is 5 mm longer', 'the part is 5 mm longer', 'it is twice as long', 'the whole thing is twice as long', 'is it 160 mm long', 'is the part 160 mm long', 'how long is the part', 'the part is 160 mm long and 45 wide', 'it is 160 by 45 mm wide', 'the slot in the part is 20 long', 'the part of it is 20 long', 'make a part 160 mm long', 'the part is not 160 mm long', 'the part is 160 mm long at the base', 'the part is half long', 'the part is 160 degrees long', 'the part is 160 mm across']) {
    assert.equal(quickEdit(said, p), null, said);
  }
  assert.equal(quickEdit('the slot is 160 long', withParams({ l: size('Overall length', 150) })), null, 'a named piece is not the whole part');
  const two = withParams({ a: size('Overall length', 150), b: size('Total length', 155) });
  for (const said of ["it's 160 mm long", 'the part is 160 mm long']) {
    assert.equal(quickEdit(said, two), null, 'two lengths fit');
    assert.equal(quickEdit(said, withParams({ s: size('Slot length', 150) })), null, 'no overall length');
  }
});

test('"the total length" and "the length of the part" are the overall length', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const params = { l: size('Overall length', 150), w: size('Overall width', 50), h: size('Total height', 25), d: size('Overall depth', 20), t: size('Overall thickness', 4), s: size('Slot length', 18) };
  const p = { ...withParams(params), name: 'Phone stand' };
  const edit = (...args) => quickEdits(...args)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  assert.deepEqual(quickEdits('the total length is 165 mm', p), [{ param: 'l', value: 165, unit: 'mm', source: 'said', label: 'Overall length' }]);
  const cases = [
    ['the full length is 165', 'l', 165],
    ['The length of the part is 165 mm.', 'l', 165],
    ['the entire length is 165 mm', 'l', 165],
    ['make the whole width 60 mm', 'w', 60],
    ['the length of the whole thing is 165 mm', 'l', 165],
    ['the total length of the entire part is 165 mm', 'l', 165],
    ['the width of the phone stand is 60 mm', 'w', 60],
    ['no, the full height should be 30', 'h', 30],
    ['the overall height is 30', 'h', 30],
    ['set the total depth to 22 mm', 'd', 22],
    ['the total thickness is 5 mm', 't', 5],
    ['make the total length 10 mm longer', 'l', 160],
    ['reduce the length of the part by 10 mm', 'l', 140],
    ['change the full length from 150 to 165 mm', 'l', 165],
  ];
  for (const [said, param, value] of cases) {
    assert.deepEqual(edit(said, p), [[param, value, 'mm']], said);
  }
  assert.deepEqual(edit('the total length is 165 mm and the full width is 60 mm', p), [['l', 165, 'mm'], ['w', 60, 'mm']]);

  const inches = withParams({ l: size('Overall length', 6, 'in'), w: size('Overall width', 2, 'in') });
  for (const said of ['the total length is 6 1/2 inches', 'the full length is 6.5', 'the length of the part is six and a half inches']) assert.deepEqual(edit(said, inches, 'in'), [['l', 6.5, 'in']], said);

  for (const said of ['the total length of the lid is 80 mm', 'the length of the lid is 80 mm', "the length of the part's lid is 80 mm", 'the full length of the phone stand lid is 80 mm', 'the lid is 80 mm in total length',
    "it's 6 in total length", 'is the total length 165 mm', 'is the length of the part 165 mm?', 'the total length is not 165 mm', 'the total length is 165 degrees', 'the full length of the slot is 20 mm']) {
    assert.notEqual(edit(said, p)?.[0][0], 'l', said);
  }
  const lid = { ...p, name: 'Lid', features: [{ id: 'f1', type: 'extrude', label: 'Lid' }] };
  assert.equal(edit('the length of the lid is 80 mm', lid), null, 'a piece has the name of the part');

  const withMore = (more) => withParams({ ...params, ...more });
  assert.deepEqual(edit('the full depth is 12 mm', withMore({ f: size('Full depth', 10) })), [['f', 12, 'mm']], 'its own label has the word');
  assert.deepEqual(edit('the total travel is 45 mm', withMore({ f: size('Total travel', 40) })), [['f', 45, 'mm']]);
  assert.deepEqual(edit('the length of the part is 45 mm', withMore({ f: size('Part length', 40) })), [['f', 45, 'mm']]);
  assert.equal(edit('the full depth is 12 mm', withMore({ f: size('Full slot depth', 10) })), null, 'it may be the slot');
  assert.equal(edit('the full length is 165 mm', withMore({ f: size('Total length', 155) })), null, 'two lengths fit');
  assert.equal(edit('the total length is 20 mm', withParams({ s: size('Slot length', 18) })), null, 'no overall length');
});

test('the overall size is changed at once by an amount or a percentage', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ l: size('Overall length', 160), w: size('Overall width', 40), h: size('Overall height', 60), t: size('Wall thickness', 3), s: size('Slot width', 8) });
  const cases = [
    ['make it 10 mm longer', 'l', 170],
    ['Okay, make it 1 cm longer please.', 'l', 170],
    ['it should be 10 mm longer', 'l', 170],
    ['it needs to be 10 mm longer', 'l', 170],
    ['can you make it 10 mm longer', 'l', 170],
    ['make it longer by 10 mm', 'l', 170],
    ['lengthen it by 10 mm', 'l', 170],
    ['make the part 10 mm longer', 'l', 170],
    ['make the model 10 mm longer', 'l', 170],
    ['make the whole thing 10 mm longer', 'l', 170],
    ['make it 5 mm wider', 'w', 45],
    ['make it 5 mm narrower', 'w', 35],
    ['make it 5 mm taller', 'h', 65],
    ['make it 5 mm lower', 'h', 55],
    ["it's 10 mm too long", 'l', 150],
    ['No, it’s 10 mm too long.', 'l', 150],
    ['the model is 10 mm too long', 'l', 150],
    ['it is 5 mm too narrow', 'w', 45],
    ["the wall's 1 mm too thick", 't', 2],
    ['it is too wide by 5 mm', 'w', 35],
    ["it's too narrow by 5 mm", 'w', 45],
    ['make it 10 percent longer', 'l', 176],
    ['10 percent longer', 'l', 176],
    ['it should be 10% wider', 'w', 44],
  ];
  for (const [said, param, value] of cases) {
    assert.deepEqual(quickEdits(said, p), [{ param, value, unit: 'mm', source: 'said', label: p.params[param].label }], said);
    assert.equal(quickEdits(`${said}?`, p), null, `${said}?`);
  }
  assert.deepEqual(quickEdits('make it 10 mm longer and 5 mm wider', p).map((l) => [l.param, l.value]), [['l', 170], ['w', 45]]);

  const toClaude = [
    'make it 10 mm bigger', 'make it 10 percent bigger', 'increase it by 10 mm', 'add 10 mm to it', // which size?
    'make it 10 mm shorter', "it's 10 mm too short", "it's too short by 10 mm", // the length or the height
    'make it 1 mm thicker', 'make it 5 degrees longer', // does not fit
    'make it 40 mm narrower', "it's 200 mm too long", 'make it 100 percent narrower', // nothing left
    'is it 10 mm too long', 'should it be 10 mm longer', 'it is 10 mm longer', "it's 10 mm longer", "don't make it 10 mm longer", "it's not 10 mm too long",
    "it's 10 percent too long", '10 percent too long', "it's 10 percent too short", "it's too long by 10 percent", "it's too long by a third",
    "it's 10 mm too small", "it's too small by 10 mm", "it's too big by 10 mm", // which size?
    'make it 10 mm longer at the end', 'raise it by 5 mm', 'lower it by 5 mm', // may move it
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);

  assert.equal(quickEdit('make it 5 mm wider', p, 'mm', ['s']), null, 'it may be what Claude asked about');
  assert.equal(quickEdit('make it 5 mm wider', p, 'mm', ['w']).value, 45);
  assert.equal(quickEdit('make it 10 mm shorter', withParams({ l: size('Length', 160), w: size('Width', 40) })).value, 150, 'only the length can get shorter');
  for (const other of ['Length', 'Total length']) assert.equal(quickEdit('make it 10 mm longer', withParams({ a: size('Overall length', 160), b: size(other, 150) })), null, 'two lengths fit');
  assert.equal(quickEdit('make it 10 mm longer', withParams({ a: size('Arm length', 50) })), null, 'no overall length');
  assert.equal(quickEdit('make the part 10 mm longer', withParams({ a: size('Overall length', 160), b: size('Part length', 50) })).param, 'b', 'a size with that name goes first');
});

test('the part may be called by its own name where its overall size is changed', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const params = { l: size('Overall length', 120), w: size('Overall width', 80), h: size('Overall height', 40), t: size('Wall thickness', 3) };
  const called = (name, more = {}) => ({ ...withParams(params), name, ...more });
  const same = (said, name, part = called(name), word = name.toLowerCase()) => {
    const lines = quickEdits(said.replace('#', 'the part'), part);
    assert.ok(lines, said);
    assert.deepEqual(quickEdits(said.replace('#', `the ${word}`), part), lines, `${said} for ${word}`);
    return lines.map((l) => [l.param, l.value]);
  };
  const cases = [
    ['# is 100 mm wide', [['w', 100]]],
    ['# is 60 mm tall', [['h', 60]]],
    ['make # 150 mm long', [['l', 150]]],
    ['make # 5 mm longer', [['l', 125]]],
    ['make # longer', [['l', 144]]],
    ['Okay, # should be 100 mm wide.', [['w', 100]]],
    ["#'s 10 mm too long", [['l', 110]]],
    ['make # twice as long', [['l', 240]]],
    ['# is 150 mm long and 90 mm wide', [['l', 150], ['w', 90]]],
    ['# is 130 by 90 by 45', [['l', 130], ['w', 90], ['h', 45]]],
    ['# is 150 mm long and the wall is 4 mm', [['l', 150], ['t', 4]]],
  ];
  for (const [said, lines] of cases) {
    assert.deepEqual(same(said, 'Stapler'), lines, said);
    for (const word of ['hinged box', 'box']) assert.deepEqual(same(said, 'Hinged box', undefined, word), lines, said);
    assert.deepEqual(same(said, 'Bracket with an arm', undefined, 'bracket'), lines, said);
  }

  const none = (said, part) => assert.equal(quickEdits(said, part), null, `${said} for ${part.name}`);
  const step = (more) => ({ features: [{ id: 'f1', type: 'extrude', label: 'Body', ...more }] });
  const taken = [step({ id: 'box' }), step({ label: 'Box' }), step({ label: 'Box lid' }), step({ group: 'box' }), { params: { ...params, b: size('Box lip', 8) } }];
  for (const [said] of cases) {
    if (said.includes(' by ')) continue; // three sizes in a row have a rule of their own for the name, see isWhole()
    for (const more of taken) for (const name of ['Box', 'Hinged box']) none(said.replace('#', 'the box'), called(name, more));
    none(said.replace('#', 'the stapler'), called(emptyPart().name));
    none(said.replace('#', 'the untitled part'), called(emptyPart().name));
    none(said.replace('#', 'the arm'), called('Bracket with an arm'));
    none(said.replace('#', 'the top'), called('Table top'));
  }
  for (const said of ['the stapler arm is 100 mm wide', "the stapler's arm is 100 mm wide", 'make a stapler 150 mm long', 'is the stapler 100 mm wide', 'the stapler is not 100 mm wide', 'the staplers are 100 mm wide']) none(said, called('Stapler'));
});

test('the whole part may be named where its outside sizes are just called "Length", "Width" and "Height"', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const made = (name, params) => ({ ...withParams(params), name, features: [{ id: 'body', type: 'extrude', label: 'Body' }] });
  const read = (said, p, asked = []) => quickEdits(said, p, 'mm', asked, '')?.map((l) => [l.param, l.value]) ?? null;
  const outside = (first) => {
    const label = (kind) => (first ? `${first} ${kind}` : `${kind[0].toUpperCase()}${kind.slice(1)}`);
    return { l: size(label('length'), 150), w: size(label('width'), 60), h: size(label('height'), 40), t: size('Wall thickness', 3) };
  };
  const cases = [
    ['# is 160 mm long', ['l', 160]],
    ['make # 70 mm wide', ['w', 70]],
    ['# should be 45 high', ['h', 45]],
    ['the length of # is 160 mm', ['l', 160]],
    ['# is 160 mm long and 70 mm wide', ['l', 160], ['w', 70]],
    ['# should be 160 long, 70 wide and 45 high', ['l', 160], ['w', 70], ['h', 45]],
    ['make # 160 mm long and 70 mm wide', ['l', 160], ['w', 70]],
    ['# is 160 mm long and the wall is 4 mm', ['l', 160], ['t', 4]],
  ];
  for (const name of ['Pencil box', 'Stapler']) {
    const called = ['the part', `the ${name.toLowerCase()}`];
    for (const first of ['', 'Overall', 'Body']) {
      const p = made(name, outside(first));
      for (const thing of called) {
        for (const [said, ...lines] of cases) assert.deepEqual(read(said.replace('#', thing), p), lines, `${said} for ${thing}, ${p.params.l.label}`);
        for (const said of ['is # 160 mm long', 'is # 160 mm long and 70 mm wide', 'how long is #', '# is not 160 mm long', '# is 160 mm long at the base']) assert.equal(read(said.replace('#', thing), p), null, `${said} for ${thing}, ${p.params.l.label}`);
      }
    }
    const plain = made(name, outside(''));
    for (const thing of called) {
      assert.deepEqual(read(`${thing} is 160 mm long`, made(name, { ...outside(''), s: size('Slot length', 20) })), [['l', 160]], 'the slot is not the part');
      for (const said of [`${thing} is 160 mm long?`, `the length of ${thing} is 160 mm?`, `${thing} is 5 mm thick`]) assert.equal(read(said, plain), null, said);
      for (const more of [{ b: size('Body length', 140) }, { b: size('Body length', 140), c: size(`${name} length`, 145) }]) assert.equal(read(`${thing} is 160 mm long and 70 mm wide`, made(name, { ...outside(''), ...more })), null, 'the body has a length of its own');
      assert.equal(read(`${thing} is 160 mm long`, made(name, { s: size('Slot length', 20) })), null, 'only the slot has a length');
      assert.equal(read(`${thing} is 160 mm long`, made(name, { a: size('Length', 150), b: size('Length', 140) })), null, 'two lengths fit');
    }
    assert.deepEqual(read('the part is 160 mm long', made(name, { ...outside(''), b: size('Part length', 140) })), [['b', 160]], 'a size with that name goes first');
  }
});

test('the word "angle" may be left out for a size in degrees, or be all that is said when there is only one', () => {
  const size = (label, value, unit = 'deg') => ({ label, value, unit, source: 'guess' });
  const using = (params, more = {}) => ({ ...withParams(params), features: [{ id: 'body', type: 'extrude', turn: Object.keys(params) }], ...more });
  const line = (param, label, value = 45) => [{ param, value, unit: 'deg', source: 'said', label }];
  for (const [name, label] of [['tilt', 'Tilt angle'], ['bevel', 'Bevel angle'], ['handle', 'Handle angle'], ['back rest', 'Back rest angle']]) {
    const p = using({ a: size(label, 10), t: size('Wall thickness', 3, 'mm') });
    for (const said of [`the ${name} is 45 degrees`, `make the ${name} 45 degrees`, `Set the ${name} to 45 degrees.`, `can you make the ${name} 45°`, `no, the ${name} should be 45 degrees`, `change the ${name} from 10 to 45 degrees`,
      `the ${name} angle is 45 degrees`, 'the angle is 45 degrees', 'make the angle 45', 'set the angle to 45 degrees']) assert.deepEqual(quickEdits(said, p), line('a', label), said);
    assert.deepEqual(quickEdits(`the ${name} is 45 degrees and the wall is 4 mm`, p)?.map((l) => [l.param, l.value]), [['a', 45], ['t', 4]]);
    for (const said of [`the ${name} is 45 mm`, 'the angle is 45 mm', `is the ${name} 45 degrees`, `the ${name} is 45 degrees?`, `the ${name} is not 45 degrees`, `${name} it 45 degrees`, `let's ${name} it 45 degrees`, `${name} 45 degrees`, `make a 45 degree ${name}`,
      `the ${name} is 45 degrees at the back`, 'the wall is 45 degrees', 'it is 45 degrees']) assert.equal(quickEdits(said, p), null, said);
  }

  const both = using({ a: size('Tilt angle', 30), b: size('Bevel angle', 30) });
  assert.deepEqual(quickEdits('the tilt is 45 degrees', both), line('a', 'Tilt angle'));
  assert.deepEqual(quickEdits('make the bevel 45 degrees', both), line('b', 'Bevel angle'));
  for (const said of ['the angle is 45 degrees', 'make the angle 45', 'both angles are 45 degrees']) assert.equal(quickEdits(said, both), null, said);
  assert.equal(quickEdits('the tilt is 45 degrees', using({ a: size('Tilt angle', 30), b: size('Angle of tilt', 30) })), null, 'two sizes fit');
  const oneUsed = { ...both, features: [{ id: 'body', type: 'extrude', turn: 'b' }] };
  assert.deepEqual(quickEdits('the angle is 45 degrees', oneUsed), line('b', 'Bevel angle'), 'nothing uses the other');
  assert.deepEqual(quickEdits('the tilt is 45 degrees', using({ a: size('Tilt angle', 30), h: size('Tilt', 12, 'mm') })), line('a', 'Tilt angle'), 'a length is not in degrees');

  const hinge = { id: 'lid_hinge', group: 'lid', min: 0, max: 'a', now: 0 };
  const lid = (label, features) => ({ ...withParams({ a: size(label, 90) }), features: [{ id: 'cover', group: 'lid' }, ...features], joints: [hinge] });
  for (const said of ['the opening is 45 degrees', 'the angle is 45 degrees']) assert.equal(quickEdits(said, lid('Opening angle', [])), null, `${said}: the end of a joint`);
  assert.equal(quickEdits('the lid is 45 degrees', lid('Lid angle', [{ id: 'wedge', turn: 'a' }])), null, 'it may be how far the lid is open');
});

test('a bare number sets the angle that is named, and "10 degrees more" or "steeper" adds to it', () => {
  const size = (label, value, unit = 'deg') => ({ label, value, unit, source: 'guess' });
  const read = (said, p) => quickEdits(said, p)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  for (const [name, label] of [['tilt', 'Tilt angle'], ['bevel', 'Bevel angle'], ['back rest', 'Angle of the back rest'], ['lean', 'Lean']]) {
    const p = withParams({ a: size(label, 30), t: size('Wall thickness', 3, 'mm'), n: size('Rib count', 4, '') });
    for (const [said, value] of [
      [`set the ${name} to 45`, 45], [`make the ${name} 45`, 45], [`the ${name} is 45`, 45], [`can you set the ${name} to forty five`, 45], [`change the ${name} from 30 to 45`, 45],
      [`make the ${name} 10 degrees more`, 40], [`make the ${name} 10 degrees less`, 20], [`make the ${name} more by 10 degrees`, 40], [`make the ${name} less by 10°`, 20],
      [`make the ${name} 10 degrees steeper`, 40], [`the ${name} should be steeper by 10 degrees`, 40], [`increase the ${name} by 10 degrees`, 40], [`take 10 degrees off the ${name}`, 20],
    ]) {
      assert.deepEqual(read(said, p), [['a', value, 'deg']], said);
      if (name !== 'lean' && !said.includes(' from ')) assert.equal(read(`${said}?`, p), null, `${said}?`);
      for (const unit of ['mm', 'inches']) if (/degrees|°/.test(said)) assert.equal(read(said.replace(/ degrees|°/, ` ${unit}`), p), null, `${said} in ${unit}`);
    }
    for (const said of [`set the ${name} to 45 mm`, `set the ${name} to 2 inches`, `make the ${name} 40 degrees less`, `${name} it 10 degrees more`, `make the ${name} 10 degrees longer`, `make the ${name} 10 degrees steeper instead`,
      `set the ${name} to 45 at the back`, 'make the wall 10 degrees more', 'make the wall thickness 10 steeper', 'make the wall thickness 1 mm steeper', 'make the wall thickness 10 percent steeper', 'make it 10 degrees steeper']) assert.equal(read(said, p), null, said);
    assert.deepEqual(read(`set the ${name} to 45 and the wall is 4 mm`, p), [['a', 45, 'deg'], ['t', 4, 'mm']]);
  }

  const sides = withParams({ a: size('Left tilt angle', 30), b: size('Right tilt angle', 30) });
  const twice = withParams({ a: size('Tilt angle', 30), b: size('Angle of tilt', 30) });
  for (const p of [sides, twice]) for (const said of ['set the tilt to 45', 'make the tilt 10 degrees more']) assert.equal(read(said, p), null, said);
  const handle = withParams({ a: size('Handle angle', 30), l: size('Handle length', 80, 'mm') });
  assert.equal(read('the handle is 45', handle), null, 'it may be the length');
  assert.deepEqual(read('make the handle 10 degrees more', handle), [['a', 40, 'deg']], 'a length is not in degrees');
  assert.equal(read('use 2 for the lid', withParams({ a: size('Lid angle', 30) })), null, 'it may be about two screws');

  const lid = { ...withParams({ a: size('Lid angle', 90) }), features: [{ id: 'cover', group: 'lid' }, { id: 'wedge', turn: 'a' }], joints: [{ id: 'lid_hinge', group: 'lid', min: 0, max: 'a', now: 0 }] };
  for (const said of ['set the lid to 45', 'make the lid 10 degrees more']) assert.equal(read(said, lid), null, `${said}: it may be how far the lid is open`);
});

test('sizes in one sentence are told apart without a comma too, and "it" is what was named before', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 150), w: size('Overall width', 50), h: size('Overall height', 25), t: size('Wall thickness', 2), al: size('Arm length', 50), aw: size('Arm width', 12), a: size('Tilt angle', 30, 'deg'), d: size('Hole diameter', 6), n: size('Hole count', 4, '') });
  const edits = (...args) => quickEdits(...args)?.map((line) => [line.param, line.value, line.unit]) ?? null;
  const mm = (sizes) => Object.entries(sizes).map(([name, value]) => [name, value, 'mm']);
  const whole = mm({ l: 160, w: 40, h: 30 });
  const cases = [
    ['it is 160 long, 40 wide and 30 tall', whole],
    ['it is 160 long 40 wide and 30 tall', whole],
    ['It is 160 long, and it is 40 wide, and is 30 tall.', whole],
    ['160 long 40 wide 30 tall', whole],
    ['the whole thing is 160 long, 40 wide and 30 mm tall', whole],
    ['length 160, width 40, height 30', whole],
    ['the wall is 3 mm and the length is 150 mm', mm({ t: 3, l: 150 })],
    ['The wall is 3 mm. The length is 150 mm.', mm({ t: 3, l: 150 })],
    ['the arm is 60 long and 10 wide', mm({ al: 60, aw: 10 })],
    ['the arm is 60 long and it is 10 wide', mm({ al: 60, aw: 10 })],
    ['the wall is two and a half and the width is forty and a half', mm({ t: 2.5, w: 40.5 })],
    ['make the length 10 mm longer and the width 5 mm wider', mm({ l: 160, w: 55 })],
    ['add 10 mm to the length and 5 mm to the width', mm({ l: 160, w: 55 })],
    ['the overall length is 6 feet 2 inches and the width is 2 inches', [['l', 74, 'in'], ['w', 2, 'in']]],
    ['the tilt angle is 45 and the width is 40 mm', [['a', 45, 'deg'], ['w', 40, 'mm']]],
    ['the width is 40 and the tilt angle is 45 degrees', [['w', 40, 'mm'], ['a', 45, 'deg']]],
  ];
  for (const [said, want] of cases) assert.deepEqual(edits(said, p), want, said);
  assert.deepEqual(edits('it is 6 long and 2 wide', p, 'in'), [['l', 6, 'in'], ['w', 2, 'in']]);

  const toClaude = [
    'the wall is 3 mm and add a hole 5 mm from the edge', 'it is 160 long, 40 wide and round at the end', 'it is 160 long, 40 wide and 30 tall at the back', 'it is 160 long at the base, 40 wide',
    'it is 160 by 40 wide and 30 tall', 'it is 160, 40 and 30',
    'the wall is 3 mm and the wall is 4 mm', 'the wall is 3 or 4', 'the wall is between 3 and 4', 'the length and width are 160 and 40',
    'is it 160 long and 40 wide', 'it is 160 long and is it 40 wide', 'it is 160 long and 40 wide?', 'it is 160 long and not 40 wide',
    'it is 16 long, 4 wide and 3 cm tall', 'the part is 16 cm long, 4 wide and 30 mm tall', 'the part is 2 long and 1 m wide', // which unit?
    'the holes are 4 and the wall is 3 mm', // may be how many
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);

  assert.deepEqual(quickEdits('the width is 45', p), [quickEdit('the width is 45', p)]);
  assert.equal(quickEdits('45', p), null);
  assert.deepEqual(edits('it is 160 long, 40 wide and 30 tall', p, 'mm', ['w']), whole, 'one of them answers the question');
  assert.deepEqual(edits('it is 160 long and 40 wide', p, 'mm', ['aw']), null, 'it may be the arm that Claude asked about');
  assert.deepEqual(edits("it's 11, and 60 long", p, 'mm', ['aw']), null, 'so may the second size');
});

test('"160 by 40 by 30" sets the overall sizes, in the order that suits the part', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const block = (l, w, h, more = {}) => withParams({ t: size('Wall thickness', 3), al: size('Arm length', 50), l: size('Overall length', l), w: size('Overall width', w), h: size('Overall height', h), ...more });
  const p = { ...block(150, 45, 28), name: 'Phone stand' };
  const edits = (...args) => quickEdits(...args)?.map((line) => [line.param, line.value, line.unit]) ?? null;
  const mm = (sizes) => Object.entries(sizes).map(([name, value]) => [name, value, 'mm']);
  const whole = mm({ l: 160, w: 40, h: 30 });
  const same = [
    '160 by 40 by 30', '160 by 40 by 30 mm', 'it is 160 x 40 x 30 mm', "It's 160 by 40 by 30 millimetres.", '160x40x30', '160mm x 40mm x 30mm', '160 × 40 × 30 mm', '160×40×30mm',
    'the part is 160 by 40 by 30', 'okay, the whole thing is 160 by 40 by 30 now', 'make the whole thing 160 by 40 by 30', 'can you make it 160 by 40 by 30', 'no, it should be 160 by 40 by 30',
    'the phone stand is 160 by 40 by 30', 'a hundred and sixty by forty by thirty', '160 mm by 40 by 30',
  ];
  for (const said of same) assert.deepEqual(edits(said, p), whole, said);
  assert.deepEqual(quickEdits('160 by 40 by 30', p)[0], { param: 'l', value: 160, unit: 'mm', source: 'said', label: 'Overall length' });
  assert.deepEqual(edits('it is 160 by 40', p), mm({ l: 160, w: 40 }));
  assert.deepEqual(edits('it is 160 by 40', withParams({ l: size('Length', 150), w: size('Width', 45) })), mm({ l: 160, w: 40 }), 'a height is not needed');
  assert.deepEqual(edits('160 by 30', block(150, 90, 28)), mm({ l: 160, h: 30 }), 'the front');
  assert.deepEqual(edits('125 by 50', block(100, 500, 40)), mm({ l: 125, h: 50 }), 'a quarter more is still close');
  assert.deepEqual(edits('100 by 50', block(160, 80, 30)), mm({ l: 100, w: 50 }), 'the length and width may change more');
  assert.deepEqual(edits('25 by 100', block(160, 40, 80)), mm({ w: 25, l: 100 }), 'also the other way round');
  for (const said of ['make it 100 by 50', 'it is 100 by 50', '100 by 50', 'make it 10 by 5 cm']) assert.equal(quickEdits(said, block(160, 40, 30)), null, `${said}: not the width and height`);
  assert.equal(quickEdits('126 by 50', block(100, 500, 40)), null, 'more than a quarter');

  const inches = [['l', 6, 'in'], ['w', 1.5, 'in'], ['h', 1, 'in']];
  for (const said of ['6 by 1.5 by 1 inches', '6 inches by one and a half by 1', '6" x 1 1/2" x 1"']) assert.deepEqual(edits(said, p), inches, said);
  assert.deepEqual(edits('6 by 1 1/2 by 1', p, 'in'), inches);
  assert.deepEqual(edits('2 by 1 feet', block(600, 300, 20)), [['l', 24, 'in'], ['w', 12, 'in']]);
  assert.deepEqual(edits('16 cm by 40 mm by 30 mm', p), [['l', 16, 'cm'], ['w', 40, 'mm'], ['h', 30, 'mm']]);

  assert.deepEqual(edits('40 by 160 by 30', p), mm({ w: 40, l: 160, h: 30 }), 'the one order that fits');
  assert.deepEqual(new Map(quickEdits('30 by 50 by 50', block(52, 50, 28)).map((l) => [l.param, l.value])), new Map([['l', 50], ['w', 50], ['h', 30]]), 'either 50 is the length');
  assert.deepEqual(edits('50 by 48 by 52', block(50, 50, 50)), mm({ l: 50, w: 48, h: 52 }), 'the spoken order goes first');

  const toClaude = [
    'the pocket is 20 by 10', 'the arm is 160 by 40 by 30', 'four by four holes', 'add a 160 by 40 by 30 block', 'it is 160 by 40 by 30 at the back',
    'is it 160 by 40 by 30', 'it is 160 by 40 by 30?', "it's not 160 by 40 by 30", '160 by 40 by 30 by 20', '160 by 160 by 160', '0 by 0 by 0',
    '160 by 40 by 30 degrees', '16 cm by 4 by 30 mm', '6 by 1 1/2 by 1', // in what unit?
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  assert.equal(quickEdits('30 by 50 by 55', block(52, 50, 28)), null, 'two orders fit');
  assert.equal(quickEdits('160 by 40 by 30', withParams({ l: size('Length', 150), w: size('Width', 45) })), null, 'no height');
  assert.equal(quickEdits('160 by 40 by 30', block(150, 45, 28, { l2: size('Total length', 150) })), null, 'two lengths');
  assert.deepEqual(edits('160 by 40 by 30', p, 'mm', ['w']), whole, 'one of them answers the question');
  assert.equal(quickEdits('160 by 40 by 30', p, 'mm', ['al']), null, 'it may be the arm that Claude asked about');
});

test('"the dimensions are 90 by 60 by 30" sets the overall sizes, as "make it" does', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const p = withParams({ l: size('Length', 100), w: size('Width', 65), h: size('Height', 28), sl: size('Slot length', 35), sw: size('Slot width', 5) });
  const lines = quickEdits('make it 90 by 60 by 30', p);
  assert.deepEqual(lines.map((l) => [l.param, l.value]), [['l', 90], ['w', 60], ['h', 30]]);
  const openings = ['the size is', 'the dimensions are', 'the measurements are', 'the overall size is', 'the outside dimensions are', 'make the size', 'make the dimensions', 'change the size to', 'set the dimensions to', 'no, the size should be'];
  for (const opening of openings) {
    for (const sizes of ['90 by 60 by 30', '90 x 60 x 30', '90x60x30 mm']) assert.deepEqual(quickEdits(`${opening} ${sizes}`, p), lines, `${opening} ${sizes}`);
    assert.deepEqual(quickEdits(`${opening} 9 by 6 by 3 cm`, p), quickEdits('make it 9 by 6 by 3 cm', p), `${opening}, in cm`);
  }

  const toClaude = ['the size of the slot is 90 by 60 by 30', 'the slot size is 90 by 60 by 30', 'the inside dimensions are 90 by 60 by 30', 'are the dimensions 90 by 60 by 30', 'the dimensions are 90 by 60 by 30?', "the size isn't 90 by 60 by 30"];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  const slot = quickEdits('the size of the slot is 6 by 40', p) ?? [];
  assert.ok(!slot.some((l) => ['l', 'w', 'h'].includes(l.param)), 'the slot is not the whole part');
  assert.equal(quickEdits('the dimensions are 90 by 60 by 30', withParams({ l: size('Length', 100), w: size('Width', 65) })), null, 'no height');
});

test('"make it 100 by 60 by 30" sets the width, depth and height of a part without a length', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const box = { w: size('Width', 80), d: size('Depth', 50), h: size('Height', 30) };
  const p = withParams({ ...box, sl: size('Slot length', 35), id: size('Inside depth', 46) });
  const edits = (said, part = p, ...more) => quickEdits(said, part, ...more)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  const sizes = (w, d, h, unit = 'mm') => [['w', w, unit], ['d', d, unit], ['h', h, unit]];

  const same = [
    'make it 100 by 60 by 30', 'make it 100 x 60 x 30', '100x60x30', 'make it 100 by 60 by 30 mm', '100mm x 60mm x 30mm', 'the dimensions are 100 by 60 by 30', 'the outside dimensions are 100 x 60 x 30 mm',
    'the part is 100 by 60 by 30', 'no, the size should be 100 by 60 by 30',
  ];
  for (const said of same) assert.deepEqual(edits(said), sizes(100, 60, 30), said);
  assert.deepEqual(edits('make it 10 by 6 by 3 cm'), sizes(10, 6, 3, 'cm'));
  assert.deepEqual(edits('make it 4 by 2 by 1 inches'), sizes(4, 2, 1, 'in'));
  assert.deepEqual(edits('make it 4 by 2 by 1', p, 'in'), sizes(4, 2, 1, 'in'));
  assert.deepEqual(edits('make it 100 by 60 by 30', withParams({ w: size('Overall width', 80), d: size('Overall depth', 50), h: size('Overall height', 30) })), sizes(100, 60, 30));
  assert.deepEqual(edits('make it 30 by 100 by 60', withParams({ w: size('Width', 90), d: size('Depth', 55), h: size('Height', 28) })), [['h', 30, 'mm'], ['w', 100, 'mm'], ['d', 60, 'mm']], 'the one order that fits');

  const toClaude = [
    'the slot is 100 by 60 by 30', 'the inside dimensions are 100 by 60 by 30', 'is it 100 by 60 by 30', 'make it 100 by 60 by 30?', "it's not 100 by 60 by 30", 'make it 100 by 60',
  ];
  for (const said of toClaude) assert.equal(edits(said), null, said);
  const said = 'make it 100 by 60 by 30';
  assert.equal(edits('30 by 50 by 55', withParams({ w: size('Width', 52), d: size('Depth', 50), h: size('Height', 28) })), null, 'two orders fit');
  assert.equal(edits(said, withParams({ ...box, d2: size('Total depth', 50) })), null, 'two depths');
  assert.equal(edits(said, withParams({ w: box.w, d: box.d })), null, 'no height');
  assert.equal(edits(said, withParams({ ...box, l: size('Length', 90) })), null, 'a length as well');
  assert.equal(edits(said, p, 'mm', ['sl']), null, 'it may be the slot that Claude asked about');
  assert.deepEqual(edits(said, withParams({ l: size('Length', 80), w: size('Width', 50), h: size('Height', 30), sd: size('Slot depth', 5) })), [['l', 100, 'mm'], ['w', 60, 'mm'], ['h', 30, 'mm']], 'the depth of a slot is not that of the part');
});

test('"the slot is 6 by 40" sets the width and length of that one thing', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const whole = { l: size('Overall length', 150), w: size('Overall width', 90), h: size('Overall height', 45) };
  // Every size is used by a step, but those named as unused.
  const made = (params, ...unused) => {
    const all = { ...whole, ...params };
    return { ...withParams(all), features: Object.keys(all).filter((name) => !unused.includes(name)).map((name) => ({ id: `step_${name}`, type: 'cylinder', d: name, h: 5 })) };
  };
  const slot = { sl: size('Slot length', 30), sw: size('Slot width', 5) };
  const p = made({ ...slot, pl: size('Pocket length', 25), pw: size('Pocket width', 40) });
  const edits = (said, part = p, ...more) => quickEdits(said, part, ...more)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  const slotIs = (length, width, unit = 'mm') => [['sl', length, unit], ['sw', width, unit]];

  const same = [
    'make the slot 6 by 40 mm', 'the slot is 40 by 6 mm', 'make the slot 6 by 40', 'the slot is 6 x 40 mm', 'the slot should be 6x40', 'the slot is 6 mm by 40', 'can you make the slot 6 by 40 mm',
    'no, the slot is 40 by 6', 'okay, make the slot six by forty millimetres please', 'the slots are 6 by 40', 'make both slots 6 by 40', 'the slot is 6 by 30, no, 40',
  ];
  for (const said of same) assert.deepEqual(edits(said), slotIs(40, 6), said);
  assert.deepEqual(quickEdits('make the slot 6 by 40 mm', p)[1], { param: 'sw', value: 6, unit: 'mm', source: 'said', label: 'Slot width' });
  assert.deepEqual(edits('make the slot 1 by 4 cm'), slotIs(4, 1, 'cm'));
  assert.deepEqual(edits('make the slot 1 by 4', p, 'in'), slotIs(4, 1, 'in'));
  assert.deepEqual(edits('the slot is 1 inch by 20 mm'), [['sl', 1, 'in'], ['sw', 20, 'mm']], 'the larger one, not the larger number');
  assert.deepEqual(edits('the pocket should be 20 by 30'), [['pl', 20, 'mm'], ['pw', 30, 'mm']], 'the length is not the larger one now');
  assert.deepEqual(edits('the pocket should be 30 by 20'), [['pl', 30, 'mm'], ['pw', 20, 'mm']]);
  assert.deepEqual(edits('make it 120 by 80 by 40'), [['l', 120, 'mm'], ['w', 80, 'mm'], ['h', 40, 'mm']]);

  const toClaude = [
    'make the slot 6 by 40 by 3', 'make the slot 6 by 40 mm?', 'is the slot 6 by 40', "the slot isn't 6 by 40", "don't make the slot 6 by 40", 'make a slot 6 by 40', 'make another slot 6 by 40', 'add a 6 by 40 slot',
    'make the slot 6 by 40 at the back', 'make the slot on the left 6 by 40', 'the slot width is 6 by 40', 'the slot is 6 by 40 degrees', 'the slot is 6 by 0', 'the slot and the pocket are 6 by 40', 'the arm is 6 by 40',
  ];
  for (const said of toClaude) assert.equal(edits(said), null, said);
  const said = 'make the slot 6 by 40 mm';
  const unclear = {
    'no length': made({ sw: slot.sw }),
    'two widths': made({ ...slot, s2: size('Slot inner width', 4) }),
    'the 6 may be the depth': made({ sl: slot.sl, sw: size('Slot width', 12), sd: size('Slot depth', 6) }),
    'there may be a right one': made({ a: size('Left slot length', 30), b: size('Left slot width', 5) }),
    'the width changes nothing': made(slot, 'sw'),
  };
  for (const [why, part] of Object.entries(unclear)) assert.equal(edits(said, part), null, why);
  assert.deepEqual(edits(said, made({ ...slot, sd: size('Slot depth', 15) })), slotIs(40, 6), 'neither number is near the depth');
  assert.deepEqual(edits(said, made({ ...slot, s2: size('Slot inner width', 4) }, 's2')), slotIs(40, 6), 'one that is not used is not meant');
});

test('one number for several named sizes sets each of them', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Length', 80), w: size('Width', 40), h: size('Height', 30) });
  const edits = (said, part = p, ...more) => quickEdits(said, part, ...more)?.map((line) => [line.param, line.value, line.unit]) ?? null;
  const each = (names, value, unit = 'mm') => [...names].map((name) => [name, value, unit]);
  const cases = [
    'the width and height are both 50', 'the width and the height are 50 mm', 'the width and the height are 50', 'width and height 50', 'The width and height are both 50 mm.',
    'make the width and height 50', 'make both the width and the height 50', 'set the width and height both to 50', 'the width and height should be 50', 'the width and height should both be 50',
    'can you make the width and height 50', 'okay, the width and height are 50 now', 'no, the width and height are both 50', 'the width and height are 50 each', 'the width and height are fifty', 'I think the width and height are roughly 50',
  ];
  for (const said of cases) assert.deepEqual(edits(said), each('wh', 50), said);
  assert.deepEqual(quickEdits('the width and height are both 50', p), [quickEdit('the width is 50', p), quickEdit('the height is 50', p)]);
  assert.equal(quickEdits('the width and height are both 50', p)[0].source, 'said');
  for (const said of ['make the length and width 100', 'the length and width are 100']) assert.deepEqual(edits(said), each('lw', 100), said);
  for (const said of ['the length, width and height are all 40', 'the length, width, and height are 40', 'length and width and height 40']) assert.deepEqual(edits(said), each('lwh', 40), said);
  assert.deepEqual(edits('the width and height are 2 inches'), each('wh', 2, 'in'));
  assert.deepEqual(edits('the width and height are both 2', p, 'in'), each('wh', 2, 'in'));

  const toClaude = [
    'the width and height are not 50', "the width and height aren't both 50", 'the width and not the height are 50', 'are the width and height both 50', 'the width and height are both 50?', 'is the width and height 50',
    'the width and height are 50 at the bottom', 'the width and height at the bottom are 50', 'the width or height is 50', 'the width and height are 50 or 60', 'the width and height are both 0',
    'the width and depth are both 50', 'set the width and make the height 50',
    'make the width and height 5 mm bigger', 'increase the width and height by 5', 'the width and height are 50 degrees', 'the width and height are both half',
  ];
  for (const said of toClaude) assert.equal(edits(said), null, said);

  const twoWidths = withParams({ a: size('Arm width', 40), b: size('Base width', 40), h: size('Height', 30) });
  assert.equal(edits('the width and height are both 50', twoWidths), null, 'two widths');
  assert.deepEqual(edits('the arm width and the height are both 50', twoWidths), each('ah', 50));

  const base = { bw: size('Base width', 40), w: size('Overall width', 40), h: size('Overall height', 40) };
  assert.deepEqual(edits('the base width and height are 50', withParams(base)), [['bw', 50, 'mm'], ['h', 50, 'mm']]);
  for (const said of ['the base width and height are 50', 'the height and width of the base are 50']) assert.equal(edits(said, withParams({ ...base, bh: size('Base height', 40) })), null, `${said}: of the base or of the part`);

  const others = withParams({ t: size('Wall thickness', 4), d: size('Hole diameter', 6), s: size('Slot depth', 5), a: size('Tilt angle', 30, 'deg'), b: size('Bevel angle', 40, 'deg'), m: size('Hole count', 4, ''), n: size('Rib count', 3, '') });
  assert.deepEqual(edits('the wall thickness and slot depth are 6 mm', others), each('ts', 6));
  assert.deepEqual(edits('the tilt angle and the bevel angle are both 45 degrees', others), each('ab', 45, 'deg'));
  assert.deepEqual(edits('the hole count and the rib count are both 5', others), each('mn', 5, ''));
  assert.deepEqual(edits('the hole radius and slot depth are 4 mm', others), [['d', 8, 'mm'], ['s', 4, 'mm']]);
  for (const said of ['the wall and the hole are 6 mm', 'the slot depth and the hole are 6 mm', 'the tilt angle and the slot depth are 6', 'the hole radius and the hole diameter are 6 mm']) assert.equal(edits(said, others), null, said);
});

test('one number and one kind of size for several things sets each of them', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ t: size('Wall thickness', 3), l: size('Lid thickness', 2), b: size('Base thickness', 5), f: size('Shelf thickness', 3), d: size('Hole diameter', 6), k: size('Knob diameter', 10), sd: size('Slot depth', 5), gd: size('Groove depth', 4), g: size('Groove width', 5) });
  const edits = (said, part = p) => quickEdits(said, part)?.map((line) => [line.param, line.value, line.unit]) ?? null;
  const cases = [
    ['make the lid and the wall 4 mm thick', { l: 4, t: 4 }],
    ['make the wall and the lid 4 mm', { t: 4, l: 4 }],
    ['set the wall and the lid thickness to 4 mm', { t: 4, l: 4 }],
    ['Can you make the lid and the wall 4 mm thick, please.', { l: 4, t: 4 }],
    ['the lid and the walls are both 4 mm thick', { l: 4, t: 4 }],
    ['the lid and the wall are 4 mm thick each', { l: 4, t: 4 }],
    ['make the lid and the wall 4 mm in thickness', { l: 4, t: 4 }],
    ['the lid thickness and the wall are 4 mm', { l: 4, t: 4 }],
    ['make the lid, the wall and the base 4 mm thick', { l: 4, t: 4, b: 4 }],
    ['make the lid, the wall, the base and the shelf 4 mm thick', { l: 4, t: 4, b: 4, f: 4 }],
    ['make the hole and the knob 8 mm', { d: 8, k: 8 }],
    ['set the hole and the knob radius to 4 mm', { d: 8, k: 8 }],
    ['make the slot and the groove 6 mm deep', { sd: 6, gd: 6 }],
    ['the slot and the groove depth are 6 mm', { sd: 6, gd: 6 }],
  ];
  for (const [said, sizes] of cases) assert.deepEqual(edits(said), Object.entries(sizes).map(([name, value]) => [name, value, 'mm']), said);

  const toClaude = [
    'make the lid and the handle 4 mm thick', 'make the lid and the handle 4 mm', 'set the handle and the lid thickness to 4 mm',
    'make the lid and the hole 4 mm thick', 'make the wall and the hole 4 mm', 'the hole and the wall thickness are 4 mm', 'the hole radius and the knob are 5 mm',
    'make the slot and the groove 6 mm', 'make the slot and the groove 6 mm wide', 'the lid and the groove width are 4 mm thick',
    'make the lid and the wall 4 mm thick at the top', 'make the lid and the wall 1 mm thicker', 'make the lid and the wall 4 mm apart', 'make the lid or the wall 4 mm thick',
    'are the lid and the wall 4 mm thick', 'the lid and the wall are 4 mm thick?', 'make a lid and a wall 4 mm thick', 'hide the lid and make the wall 4 mm thick',
  ];
  for (const said of toClaude) assert.equal(edits(said), null, said);

  const three = ['make the lid and the wall 4 mm thick', 'make the wall and the lid 4 mm', 'set the wall and the lid thickness to 4 mm'];
  const twoWalls = withParams({ a: size('Left wall thickness', 3), b: size('Right wall thickness', 3), l: size('Lid thickness', 2) });
  for (const said of three) assert.equal(edits(said, twoWalls), null, `${said}: which wall`);
  assert.deepEqual(edits('make the left wall and the lid 4 mm thick', twoWalls), [['a', 4, 'mm'], ['l', 4, 'mm']]);
  const joined = { lw: size('Lid and wall thickness', 3), b: size('Base thickness', 5) };
  for (const part of [withParams(joined), withParams({ ...joined, t: size('Wall thickness', 3), l: size('Lid thickness', 2) })]) {
    for (const said of ['make the lid and wall and the base 4 mm thick', 'make the lid and wall and the base 4 mm', 'set the base and the lid and wall thickness to 4 mm']) assert.equal(edits(said, part), null, said);
  }
  const plain = withParams({ x: size('Wall', 5), sd: size('Slot depth', 5) });
  assert.deepEqual(edits('the wall and the slot depth are 6 mm', plain), [['x', 6, 'mm'], ['sd', 6, 'mm']], 'a label without a kind');
});

test('sizes given together are all kept, and the longest scales the other guesses', () => {
  const guess = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  for (const said of ['it is 85 long and 30 wide', 'it is 30 wide and 85 long']) {
    const p = withParams({ l: guess('Overall length', 170), w: guess('Overall width', 70), t: guess('Wall thickness', 4) });
    assert.deepEqual(applySizes(p, quickEdits(said, p), 170), ['t'], said);
    assert.deepEqual(Object.values(p.params).map((x) => [x.value, x.source]), [[85, 'said'], [30, 'said'], [2, 'guess']], said);
  }
});

test('a size is also changed at once after a start such as "sorry" or "no wait"', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ l: size('Overall length', 150), t: size('Wall thickness', 3), d: size('Hole diameter', 6) });
  const edit = (said, asked = []) => quickEdits(said, p, 'mm', asked)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  const starts = ['sorry', 'wait', 'no wait', 'no, wait', 'oh wait', 'I mean', 'no I mean', 'No, I mean', 'okay wait', 'wait, wait', 'oh wait, no, sorry, I mean'];
  const sentences = [
    ['the overall length is 170 mm', [['l', 170, 'mm']]],
    ['the wall is 4 mm', [['t', 4, 'mm']]],
    ['make the wall 4 mm', [['t', 4, 'mm']]],
    ['make the hole 8 mm', [['d', 8, 'mm']]],
    ['the wall is 4 mm and the hole is 8 mm', [['t', 4, 'mm'], ['d', 8, 'mm']]],
  ];
  for (const start of starts) {
    for (const gap of [' ', ', ', '... ']) {
      for (const [said, lines] of sentences) assert.deepEqual(edit(`${start}${gap}${said}`), lines, `${start}${gap}${said}`);
    }
  }
  assert.deepEqual(edit('Wait, no, the wall is 4 mm'), [['t', 4, 'mm']], 'what is left starts with "no", as before');
  assert.deepEqual(edit('I mean .25 inches', ['d']), [['d', 0.25, 'in']], 'the point is part of the number');

  for (const said of ['the wall is 3, sorry, 4 mm', 'the wall is 3 mm, no wait, 4 mm', 'sorry, the wall is 3, I mean 4 mm']) assert.deepEqual(edit(said), [['t', 4, 'mm']], said);

  const toClaude = [
    'wait, is the wall 4 mm?', 'wait is the wall 4 mm', 'I mean the wall on the left is 4 mm', 'no holes on this side', 'wait, no holes on this side',
    'sorry', 'no wait', 'I mean the wall', 'wait, add a slot', 'waiting, the wall is 4 mm',
  ];
  for (const said of toClaude) assert.equal(edit(said), null, said);
});

test('several sizes in one sentence are all changed at once, or none is', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 150), w: size('Overall width', 50), h: size('Overall height', 25), t: size('Wall thickness', 4), d: size('Hole diameter', 6), a: size('Tilt angle', 30, 'deg'), bw: size('Base width', 70), bl: size('Base length', 90) });
  const edit = (...args) => quickEdits(...args)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  const mm = (sizes) => Object.entries(sizes).map(([name, value]) => [name, value, 'mm']);
  assert.deepEqual(quickEdits('make the wall 3 mm', p), [quickEdit('make the wall 3 mm', p)]);
  const cases = [
    ["it's 160 mm long, 60 wide and 30 tall", { l: 160, w: 60, h: 30 }],
    ['Okay, it’s 160 mm long, 60 mm wide, and 30 mm tall, please.', { l: 160, w: 60, h: 30 }],
    ['the whole thing is 600 mm long and 200 wide', { l: 600, w: 200 }],
    ['make the wall 3 mm and the hole 8 mm', { t: 3, d: 8 }],
    ['the overall length is 1,200 mm, the wall is two and a half', { l: 1200, t: 2.5 }],
    ['it is a hundred and sixty long and sixty wide', { l: 160, w: 60 }],
    ['make the overall length a hundred and the overall width 60', { l: 100, w: 60 }],
    ['the base is 60 wide and 80 long', { bw: 60, bl: 80 }],
    ['add 5 mm to the overall length and 3 mm to the wall thickness', { l: 155, t: 7 }],
    ['make the wall 1 mm thinner and the hole 2 mm wider', { t: 3, d: 8 }],
    ['reduce the overall length by 5 mm and the overall width to 40', { l: 145, w: 40 }],
    ['reduce the overall length by 5 mm and make the overall width 60', { l: 145, w: 60 }],
  ];
  for (const [said, sizes] of cases) assert.deepEqual(edit(said, p), mm(sizes), said);
  assert.deepEqual(edit('it is 6 inches long, 2 wide and 1 and a half tall', p), [['l', 6, 'in'], ['w', 2, 'in'], ['h', 1.5, 'in']]);
  assert.deepEqual(edit('the whole thing is 2 meters long and 1 wide', p), [['l', 200, 'cm'], ['w', 100, 'cm']]);
  assert.deepEqual(edit('the whole thing is 2 feet long and 1 wide', p), [['l', 24, 'in'], ['w', 12, 'in']]);
  assert.deepEqual(edit('the tilt angle is 45 degrees and the wall is 3', p), [['a', 45, 'deg'], ['t', 3, 'mm']]);

  const toClaude = [
    'make the wall 3 mm and add a slot', "it's 160, 60 and 30", 'the wall is 3 mm and the slot is 8 mm',
    'make the wall 3 mm and the hole 8 mm and add a slot', 'make the wall and the hole 8 mm', 'add a 3 mm wall and an 8 mm hole',
    'the wall is 3 mm and the wall is 4 mm', 'the wall is 3 mm and 4 mm', 'the wall is 3 mm thick and 160 long', // one size twice, or no known one
    'is it 160 mm long and 60 wide', 'the wall is 3 mm and is the hole 8 mm', 'the wall is 3 mm and the hole 8 mm?', 'the wall is not 3 mm and the hole 8 mm',
    'the hole is 8 mm and 5 mm from the edge', 'make the wall 3 mm and the hole half', 'make the wall 3 mm and the hole 80 mm',
    'reduce the wall by 1 mm and the hole diameter 2 mm', 'add 5 mm to the overall length and the overall width 3 mm', // by or to that much
    'it is 6 wide and 1 inch tall', 'it is 6 inches long, the wall is 3 mm and the hole is 8', 'the whole thing is 1 foot 2 inches long and 1 wide', // in what unit
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);

  const said = "it's 160 mm long and 60 wide";
  assert.deepEqual(edit(said, p, 'mm', ['w']), mm({ l: 160, w: 60 }), 'one of them answers the question');
  assert.equal(edit(said, p, 'mm', ['bw']), null, 'it may be what Claude asked about');
});

test('sizes given together are not scaled, and the other guesses are scaled once', () => {
  const size = (value, source = 'guess', unit = 'mm') => ({ label: 'x', value, unit, source });
  const said = (sizes) => Object.entries(sizes).map(([param, value]) => ({ param, value, unit: 'mm', source: 'said' }));
  const give = (sizes, change = {}) => {
    const p = withParams({ w: size(80), l: size(100), t: size(4), a: size(30, 'guess', 'deg'), ...change });
    const scaled = applySizes(p, said(sizes), 100);
    return [scaled, ...Object.values(p.params).map((x) => x.value)];
  };
  assert.deepEqual(give({ w: 90, l: 200 }), [['t'], 90, 200, 8, 30]);
  assert.deepEqual(give({ l: 200, w: 90 }), [['t'], 90, 200, 8, 30], 'the order does not matter');
  assert.deepEqual(give({ l: 200, t: 3 }), [['w'], 160, 200, 3, 30]);
  assert.deepEqual(give({ l: 200, w: 90 }, { w: size(80, 'said') }), [[], 90, 200, 4, 30], 'the scale was known before');
});

test('a fraction word without a unit is not read as a size', () => {
  const p = withParams({ w: { label: 'Overall width', value: 40, unit: 'mm', source: 'guess' }, t: { label: 'Slot', value: 0.5, unit: 'in', source: 'guess' } });
  for (const said of ['half', 'a half', 'a third', 'a quarter', 'two thirds', 'three quarters']) {
    for (const unit of ['mm', 'in']) {
      assert.equal(quickEdit(`make the overall width ${said}`, p, unit), null, said);
      assert.equal(quickEdit(`make the width ${said}`, p, unit), null, said);
      assert.equal(quickEdit(`make it ${said}`, p, unit, ['t']), null, `${said} as an answer`);
    }
  }
  const edit = (...args) => {
    const line = quickEdit(...args);
    return line && [line.param, line.value, line.unit];
  };
  assert.deepEqual(edit('make the overall width half an inch', p), ['w', 0.5, 'in']);
  assert.deepEqual(edit('make it three quarters of an inch', p, 'mm', ['t']), ['t', 0.75, 'in']);
  assert.deepEqual(edit('make the slot 3/8', p, 'in'), ['t', 0.375, 'in']);
  assert.deepEqual(edit('3/8', p, 'in', ['t']), ['t', 0.375, 'in']);
  assert.deepEqual(edit('the width is forty and a half', p), ['w', 40.5, 'mm']);
});

test('a workshop fraction without a unit takes the unit that fits the present size', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ d: size('Hole diameter', 6), w: size('Overall width', 30), t: size('Wall thickness', 2), s: size('Slot depth', 12), a: size('Tilt angle', 30, 'deg') });
  const edit = (...args) => {
    const line = quickEdit(...args);
    return line && [line.param, line.value, line.unit];
  };
  assert.deepEqual(edit('the hole diameter is 3/8', p), ['d', 0.375, 'in']);
  assert.deepEqual(edit('the hole is 3/8', p), ['d', 0.375, 'in']);
  assert.deepEqual(edit('3/8', p, 'mm', ['d']), ['d', 0.375, 'in']);
  assert.deepEqual(edit('the overall width is 1 1/4', p), ['w', 1.25, 'in']);
  assert.deepEqual(edit('the width is one and a quarter', p), ['w', 1.25, 'in']);
  assert.deepEqual(edit('the wall thickness is two and a half', p), ['t', 2.5, 'mm']);
  assert.deepEqual(edit('the hole diameter is 3/8 mm', p), ['d', 0.375, 'mm']);
  assert.deepEqual(edit('the hole diameter is 0.375', p), ['d', 0.375, 'mm']);
  assert.deepEqual(edit('the hole diameter is 1/3', p), ['d', 1 / 3, 'mm'], 'no inch ruler has thirds');
  assert.deepEqual(edit('the tilt angle is 22 1/2', p), ['a', 22.5, 'deg']);
  assert.equal(edit('the slot depth is 2 1/2', p), null, 'neither unit is clearly nearer');

  const typed = (text, name, shownIn = 'mm') => {
    const r = typedSize(text, { size: p.params[name], shownIn });
    return r && [r.value, r.unit];
  };
  assert.deepEqual(typed('3/8', 'd'), [0.375, 'in']);
  assert.deepEqual(typed('1 1/4', 'w'), [1.25, 'in']);
  assert.deepEqual(typed('2 1/2', 't'), [2.5, 'mm']);
  assert.deepEqual(typed('3/8 mm', 'd'), [0.375, 'mm']);
  assert.deepEqual(typed('0.375', 'd'), [0.375, 'mm']);
  assert.deepEqual(typed('-5', 'd'), [-5, 'mm']);
  assert.deepEqual(typed('2 1/2', 't', 'in'), [2.5, 'in']);
  assert.deepEqual(typed('22 1/2', 'a', 'deg'), [22.5, 'deg']);
  assert.equal(typed('2 1/2', 's'), null);
});

test('a question about a size does not change it', () => {
  const p = withParams({ w: { label: 'Overall width', value: 40, unit: 'mm', source: 'guess' }, t: { label: 'Wall thickness', value: 4, unit: 'mm', source: 'guess' } });
  for (const said of ['is the width 40', 'is the wall 5 millimetres', 'Is the overall width 40?', 'are the wall thickness 5', 'does the width measure 40', 'what if the width is 40', 'should the width be 45', 'okay, is the width 45', 'Okay. So, should the wall be 5 mm']) {
    assert.equal(quickEdit(said, p), null, said);
  }
  assert.equal(quickEdit('is it 12.5', p, 'mm', ['w']), null);
  assert.equal(quickEdit('so is it 45 mm', p, 'mm', ['w']), null);
  assert.equal(quickEdit('the width is 45', p).value, 45);
  assert.equal(quickEdit('okay so the width should be 45', p).value, 45);
  assert.equal(quickEdit('should be 45', p, 'mm', ['w']).value, 45);
  assert.equal(quickEdit('it is 42.5', p, 'mm', ['w']).value, 42.5);
});

test('a size changes at once after a word such as "yeah", "right" or "then"', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ t: size('Wall thickness', 4), h: size('Overall height', 40), d: size('Hole diameter', 6) });
  const edit = (said, part = p, ...more) => quickEdits(said, part, 'mm', ...more)?.map((l) => [l.param, l.value]) ?? null;
  const starts = ['yeah', 'Yes,', 'right', 'Right, now', 'alright', 'All right,', 'cool', 'great, now', 'Perfect,', 'Perfect!', 'hey', 'then', 'and then', 'next', 'Okay. Yeah,', 'yeah, right, so', 'great, then'];
  for (const start of starts) {
    for (const rest of ['make the wall 3 mm', 'the wall is 3 mm', 'set the wall to 3 mm', 'can you make the wall 3 mm', 'make the wall 1 mm thinner']) {
      assert.deepEqual(edit(`${start} ${rest}`), [['t', 3]], `${start} ${rest}`);
      assert.equal(quickEdit(`${start} ${rest}`, p)?.value, 3, `${start} ${rest}`);
    }
  }
  assert.deepEqual(edit('yeah make the wall 3 mm and the height 45 mm'), [['t', 3], ['h', 45]]);
  for (const said of ['yeah', 'yeah 3 mm', 'yes is the wall 3 mm', 'then add a 5 mm hole', 'yeah no wall']) assert.equal(edit(said), null, said);

  for (const said of ['right wall 3 mm', 'next hole 5 mm', 'perfect circle 5 mm', 'right cut 5 mm']) assert.equal(edit(said), null, said);
  const sides = withParams({ l: size('Left wall thickness', 4), r: size('Right wall thickness', 4) });
  assert.deepEqual(edit('right wall 3 mm', sides), [['r', 3]]);
  assert.deepEqual(edit('right, make the left wall 3 mm', sides), [['l', 3]]);
  assert.equal(edit('right, make the wall 3 mm', sides), null, 'either wall');
});

test('"yeah" ahead of a size goes to Claude when it answers a question about something else', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ t: size('Wall thickness', 4), h: size('Overall height', 40) });
  const edit = (said, asked, question) => quickEdits(said, p, 'mm', asked, question)?.map((l) => [l.param, l.value]) ?? null;
  for (const said of ['yeah make the wall 3 mm', 'Yes, the wall is 3 mm', 'right, make the wall 3 mm']) {
    assert.equal(edit(said, [], 'Is the lid flat?'), null, said);
    assert.equal(edit(said, ['h'], 'Is it 40 mm high?'), null, said);
    assert.deepEqual(edit(said, ['t'], 'Is the wall 4 mm thick?'), [['t', 3]], said);
    assert.deepEqual(edit(said, ['h'], 'How high is it?'), [['t', 3]], said);
    assert.deepEqual(edit(said, [], ''), [['t', 3]], said);
  }
  for (const said of ['then make the wall 3 mm', 'make the wall 3 mm']) assert.deepEqual(edit(said, [], 'Is the lid flat?'), [['t', 3]], said);
});

// Gives one size of a guessed plate, 170 mm long, and returns the part and the sizes that were scaled along.
function give(name, value, unit = 'mm', change = {}) {
  const guess = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
  const p = withParams({ length: guess(170), width: guess(40), wall: guess(3), tilt: guess(30, 'deg'), holes: guess(4, ''), ...change });
  const old = p.params[name];
  applyLine(p, { param: name, value, unit, source: 'said' });
  const scaled = scaleGuesses(p, name, old, 170);
  return { scaled, params: p.params, values: Object.values(p.params).map((x) => x.value) };
}

test('a size used only in the second outline of a step counts as used, and is scaled and renamed there', () => {
  const guess = (value) => ({ label: 'x', value, unit: 'mm', source: 'guess' });
  const p = withParams({ length: guess(100), tip: guess(14) });
  const within = { axis: '+Z', at: [5, 0, 0], shape: { kind: 'rect', w: 'length', h: 'tip' } };
  const feature = { id: 'arm', type: 'extrude', axis: '+Y', depth: 30, shape: { kind: 'rect', w: 'length', h: 20 }, within };
  assert.equal(applyLine(p, { feature }).changed, true);
  assert.deepEqual(p.features[0].within, within);
  assert.deepEqual([...paramsUsed(p.features[0], p)].sort(), ['length', 'tip']);
  assert.deepEqual(openGuesses(p).map(([name]) => name), ['length', 'tip']);
  assert.deepEqual(dropGuesses(p, ['tip']), []);
  assert.equal(applyLine(p, { remove: 'tip' }).kind, 'error');
  const names = { sizes: new Map([['tip', 'tip_2']]) };
  assert.equal(lineForPiece({ feature }, { steps: ['arm'], shared: [] }, p, names).line.feature.within.shape.h, 'tip_2');
  const old = clone(p.params.length);
  Object.assign(p.params.length, { value: 200, source: 'said' });
  scaleGuesses(p, 'length', old, 100);
  assert.equal(p.params.tip.value, 28);
  assert.deepEqual(p.features[0].within.at, [10, 0, 0]);
});

test('the first real length scales the other guessed lengths, not counts and angles', () => {
  const { scaled, params, values } = give('length', 85);
  assert.deepEqual(scaled, ['width', 'wall']);
  assert.deepEqual(values, [85, 20, 1.5, 30, 4]);
  assert.deepEqual([params.width.source, params.wall.source], ['guess', 'guess']);
});

test('inches and millimetres mix when the guesses are scaled', () => {
  const { params, values } = give('length', 3.346457, 'in', { width: { label: 'x', value: 1.5, unit: 'in', source: 'guess' } });
  assert.deepEqual(values, [3.346457, 0.75, 1.5, 30, 4]);
  assert.equal(params.width.unit, 'in');
});

test('nothing is scaled by a second real size, a thin wall, or a size that was no guess', () => {
  const real = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'ruler' });
  assert.deepEqual(give('length', 85, 'mm', { width: real(40) }).values, [85, 40, 3, 30, 4]);
  assert.deepEqual(give('wall', 6).values, [170, 40, 6, 30, 4]);
  assert.deepEqual(give('length', 85, 'mm', { length: real(170) }).values, [85, 40, 3, 30, 4]);
  assert.deepEqual(give('tilt', 60, 'deg').values, [170, 40, 3, 60, 4]);
  assert.deepEqual(give('length', 0).values, [0, 40, 3, 30, 4]);
  assert.deepEqual(give('length', 170).scaled, []);
  assert.deepEqual(give('length', 85, 'mm', { holes: real(4, '') }).values, [85, 20, 1.5, 30, 4], 'a known count says nothing about the scale');
});

// The steps and joints of a guessed part after its length went from 170 to 85.
function halved(features, joints = [], keepSteps = undefined) {
  const guess = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
  const p = { ...withParams({ length: guess(170), a: guess(40), b: guess(3), tilt: guess(30, 'deg'), holes: guess(4, '') }), features, joints };
  const old = p.params.length;
  applyLine(p, { param: 'length', value: 85, unit: 'mm', source: 'said' });
  scaleGuesses(p, 'length', old, 170, new Set(), keepSteps);
  return p;
}

test('the first real length scales the plain lengths in steps and joints, not counts and angles', () => {
  const steps = (k) => [
    { id: 'body2', type: 'extrude', group: 'top', axis: '+Z', at: [[2 * k, 0, -4 * k], ['length*0.4', 0, 0]], depth: 6 * k, both: true, round: { r: 2 * k, edges: { near: [2 * k, 4 * k, 6 * k] } }, hollow: { t: 2 * k, open: ['+Z'] },
      shape: { kind: 'path', start: [0, 0, 2 * k], to: [[8 * k, 0, 1 * k], { arc: [8 * k, 6 * k], via: [9 * k, 3 * k] }, { curve: [[4 * k, 7 * k], [0, 6 * k]], smooth: true }], angle: 20, c: [2 * k, 2 * k],
        holes: [{ kind: 'polygon', sides: 6, af: 4 * k }, { kind: 'gear', teeth: 12, module: 1 * k, pressure: 20 }, { kind: 'slot', len: 8 * k, w: 2 * k }], band: { w: 2 * k, inset: 1 * k } },
      rot: { axis: 'Z', deg: 30, about: [2 * k, 0, 0] },
      repeat: [{ linear: { count: 3, step: [20 * k, 0, 0], centered: true } }, { circle: { count: 6, axis: 'Z', center: [4 * k, 0, 0], angle: 360 } }, { mirror: 'X' }] },
    { id: 'bore', type: 'hole', at: [0, 0, 6 * k], d: 4 * k, depth: 'through', thread: 'M6', cbore: { d: 8 * k, depth: 2 * k }, csink: { d: 8 * k, angle: 90 } },
    { id: 'coil', type: 'spring', d: 8 * k, wire: 1 * k, h: 10 * k, turns: 6 },
    { id: 'pipe', type: 'tube', d: 6 * k, wall: 1 * k, bend: 5 * k, path: [[0, 0, 0], [0, 0, 30 * k]] },
    { id: 'knob', type: 'revolve', profile: [[0, 0], [6 * k, 0], [6 * k, 4 * k]], angle: 180 },
    { id: 'cone', type: 'cylinder', d: 6 * k, d2: 4 * k, h: 8 * k, round: 1 * k, off: true },
    { id: 'taper', type: 'loft', sections: [{ h: 0, shape: { kind: 'circle', d: 8 * k } }, { h: 6 * k, shape: { kind: 'circle', d: 4 * k } }] },
    { id: 'spout', type: 'sweep', path: [[0, 0, 0], [0, 0, 30 * k], [20 * k, 0, 40 * k]], sections: [{ t: 0, shape: { kind: 'circle', d: 8 * k } }, { t: 0.5, shape: { kind: 'circle', d: 6 * k } }, { t: 1, shape: { kind: 'circle', d: 4 * k } }] },
    { id: 'soft', type: 'fillet', r: 2 * k, edges: [{ x: 4 * k, y: 2 * k }, { z: 6 * k, dir: 'X' }, { d: 4 * k, kind: 'circle' }, { face: '+Z' }] },
    { id: 'walls', type: 'shell', t: 2 * k, open: ['-Z'] },
  ];
  const joints = (k) => [
    { id: 'pivot', group: 'top', axis: '-Y', at: ['-length*0.4', 0, 8 * k], min: 0, max: 180, now: 20 },
    { id: 'push', type: 'slide', group: 'pusher', axis: '+X', min: 0, max: 30 * k, now: 10 * k },
  ];
  const p = halved(steps(1), joints(1));
  assert.deepEqual(p.features, steps(0.5));
  assert.deepEqual(p.joints, joints(0.5));

  const kept = halved(steps(1), joints(1), new Set(['coil', 'pivot']));
  assert.deepEqual(kept.features[2], steps(1)[2], 'the same answer sent it, knowing the new scale');
  assert.deepEqual(kept.joints[0], joints(1)[0]);
  assert.deepEqual(kept.features[3], steps(0.5)[3]);
});

test('in an expression only numbers that are lengths are scaled', () => {
  const want = {
    'length/2-7': 'length/2-3.5',
    '(a+b)/4-0.5': '(a+b)/4-0.25',
    'length*0.4': 'length*0.4',
    '-length/2 + 8': '-length/2 + 4',
    '-7': '-3.5',
    '(10+4)/2': '(5+2)/2',
    '(a-4)*0.5': '(a-2)*0.5',
    'length*(1-0.4)': 'length*(1-0.4)',
    'a*(holes-1)/2+3': 'a*(holes-1)/2+1.5',
    '20*(holes-1)': '20*(holes-1)',
    'min(a/2, 6)': 'min(a/2, 3)',
    'max(b*2,abs(-5))': 'max(b*2,abs(-2.5))',
    'a*sin(30+tilt)+2': 'a*sin(30+tilt)+1',
    'cos(45)*(a+6)-tan(5)': 'cos(45)*(a+3)-tan(5)',
    'a-(b-(4+2*b))': 'a-(b-(2+2*b))',
    'a+(2': 'a+(2',
    'a 5': 'a 5',
  };
  const at = halved([{ id: 'x', type: 'sphere', d: 1, at: Object.keys(want) }]).features[0].at;
  assert.deepEqual(at, Object.values(want));
});

test('the first real length scales the widths of an egg shape', () => {
  const p = withParams({ length: { label: 'x', value: 20, unit: 'mm', source: 'guess' } });
  applyLine(p, { feature: { id: 'egg', type: 'sphere', size: ['length', 14, 'length+4'] } });
  const old = p.params.length;
  applyLine(p, { param: 'length', value: 40, unit: 'mm', source: 'said' });
  scaleGuesses(p, 'length', old, 24);
  assert.deepEqual(p.features[0].size, ['length', 28, 'length+8']);
});

test('slides are scaled along with the guesses, hinges are not', () => {
  const guess = (value) => ({ label: 'x', value, unit: 'mm', source: 'guess' });
  const slide = { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '+X', min: -5, max: 30, now: 10 };
  const hinge = { id: 'lid_hinge', group: 'lid', axis: '-Y', at: [0, 0, 0], min: 0, max: 90, now: 45 };
  const lengthIs = (value, ...keep) => {
    const p = { ...withParams({ length: guess(80), wall: guess(2) }), joints: clone([slide, hinge]) };
    const old = p.params.length;
    applyLine(p, { param: 'length', value, unit: 'mm', source: 'said' });
    return { scaled: scaleGuesses(p, 'length', old, 80, ...keep), joints: p.joints };
  };
  assert.deepEqual(lengthIs(160), { scaled: ['wall'], joints: [{ ...slide, min: -10, max: 60, now: 20 }, hinge] });
  assert.deepEqual(lengthIs(100.001).joints[0], { ...slide, min: -6.25, max: 37.5, now: 12.5 }, 'rounded to 3 decimals');
  assert.deepEqual(lengthIs(80), { scaled: [], joints: [slide, hinge] });
  assert.deepEqual(lengthIs(160, new Set(), new Set(['drawer_slide'])), { scaled: ['wall'], joints: [slide, hinge] }, 'just sent by Claude');
  assert.deepEqual(lengthIs(160, new Set(['drawer_slide'])).joints[0].max, 60, 'a size with the same name does not count');
});

test('the room a file needs on the printer is told in the unit on screen', () => {
  const box = [[-10, 5, 2], [300, 245, 47]];
  assert.equal(roomSaid(box, 'mm'), 'It needs 310 × 240 mm on the printer and is 45 mm high.');
  assert.equal(roomSaid(box, 'in'), 'It needs 12.205 × 9.449 in on the printer and is 1.772 in high.');
  assert.equal(roomSaid([[0, 0, 0], [38.1, 50.8, 9.525]], 'in', 'lid.stl'), 'lid.stl needs 1 1/2 × 2 in on the printer and is 3/8 in high.');
});

test('display', () => {
  assert.equal(formatSize(0.375, 'in'), '3/8 in');
  assert.equal(formatSize(1.5, 'in'), '1 1/2 in');
  assert.equal(formatSize(2, 'in'), '2 in');
  assert.equal(formatSize(0.123, 'in'), '0.123 in');
  assert.equal(formatSize(12.5, 'mm'), '12.5 mm');
});

test('a bare number answers the size Claude just asked for', () => {
  const part = emptyPart();
  applyLine(part, { param: 'hole_d', value: 7, unit: 'mm', source: 'guess', label: 'Hole diameter' });
  assert.equal(quickEdit('eight millimeters', part, 'mm', ['hole_d']).value, 8);
  assert.equal(quickEdit("it's 5/16 of an inch", part, 'mm', ['hole_d']).value, 0.3125);
  assert.equal(quickEdit("it's 5/16 of the inch", part, 'mm', ['hole_d']), null, 'extra words go to Claude');
  assert.deepEqual([quickEdit('5/16 inch', part, 'mm', ['hole_d'])].map((l) => [l.value, l.unit])[0], [0.3125, 'in']);
  assert.equal(quickEdit('60 mm', part, 'mm', ['hole_d']), null, 'too far from the estimate to be this hole');
  assert.equal(quickEdit('8 mm', part, 'mm', ['hole_d', 'width']), null);
  assert.equal(quickEdit('8 mm', part), null);
});

test('a few words around the size Claude just asked for do not send it to Claude', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 150), d: size('Hole diameter', 8), a: size('Tilt angle', 150, 'deg') });
  const answers = [
    ["I think it's 160", 160],
    ["no, it's 170", 170],
    ['No, no, 170.', 170],
    ['just over six inches', 6, 'in'],
    ["it's just under 6 inches", 6, 'in'],
    ['160 millimeters from end to end', 160],
    ['160 end to end', 160],
    ['looks like 160', 160],
    ["it looks like it's 160", 160],
    ['it comes to 160', 160],
    ['yeah, I’d say roughly 160 or so', 160],
    ['yes, around a hundred and sixty', 160],
    ['maybe 16 cm edge to edge', 16, 'cm'],
    ['160 mm from edge to edge', 160],
    ["it's 160 across", 160],
    ['160 mm in total', 160],
    ["it's 160 in total", 160],
    ['160 on the ruler', 160],
    ['it should be around 160', 160],
  ];
  for (const [said, value, unit = 'mm'] of answers) {
    assert.deepEqual(quickEdit(said, p, 'mm', ['l']), { param: 'l', value, unit, source: 'said', label: 'Overall length' }, said);
    assert.equal(quickEdit(said, p), null, `${said}, with nothing asked for`);
    assert.equal(quickEdit(said, p, 'mm', ['l', 'd']), null, `${said}, with two sizes asked for`);
    assert.equal(quickEdit(said, p, 'mm', ['d']), null, `${said}, too far from the present size`);
  }
  const toClaude = ['no, the hole is 170', "it's 160 without the handle", "it's not 160", 'no, not 160', "no, it isn't 160", "I don't think it's 160", "it's no 160", 'maybe 160 or 170', 'I think 160 by 40',
    'yeah, is it 160', 'I think it is 160?', 'maybe is it 160', 'around half', 'a third in total', '5 feet 6 in total', 'over 160', '160 from the end', 'I think 160 degrees', 'no, 10 longer'];
  for (const said of toClaude) assert.equal(quickEdit(said, p, 'mm', ['l']), null, said);
  assert.equal(quickEdit('I think 160 mm', p, 'mm', ['a']), null, 'a length is no angle');
});

test('a size that is named with a word of doubt changes at once, as it does with "about"', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 150), w: size('Overall width', 50), h: size('Overall height', 30), bl: size('Base length', 70), bw: size('Base width', 45), d: size('Hole diameter', 6), a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, '') });
  const edits = (said, asked = []) => quickEdits(said, p, 'mm', asked)?.map((x) => [x.param, x.value, x.unit]) ?? null;
  const length = ['the length is about 165', 'the length is roughly 165 mm', 'The length is around 165 mm.', 'the length is approximately 165', 'the length is maybe 165 mm', 'the length is probably 165', 'the length is somewhere around 165 mm',
    'I think the length is 165', 'I think the length is 165 mm', 'I’d say the length is 165 mm', "I'd say the length is roughly 165 mm or so", 'I guess the length is 165', 'Okay, so I think the length is 165', 'no, I think the length is 165', 'the length, I think, is 165 mm',
    'the length is 165 mm or so', 'the length is 165, I think', 'the length is 165 or so, probably', 'the length is probably about 165', 'the length is roughly one sixty five', 'I think the length should be 165 mm',
    "it's roughly 165 mm long", "it's 165 mm long or so", "I think it's 165 mm long", "it's 165 mm or so long", 'make the length roughly 165 mm', 'make it maybe 165 mm long'];
  for (const said of length) assert.deepEqual(edits(said), [['l', 165, 'mm']], said);
  for (const said of ['the hole diameter is roughly 8 mm', 'I think the hole is 8 mm', 'the hole is 8 mm in diameter or so', 'the hole is probably 8 mm across', 'I think the hole has a radius of 4 mm']) assert.deepEqual(edits(said), [['d', 8, 'mm']], said);
  for (const said of ['the tilt is roughly 45 degrees', 'I think the tilt angle is 45', 'the tilt angle is 45 degrees or so', 'the tilt is around 45 degrees']) assert.deepEqual(edits(said), [['a', 45, 'deg']], said);
  assert.deepEqual(edits("I think it's 160 long, roughly 60 wide and 35 or so tall"), [['l', 160, 'mm'], ['w', 60, 'mm'], ['h', 35, 'mm']]);
  assert.deepEqual(edits('the base is 60 wide and roughly 80 long'), [['bw', 60, 'mm'], ['bl', 80, 'mm']], 'both are about the base');
  assert.deepEqual(edits("it's roughly 160 by 60 by 35"), edits("it's about 160 by 60 by 35"));

  const toClaude = [...['almost', 'nearly', 'just under', 'just over', 'at least', 'at most'].flatMap((t) => [`the length is ${t} 165 mm`, `I think the length is ${t} 165 mm`, `it's ${t} 165 mm long or so`]),
    'the length is between 160 and 165 mm', 'I think the length is between 160 and 165', 'the length is roughly between 160 and 165 mm',
    'is the length roughly 165', 'is the length 165 or so', 'is the length maybe 165', 'the length is roughly 165?', 'I think the length is 165?', 'maybe is the length 165', 'should the length be around 165',
    "I don't think the length is 165", 'I think the length is not 165', "the length isn't roughly 165", 'the length is 165, maybe 170', 'the length is 165 or maybe 170',
    'maybe make the length 165', 'I think a 5 mm hole', 'maybe just go with 165 for the length', 'go with 165 for the length, I think', 'the wall around the hole is 3 mm',
    "I think it's 10 mm too long", 'make it 10 mm longer or so', 'maybe two more ribs', 'I think 165'];
  for (const said of toClaude) assert.equal(edits(said), null, said);
  assert.equal(edits("I think it's 55 mm wide", ['bw']), null, 'it may be what Claude asked about');
});

test('a size changes at once by an amount with a rough word before it, just as without that word', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ l: size('Overall length', 160), w: size('Overall width', 50), h: size('Overall height', 30), t: size('Wall thickness', 2), d: size('Hole diameter', 6), a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, '') });
  const edits = (said) => quickEdits(said, p)?.map((x) => [x.param, x.value]) ?? null;
  const sentences = [
    ['make it # 5 mm taller', [['h', 35]]],
    ['make it # 5 mm wider', [['w', 55]]],
    ['make the wall # 1 mm thicker', [['t', 3]]],
    ['the wall should be # 1 mm thicker', [['t', 3]]],
    ['make the hole # 2 mm bigger', [['d', 8]]],
    ['make it # 10 percent taller', [['h', 33]]],
    ['make it # twice as tall', [['h', 60]]],
    ['make it # half as long', [['l', 80]]],
    ['make the wall # a third thicker', [['t', 2.666667]]],
    ['make it # 5 mm less wide', [['w', 45]]],
    ['make the wall thicker by # 1 mm', [['t', 3]]],
    ['increase the width by # 5 mm', [['w', 55]]],
    ['take # 5 mm off the length', [['l', 155]]],
    ['Can you make the tilt angle # 5 degrees bigger please', [['a', 35]]],
    ['make it # 5 mm taller and # 10 mm longer', [['h', 35], ['l', 170]]],
  ];
  for (const [sentence, lines] of sentences) {
    const plain = sentence.replaceAll('# ', '');
    assert.deepEqual(edits(plain), lines, plain);
    for (const rough of ['about', 'around', 'roughly', 'approximately', 'maybe', 'like']) {
      const said = sentence.replaceAll('#', rough);
      assert.deepEqual(quickEdits(said, p), quickEdits(plain, p), said);
    }
  }

  assert.deepEqual(edits('make it maybe about 5 mm taller'), [['h', 35]]);

  const toClaude = ['make it about 5 mm taller?', 'is it about 5 mm taller', 'should the wall be about 1 mm thicker', 'can you make it about twice as tall?', 'how about 5 mm taller', 'what about 10 percent taller',
    "I think it's 10 mm too long", "I think it's about 10 mm too long", 'I think 10 percent longer', 'the wall should be probably 1 mm thicker', 'maybe make it 5 mm taller', 'maybe make it about 5 mm taller',
    'make it about 5 or 6 mm taller', 'make it 5 or maybe 6 mm taller', 'make it about 5 to 6 mm taller', 'make it between about 5 and 6 mm taller',
    'make it more like 10 mm longer', 'make it closer to 10 mm longer', 'increase the wall by almost 1 mm', "don't make it about 5 mm taller", 'the wall is about twice as thick', 'make it about 5 mm thicker', 'make it about 5 mm taller instead', 'maybe two more ribs'];
  for (const said of toClaude) assert.equal(edits(said), null, said);
  assert.deepEqual(edits('the length is more like 170 and the wall is probably 3 mm'), [['l', 170], ['t', 3]], 'a size itself is read as before');
});

test('a guessed size is corrected at once with "more like", "closer to", "try" and "we want"', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 160), w: size('Overall width', 45), t: size('Wall thickness', 2.5), d: size('Hole diameter', 6), a: size('Tilt angle', 30, 'deg') });
  const [about] = quickEdits('the length is about 170', p);
  const length = ['the length is more like 170', "it's more like 170 long", 'It’s more like 170 mm long.', 'the length is closer to 170 mm', 'I think the length is more like 170', 'no, the length is more like 170', 'make the length more like 170', 'the length is more like one seventy',
    'try 170 for the length', "let's try 170 for the length", 'Okay, let’s try 170 mm for the length.', 'can you try 170 for the length', 'try 170 for the length instead', 'we want 170 for the length', 'I want 170 for the length', "we'd like 170 for the length", 'we want more like 170 for the length'];
  for (const said of length) assert.deepEqual(quickEdits(said, p), [about], said);
  const edits = (said, asked = []) => quickEdits(said, p, 'mm', asked)?.map((x) => [x.param, x.value, x.unit]) ?? null;
  assert.deepEqual(edits('the wall is closer to 3 mm'), [['t', 3, 'mm']]);
  assert.deepEqual(edits('try 3 mm for the wall'), [['t', 3, 'mm']]);
  assert.deepEqual(edits('the tilt is more like 45 degrees'), [['a', 45, 'deg']]);
  assert.deepEqual(edits('the length is more like 170 and the width is closer to 50'), [['l', 170, 'mm'], ['w', 50, 'mm']]);
  assert.deepEqual(edits('try 170 for the length and 50 for the width'), [['l', 170, 'mm'], ['w', 50, 'mm']]);
  assert.deepEqual(edits("it's more like 170", ['l']), [['l', 170, 'mm']], 'the answer to a question');
  assert.deepEqual(edits('I think I want the length 170'), [['l', 170, 'mm']]);

  const toClaude = ['the hole is closer to the edge', 'move it closer to 20 mm from the end', 'it looks more like a 170 mm bracket', 'is it more like 170?', 'is it more like 170', 'the length is not more like 170',
    "it's more like 170", 'the hole is closer to 5 mm from the edge', 'the hole is closer to one side', 'the length is closer to 170 than 160', 'the length is more like 170 or 180', 'make the length a bit closer to 170', 'the length is more than 170',
    'maybe try 170 for the length', 'maybe we want 170 for the length', "we don't want 170 for the length", 'do we want 170 for the length', 'what if we try 170 for the length', 'try 170 for the length?', 'we want two for the lid', 'try 3 for the wall', 'try 3 mm for a wall', 'we want 3 mm screws for the lid'];
  for (const said of toClaude) assert.equal(edits(said), null, said);
  for (const said of ['is it more like 170?', 'the length is not more like 170', 'move it closer to 170 mm from the end']) assert.equal(edits(said, ['l']), null, `${said}, with the length asked for`);
});

test('a size said with the filler "like" changes at once, as it does with "maybe"', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const bracket = withParams({ l: size('Overall length', 100), w: size('Overall width', 45), t: size('Wall thickness', 2), d: size('Hole diameter', 5), a: size('Tilt angle', 30, 'deg') });
  const planter = withParams({ h: size('Overall height', 90), r: size('Rim width', 8), f: size('Floor thickness', 4) });
  const edits = (said, p = bracket, asked = []) => quickEdits(said, p, 'mm', asked)?.map((x) => [x.param, x.value, x.unit]) ?? null;
  for (const said of ['the wall is like 3 mm', 'make the wall like 3 mm', 'make the wall like 3 mm thick', 'The wall is, like, 3 mm.', "the wall's like 3 mm", 'the wall is like 3', 'the wall is like maybe 3 mm', 'the wall is maybe like 3 mm',
    'the wall is like about 3 mm', 'the wall is like roughly 3 mm', 'I think the wall is like 3 mm', 'the wall should be like 3 mm', 'can you make the wall like 3 mm', 'the wall is like three millimeters']) assert.deepEqual(edits(said), [['t', 3, 'mm']], said);
  for (const said of ['the length is, like, 120 mm', 'the length is like 120 mm', 'it is like 120 mm long', "it's like 120 mm long", "it's, like, 120 mm long", 'make it like 120 mm long']) assert.deepEqual(edits(said), [['l', 120, 'mm']], said);
  assert.deepEqual(edits('the hole is like 6 mm'), [['d', 6, 'mm']]);
  assert.deepEqual(edits('make the wall like 1 mm thicker'), [['t', 3, 'mm']], 'an amount is read as without the word');
  assert.deepEqual(edits('the tilt is like 45 degrees'), [['a', 45, 'deg']]);
  assert.deepEqual(edits('the length is like 12 cm'), edits('the length is maybe 12 cm'));
  assert.deepEqual(edits('the wall is like an eighth of an inch'), edits('the wall is about an eighth of an inch'));
  assert.deepEqual(edits("it's like 120 long and like 50 wide"), [['l', 120, 'mm'], ['w', 50, 'mm']]);
  assert.deepEqual(edits('the rim width is like 10 mm', planter), [['r', 10, 'mm']]);
  assert.deepEqual(edits('make the floor like 5 mm thick', planter), [['f', 5, 'mm']]);
  assert.deepEqual(edits("I'd like 3 mm for the wall"), [['t', 3, 'mm']], 'a wish is read as before');

  const toClaude = ['the wall is like the lid', 'make the wall like the lid', 'it looks like a 3 mm bracket', "it's like a 3 mm bracket", 'the wall looks like 3 mm', 'is it like 3 mm?', 'is it like 3 mm', 'is the wall like 3 mm', 'the wall is like 3 mm?',
    'the wall is not like 3 mm', "the wall isn't like 3 mm", 'I like 3 mm for the wall', "I don't like 3 mm for the wall", 'the wall is like 3 or 4 mm', 'the hole is like 6 mm from the edge', 'maybe make the wall like 3 mm', 'make it like 2 brackets'];
  for (const said of toClaude) assert.equal(edits(said), null, said);
  for (const said of ['is it like 3 mm?', 'it looks like a 3 mm bracket', 'the wall is like the lid']) assert.equal(edits(said, bracket, ['t']), null, `${said}, with the wall asked for`);
});

test('a size read off a ruler answers Claude in everyday words', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
  const p = withParams({ length: size('Overall length', 100), d: size('Hole diameter', 50) });
  const answers = ["that's 45 mm", 'that’s 45 mm', "that's about 45 mm", 'that would be 45 mm', 'this one is 45 mm', 'I get 45 mm', "I'm reading 45 mm", 'I measured 45 mm', 'it says 45 mm', 'the ruler says 45 mm', 'somewhere around 45 mm', '45 mm I think',
    "No, that one's 45 mm", 'okay, so this one measures 45', "I think that's 45", "the ruler says it's 45 mm", 'my calipers read 45 mm', "we've got 45 mm", "I measured it, it's 45 mm", "it'd be close to 45 mm", '45 mm across, I guess', '45 on the tape measure'];
  const given = { param: 'length', value: 45, unit: 'mm', source: 'said', label: 'Overall length' };
  for (const said of answers) {
    assert.deepEqual(quickEdits(said, p, 'mm', ['length']), [given], said);
    assert.equal(quickEdits(said, p), null, `${said}, with nothing asked for`);
    assert.equal(quickEdits(said, p, 'mm', ['length', 'd']), null, `${said}, with two sizes asked for`);
  }
  assert.deepEqual(quickEdits('the ruler says 45 mm for the hole', p, 'mm', ['length'])?.map((l) => [l.param, l.value]), [['d', 45]], 'it names another size than the one asked for');
  const toClaude = ["that's 45 mm from the edge", 'I measured 45 mm to the hole', 'the other one is 45 mm', 'I get 45 mm without the lid',
    "that's 45 mm?", 'is that 45 mm', 'is this one 45 mm', 'would that be 45 mm', 'do I get 45 mm', 'am I reading 45 mm',
    'between 44 and 45', "that's between 44 and 45 mm", 'somewhere between 44 and 45 mm', 'this one is 44 or 45 mm', 'I measured 44 and 45 mm',
    "that's not 45 mm", "that's no 45 mm", 'this one is not 45 mm', "that isn't 45 mm", "the ruler doesn't say 45 mm", "I don't think that's 45 mm", 'not 45 mm I think'];
  for (const said of toClaude) assert.equal(quickEdits(said, p, 'mm', ['length']), null, said);
});

test('a measurement that names its size changes it at once', () => {
  const sizes = (all) => withParams(Object.fromEntries(Object.entries(all).map(([name, [label, value, unit = 'mm']]) => [name, { label, value, unit, source: 'guess' }])));
  const box = sizes({ l: ['Overall length', 150], w: ['Overall width', 60], h: ['Overall height', 40], t: ['Wall thickness', 2] });
  const table = sizes({ l: ['Table length', 120, 'cm'], leg: ['Leg height', 70, 'cm'], top: ['Top thickness', 3, 'cm'] });
  const hook = sizes({ d: ['Hole diameter', 5], arm: ['Arm length', 45], tilt: ['Tilt angle', 30, 'deg'], n: ['Rib count', 3, ''] });
  const cases = [
    [box, 'the width is 58', "I measured the width, it's 58", 'I measured the width and it was 58', 'I measured the width at 58', 'the width came out at 58', 'um, the width came out at about 58', "I've just measured the width, it's 58", 'it says 58 for the width', 'I think I measured 58 for the width'],
    [box, 'the length is 158', "I measured the length and it's 158", 'I measured 158 for the length', 'I get 158 for the length', "we're getting about 158 for the length", 'no, I get 158 for the length', 'the ruler says 158 long', "according to the ruler it's 158 long", 'according to my tape measure the length is 158'],
    [box, 'the length is 158 mm', "I just measured it and it's 158 mm long", "I measured it, it's 158 mm long", "I measured and it's 158 mm long"],
    [box, 'the wall is 2.4', 'the calipers say the wall is 2.4', "my calipers say the wall's 2.4", 'the caliper says 2.4 for the wall', 'I measured the wall, it is 2.4 thick'],
    [table, 'the leg height is 72 cm', "I measured the leg height, it's 72 cm", 'the tape says 72 cm for the leg height', 'I get 72 cm for the height of the leg'],
    [hook, 'the hole diameter is 5.5', 'the calipers say 5.5 for the hole diameter', 'the hole diameter came out at 5.5'],
    [hook, 'the arm is 48 mm long', "I measured the arm, it's 48 mm long", 'the ruler says the arm is 48 mm long'],
    [hook, 'the tilt is 32 degrees', 'I measured 32 degrees for the tilt'],
  ];
  for (const [p, plain, ...all] of cases) {
    const lines = quickEdits(plain, p);
    assert.equal(lines?.length, 1, plain);
    for (const said of all) assert.deepEqual(quickEdits(said, p), lines, said);
  }
  assert.deepEqual(quickEdits("I measured the width, it's 58", box), [{ param: 'w', value: 58, unit: 'mm', source: 'said', label: 'Overall width' }]);
  assert.equal(quickEdits("I measured the width, it's 2 1/4", box, 'in')?.[0].unit, 'in');
  assert.equal(quickEdits('I get 158 for the length', box, 'mm', ['w'])?.[0].param, 'l', 'Claude asked for another size');

  const toClaude = ['that measures 158', 'I measured 158', "I measured it, it's 158", 'the ruler says 158', 'it came out at 158', "the ruler says that's 158 long",
    "did I measure the width, it's 58", "I measured the width, it's 58?", 'do the calipers say the wall is 2.4', 'is it 58 for the width',
    "I measured the width, it's not 58", "I measured the width, it isn't 58", "the calipers don't say the wall is 2.4", "the calipers say the wall isn't 2.4", "I didn't get 158 for the length", 'the width never came out at 58',
    'I measured the width, it is 58 or 60', 'I get 158 for the length and 58 for the width', 'I measured between 57 and 58 for the width',
    "I measured the width, it's half", 'the calipers say the wall is 2 mm too thick', 'the calipers say the wall is 2.4 at the back', "I measured the phone, it's 58 wide", "we've got two for the wall", 'I get 2.4 for a wall'];
  for (const said of toClaude) assert.equal(quickEdits(said, box), null, said);
  const drawer = sizes({ a: ['Left arm length', 45], b: ['Right arm length', 45] });
  for (const said of ["I measured the arm length, it's 48", 'I get 48 for the arm length', 'the arm length came out at 48']) assert.equal(quickEdits(said, drawer), null, `${said}, with two that fit`);
});

test('filler is told apart from talk', () => {
  for (const t of ['Um', 'Umm...', 'Okay so', 'There you go.', 'Oh, well, right', 'YEAH!', 'Hmm, ok. There you go']) assert.equal(onlyFiller(t), true, t);
  for (const t of ['okay make it longer', 'right side', '', '...', 'so 5', 'there you', 'yes', 'no']) assert.equal(onlyFiller(t), false, t);
});

test('words said while thinking are filler only when nothing else is said', () => {
  for (const t of ['And', 'But...', 'Then', 'Now', 'Later', "Let's see", 'Let’s see.', 'lets see', 'Let me see', 'you know', 'I mean', 'like', 'Hold on', 'Wait, wait', 'okay now', 'And then, um', "but that's better"]) assert.equal(onlyFiller(t), true, t);
  for (const t of ['and a hole', 'now the left', 'like this', 'let me see the back', "let's", 'I know', 'hold it', 'wait, no', 'and 5', 'yes', 'no', 'and yes']) assert.equal(onlyFiller(t), false, t);
});

test('praise and thanks are filler only when nothing else is said', () => {
  const remarks = ['alright', 'all right', 'uh huh', 'Uh-huh.', 'Perfect!', 'nice', 'great', 'cool', 'Thank you.', 'thanks', 'Good work on that', "that's a lot better", 'That’s a lot better', "it's pretty good",
    "Oh that's a lot better okay it's pretty good it's pretty good", 'Okay so this is a lot better', 'perfect perfect', 'Oh nice, thank you'];
  for (const t of remarks) assert.equal(onlyFiller(t), true, t);
  const requests = ['nice round corners', 'better make it thicker', "that's good but the hole is too big", 'not good', "it's not better", 'is this good', "that's", 'a lot', 'all', 'thank', 'good work on that hole'];
  for (const t of requests) assert.equal(onlyFiller(t), false, t);
  assert.equal(onlyFiller(`${"it's pretty good so ".repeat(2000)}far`), false);
});

test('"yeah" answers a yes or no question, "um" does not', () => {
  const question = 'Is the hole all the way through?';
  for (const t of ['Yeah', 'Um, okay.', 'ok', 'Right', 'Perfect', 'Alright', 'All right', 'Uh huh', "That's a lot better"]) assert.equal(answersYesNo(t, question), true, t);
  for (const t of ['Um', 'Uh', 'Thank you']) assert.equal(answersYesNo(t, question), false, t);
  assert.equal(answersYesNo('Yeah', 'Is it round or square?'), false);
  assert.equal(answersYesNo('Yeah', 'How deep is the hole?'), false);
  assert.equal(answersYesNo('Yeah', ''), false);
});

test('what one answer changed is taken back, and what has changed since stays', () => {
  const step = (id, depth, w = 'w') => ({ feature: { id, type: 'extrude', group: id, depth, shape: { kind: 'rect', w, h: 20 } } });
  const joint = (id, max) => ({ joint: { id, group: id, axis: 'Y', at: [0, 0, 0], min: 0, max, now: 0 } });
  const changed = (part, ...lines) => {
    const next = clone(part);
    for (const line of lines) assert.notEqual(applyLine(next, line).kind, 'error');
    return next;
  };
  const before = changed(emptyPart(), { param: 'w', value: 40 }, { param: 'h', value: 9 }, step('base', 5), step('top', 5), step('rib', 5), step('lid', 2), joint('lid', 90));
  const after = changed(before, { param: 'h', value: 12 }, { param: 'd', value: 3 }, step('base', 8), { remove: 'top' }, step('peg', 4, 'd'), joint('lid', 45), { note: 'It is steel.' }, { rename: 'Clamp' });
  assert.deepEqual(withoutChange(after, before, after), before);

  const now = changed(after, { param: 'w', value: 50, source: 'typed' }, { remove: 'rib' }, step('knob', 6), { note: 'It is blue.' });
  Object.assign(now, { name: 'My box', named: true });
  now.joints[0].now = 30;
  const kept = clone(now);
  const back = withoutChange(now, before, after);
  assert.deepEqual(now, kept, 'the part itself is left alone');
  assert.deepEqual(back.features.map((f) => [f.id, f.depth]), [['base', 5], ['top', 5], ['lid', 2], ['knob', 6]]);
  assert.deepEqual([back.params.w.value, back.params.w.source, back.params.h.value, back.params.d], [50, 'typed', 9, undefined]);
  assert.deepEqual([back.joints[0].max, back.joints[0].now], [90, 30]);
  assert.deepEqual([back.name, back.notes], ['My box', ['It is blue.']]);

  // A size or step of the answer that they changed is theirs now.
  const theirs = withoutChange(changed(after, { param: 'd', value: 7, source: 'typed' }, step('base', 11), { remove: 'peg' }), before, after);
  assert.equal(theirs.params.d.value, 7);
  assert.deepEqual(theirs.features.map((f) => [f.id, f.depth]), [['base', 11], ['top', 5], ['rib', 5], ['lid', 2]]);
});

test('what an earlier answer changes later goes into the undo steps since, without what came between', () => {
  const step = (id, depth, w = 20) => ({ feature: { id, type: 'extrude', group: id, depth, shape: { kind: 'rect', w, h: 20 } } });
  const changed = (part, ...lines) => {
    const next = clone(part);
    for (const line of lines) assert.notEqual(applyLine(next, line).kind, 'error');
    return next;
  };
  const undo = changed(emptyPart(), { param: 'w', value: 40 }, step('base', 5, 'w'), step('top', 5)); // from before the pictures' answer
  const was = changed(undo, { param: 'w', value: 45 }, step('rib', 3), step('top', 7));
  const later = (line, mends) => withLater(undo, was, changed(was, line), line, mends);
  const depths = (part) => part.features.map((f) => [f.id, f.depth]);

  assert.deepEqual(depths(later(step('knob', 6))), [['base', 5], ['top', 5], ['knob', 6]]);
  assert.deepEqual(depths(later(step('top', 9))), [['base', 5], ['top', 9]], 'both changed it, and this one last');
  assert.deepEqual(depths(later({ remove: 'top' })), [['base', 5]]);
  assert.equal(later({ param: 'w', value: 60 }).params.w.value, 60);
  assert.equal(later(step('knob', 6)).params.w.value, 40);

  assert.deepEqual(later(step('rib', 4), true), undo, 'mending a step of the later answer');
  assert.deepEqual(depths(later(step('base', 8, 'w'), true)), [['base', 8], ['top', 5]], 'mending one of its own');

  const sized = changed(was, { param: 'd', value: 3 });
  const first = withLater(undo, was, sized, { param: 'd', value: 3 });
  assert.deepEqual(first, undo, 'a new size waits for what uses it');
  const both = withLater(first, sized, changed(sized, step('peg', 4, 'd')), step('peg', 4, 'd'));
  assert.deepEqual([both.params.d.value, both.features.at(-1).id], [3, 'peg']);
});

test('a new scale is told apart from a size that only changes itself', () => {
  const part = emptyPart();
  for (const line of [{ param: 'w', value: 40 }, { param: 't', value: 4 }, { feature: { id: 'base', type: 'extrude', depth: 't', shape: { kind: 'rect', w: 'w', h: 20 } } }]) applyLine(part, line);
  const typed = (name, value, from = part) => {
    const next = clone(from);
    applyLine(next, { param: name, value, source: 'typed' });
    return [next, name, from.params[name], 40];
  };
  assert.equal(guessRatio(...typed('w', 80)), 2);
  assert.equal(guessRatio(...typed('t', 8)), null, 'a thin wall');
  assert.equal(guessRatio(...typed('w', 80, typed('t', 8)[0])), null, 'another size is known');
  delete part.params.t;
  part.features[0].depth = 4;
  const only = typed('w', 80);
  assert.equal(guessRatio(...only), 2);
  assert.deepEqual(scaleGuesses(...only), [], 'also when only plain lengths go along');
  assert.equal(only[0].features[0].depth, 8);
});

test('nothing is taken back when something would lose what it uses', () => {
  const step = (id, w) => ({ feature: { id, type: 'extrude', group: id, depth: 5, shape: { kind: 'rect', w, h: 20 } } });
  const joint = (id) => ({ joint: { id, group: id, axis: 'Y', at: [0, 0, 0], min: 0, max: 90, now: 0 } });
  const before = emptyPart();
  for (const line of [step('base', 30), step('arm', 10), joint('base')]) applyLine(before, line);
  const after = clone(before);
  for (const line of [{ param: 'd', value: 3 }, step('peg', 'd'), joint('arm')]) applyLine(after, line);
  const since = (line) => {
    const now = clone(after);
    assert.notEqual(applyLine(now, line).kind, 'error');
    return withoutChange(now, before, after);
  };
  assert.ok(since(step('knob', 6)));
  assert.equal(since(step('knob', 'd*2')), null, 'a size');
  assert.equal(since({ feature: { id: 'twin', type: 'copy', of: 'peg', at: [9, 0, 0] } }), null, 'a group');
  assert.equal(since({ tie: { id: 'mesh', joints: ['base', 'arm'], ratio: 2 } }), null, 'a joint in a tie');
  assert.equal(since({ motion: { id: 'open', moves: [{ joint: 'arm', to: 40 }] } }), null, 'a joint in the motion');
  const turned = clone(after);
  turned.joints[1].now = 20;
  assert.equal(withoutChange(turned, before, after), null, 'a new joint they have turned');
});

test('a slower answer leaves alone what has changed since it was asked for', () => {
  const step = (id, depth) => ({ feature: { id, type: 'extrude', at: [id === 'new' ? 60 : 0, 0, 0], depth, shape: { kind: 'rect', w: 'w', h: 20 } } });
  const joint = (id, max) => ({ joint: { id, group: id, axis: 'Y', at: [0, 0, 0], min: 0, max, now: 0 } });
  const was = emptyPart();
  for (const line of [{ param: 'w', value: 40 }, { param: 'h', value: 9 }, step('base', 5), step('top', 5), step('gone', 5), joint('lid', 90), joint('arm', 90)]) applyLine(was, line);
  const now = clone(was);
  for (const line of [{ param: 'w', value: 50 }, step('base', 8), { remove: 'gone' }, step('extra', 3), joint('lid', 45)]) applyLine(now, line);

  const dropped = [{ param: 'w', value: 60, source: 'ruler' }, step('base', 6), { remove: 'base' }, step('gone', 6), step('extra', 6), { remove: 'extra' }, joint('lid', 80), { remove: 'lid' }];
  const kept = [{ param: 'h', value: 10 }, { param: 'd', value: 3 }, step('top', 6), step('new', 4), { remove: 'top' }, joint('arm', 80), joint('flap', 30), { say: 'Done.' }, { ask: 'How wide?' }, { note: 'It is steel.' }, { rename: 'Clamp' }];
  assert.deepEqual(stillWanted([...dropped, ...kept], was, now), kept);

  for (const line of stillWanted([step('base', 6), step('gone', 6), step('new', 4), { param: 'w', value: 60, source: 'said' }], was, now)) applyLine(now, line);
  assert.deepEqual(now.features.map((f) => [f.id, f.depth]), [['base', 8], ['top', 5], ['extra', 3], ['new', 4]]);
  assert.equal(now.params.w.value, 50);

  const tie = { id: 'pin', groups: ['lid', 'arm'], at: [0, 0, 0] };
  assert.deepEqual(stillWanted([{ tie }, { remove: 'pin' }], was, now), [{ tie }, { remove: 'pin' }]);
  applyLine(now, { tie });
  assert.deepEqual(stillWanted([{ tie }, { remove: 'pin' }], was, now), []);

  now.name = 'My clamp';
  assert.deepEqual(stillWanted([{ rename: 'Clamp' }, { say: 'Done.' }], was, now), [{ say: 'Done.' }]);
});

test('a slower answer does not bring back a group that was removed since', () => {
  const was = emptyPart();
  const base = { feature: { id: 'base', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 40, h: 20 } } };
  const lid = { feature: { ...base.feature, id: 'lid', group: 'lid', at: [0, 0, 5] } };
  const arm = { feature: { ...base.feature, id: 'arm', group: 'arm', at: [0, 30, 0] } };
  for (const line of [base, lid, arm]) applyLine(was, line);
  const now = clone(was);
  applyLine(now, { remove: 'lid' });
  const joint = (id, group, more) => ({ joint: { id, group, axis: 'X', at: [0, 0, 0], min: 0, max: 90, now: 0, ...more } });
  const dropped = [
    { param: 'knob_d', value: 8 },
    { feature: { id: 'lid_knob', type: 'cylinder', group: 'lid', at: [0, 0, 10], d: 'knob_d', h: 'post_h' } },
    joint('lid_hinge', 'lid'),
    { tie: { id: 'pin', groups: ['lid', 'arm'], at: [0, 0, 0] } },
    { tie: { id: 'gears', joints: ['lid_hinge', 'arm_hinge'], ratio: 1 } },
    { motion: { id: 'open', moves: [{ joint: 'lid_hinge', to: 90 }] } },
    { ask: 'How wide is the knob?', params: ['knob_d'] },
  ];
  const kept = [{ param: 'post_h', value: 9 }, { feature: { id: 'post', type: 'cylinder', at: [9, 0, 5], d: 4, h: 'post_h' } }, joint('arm_hinge', 'arm'), { feature: { ...arm.feature, depth: 6 } }, { say: 'Done.' }];
  assert.deepEqual(sortLate([...kept.slice(0, 1), ...dropped, ...kept.slice(1)], was, now), { wanted: kept, overtaken: true });
  assert.deepEqual(sortLate(kept, was, now), { wanted: kept, overtaken: false });
  assert.equal(sortLate([lid], was, now).overtaken, true);

  applyLine(now, { feature: { ...lid.feature, id: 'new_lid' } });
  assert.deepEqual(stillWanted([joint('lid_hinge', 'lid')], was, now), [joint('lid_hinge', 'lid')], 'they have made another');
});

test('a slower answer does not add what the words have put in that place since', () => {
  const hole = (id, at, more) => ({ feature: { id, type: 'hole', axis: '-Z', at, d: 5, depth: 'through', ...more } });
  const was = emptyPart();
  for (const line of [{ param: 'w', value: 40 }, hole('old', [0, 0, 5])]) applyLine(was, line);
  const now = clone(was);
  const boss = { id: 'boss', type: 'cylinder', at: [30, 0, 5], d: 9, h: 4 };
  const rib = (id, u) => ({ feature: { id, type: 'extrude', axis: '+Y', depth: 3, shape: { kind: 'path', start: [u, 0], to: [[u + 9, 0], [u, 9]] } } });
  for (const line of [hole('left', ['w/4', 0, 5]), hole('corners', [-10, 10, 5], { repeat: { mirror: 'Y' } }), { feature: boss }, rib('rib', 0)]) applyLine(now, line);

  const size = { param: 'x', value: 10.3 };
  const dropped = [hole('hole_1', ['x', 0.2, 5]), hole('hole_2', [10, 0, 0], { axis: '+Z' }), hole('hole_3', [[-10, 10, 5], [-10, -10, 5]]), { feature: { ...boss, id: 'peg', d: 8 } }, rib('gusset', 0.2)];
  for (const line of dropped) assert.deepEqual(sortLate([size, line], was, now), { wanted: line === dropped[0] ? [] : [size], overtaken: true }, line.feature.id);
  const kept = [
    hole('elsewhere', [15, 0, 5]), hole('across', [10, 0, 5], { axis: '+X' }), hole('in_lid', [10, 0, 5], { group: 'lid' }), hole('one_more', [[10, 0, 5], [20, 0, 5]]),
    hole('beside_old', [0, 0, 5]), hole('tiny', [10.8, 0, 5], { d: 1 }), { feature: { ...boss, id: 'on_top', at: [30, 0, 9] } }, { feature: { ...boss, id: 'dent', op: 'cut' } }, rib('far_rib', 20),
  ];
  for (const line of kept) assert.deepEqual(sortLate([line], was, now), { wanted: [line], overtaken: false }, line.feature.id);
});

test('a slower answer does not add again what is a little beside it, or in another group', () => {
  const step = (id, type, at, more) => ({ feature: { id, type, at, ...more } });
  const late = (first, ...lines) => {
    const now = emptyPart();
    for (const line of [first].flat()) applyLine(now, line);
    return sortLate(lines, emptyPart(), now).wanted;
  };
  const window = (id, x, more) => step(id, 'extrude', [x, 0, 20], { op: 'cut', group: 'tray', depth: 2, shape: { kind: 'rect', w: 8, h: 9, r: 1 }, ...more });
  const roller = (id, d, more) => step(id, 'cylinder', [60, -9, 25], { axis: '+Y', d, h: 18, ...more });
  const hole = (id, x) => step(id, 'hole', [x, 0, 5], { d: 3, depth: 'through' });
  const box = step('box', 'extrude', [0, 0, 0], { depth: 20, shape: { kind: 'rect', w: 60, h: 40 } });
  const lid = (z, depth) => step('lid', 'extrude', [0, 0, z], { ...box.feature, id: 'lid', group: 'lid', at: [0, 0, z], depth });

  assert.deepEqual(late(window('a', -60.4), window('b', -59)), []);
  assert.deepEqual(late(roller('a', 7.5, { group: 'tray' }), { param: 'roller_d', value: 5.5 }, roller('b', 'roller_d'), { ask: 'How thick is it?', params: ['roller_d'] }), [], 'its size and question go with it');

  const kept = [
    ['holes side by side', hole('a', 0), hole('b', 4)],
    ['windows further apart', window('a', -60), window('b', -57)],
    ['a window of another size', window('a', -60.4), window('b', -59, { shape: { kind: 'rect', w: 8, h: 20 } })],
    ['the same window in another piece', window('a', -60), window('b', -60, { group: 'cover' })],
    ['a pin through a sleeve', roller('sleeve', 12, { group: 'tray' }), roller('pin', 4)],
    ['a sleeve around a pin', roller('pin', 4, { group: 'tray' }), roller('sleeve', 12)],
    ['a pin in a thin hollow sleeve', roller('sleeve', 7.5, { group: 'tray', hollow: { t: 1, open: ['+Y', '-Y'] } }), roller('pin', 5.5)],
    ['a pin in a thin bored sleeve', [roller('sleeve', 7.5, { group: 'tray' }), roller('bore', 5.5, { group: 'tray', op: 'cut' })], roller('pin', 5.5)],
    ['a thin bored sleeve around a pin', roller('pin', 5.5, { group: 'tray' }), roller('sleeve', 7.5), roller('bore', 5.5, { op: 'cut' })],
    ['a long pin through a short roller', roller('a', 7.5, { group: 'tray' }), step('pin', 'cylinder', [60, -20, 25], { axis: '+Y', d: 5.5, h: 40 })],
    ['a lid on a box', box, lid(20, 4)],
    ['a thin sheet on another', { feature: { ...box.feature, depth: 0.8 } }, lid(0.8, 0.8)],
  ];
  for (const [what, first, ...lines] of kept) assert.deepEqual(late(first, ...lines), lines, what);
});

test('a slower answer does not put a plain number where a size that changed since is used', () => {
  const plate = (w, h) => ({ feature: { id: 'plate', type: 'extrude', depth: 5, shape: { kind: 'rect', w, h } } });
  const was = emptyPart();
  for (const line of [{ param: 'w', value: 40 }, { param: 'h', value: 20 }, plate('w', 'h-2')]) applyLine(was, line);
  const now = clone(was);
  now.params.w.value = 50;
  assert.deepEqual(sortLate([plate(40, 'h-2')], was, now), { wanted: [], overtaken: true });
  assert.deepEqual(stillWanted([plate('40', 'h-2')], was, now), []);
  for (const line of [plate('w', 18), plate('w-1', 'h')]) assert.deepEqual(stillWanted([line], was, now), [line], 'the size that changed is still used');
});

test('a new step or joint and one made another way count as remade, but not a size, a turn or a name', () => {
  const step = (id, more) => ({ id, type: 'extrude', depth: 5, group: id, shape: { kind: 'rect', w: 'w', h: 20 }, ...more });
  const hoist = { id: 'hoist', group: 'boom', axis: 'Y', at: [0, 0, 40], min: 0, max: 60, now: 0 };
  const was = { ...emptyPart(), params: { w: { label: 'Width', value: 20, unit: 'mm', source: 'guess' } }, features: [step('mast'), step('boom')], joints: [hoist] };
  const all = new Set(['mast', 'boom', 'hook', 'hoist', 'slew']);
  const now = (more) => remade(was, { ...clone(was), ...more }, all);

  assert.equal(now({ params: { w: { ...was.params.w, value: 30 } } }), false);
  assert.equal(now({ joints: [{ ...hoist, now: 45 }] }), false);
  const twin = { ...was, joints: [{ ...hoist, id: 'boom' }] };
  assert.equal(remade(twin, clone(twin), all), false, 'a joint with the id of a step');
  assert.equal(now({ name: 'Crane', features: [step('mast', { label: 'Tower' }), step('boom')] }), false);
  assert.equal(now({ features: [step('mast')], joints: [] }), false, 'only taken away');

  assert.equal(now({ features: [...was.features, step('hook')] }), true);
  assert.equal(now({ features: [step('mast', { depth: 9 }), step('boom')] }), true);
  assert.equal(now({ joints: [hoist, { ...hoist, id: 'slew', group: 'mast', axis: 'Z' }] }), true);
  assert.equal(now({ joints: [{ ...hoist, axis: 'X' }] }), true);
  assert.equal(remade(was, { ...was, features: [...was.features, step('hook')] }, new Set(['mast'])), false, 'someone else added it');
});

test('a sketch is redesigned once words have removed or redefined more than half of its steps', () => {
  const step = (id, more) => ({ id, type: 'extrude', depth: 5, shape: { kind: 'rect', w: 'w', h: 20 }, ...more });
  const sketch = { ...emptyPart(), features: ['base', 'post', 'lid', 'new_1'].map((id) => step(id)) };
  const now = (...features) => ({ ...sketch, features });
  const [base, post, lid, standIn] = sketch.features;
  const all = new Set(sketch.features.map((f) => f.id));
  const round = (id) => step(id, { shape: { kind: 'circle', d: 20 } });

  assert.deepEqual(stepsRedone(sketch, now(base, round('post'), standIn, step('knob'))), ['post', 'lid']);
  assert.deepEqual(stepsRedone(sketch, now({ shape: { h: 20, w: 'w', kind: 'rect' }, depth: 5, type: 'extrude', id: 'base' }, step('post', { off: true }), lid, standIn)), [], 'the same steps, one of them hidden');

  assert.equal(redesigned(sketch, now(round('base'), round('post'), lid, standIn), all), false, 'half is not more than half');
  assert.equal(redesigned(sketch, now(round('base'), round('post'), standIn), all), true);
  assert.equal(redesigned(sketch, now(step('arm')), all), true, 'all are gone');
  assert.equal(redesigned(sketch, now(...sketch.features, step('arm'), step('hand'), step('claw'), step('foot')), all), false, 'only more was added');
  assert.equal(redesigned({ ...sketch, params: { w: { value: 40 } } }, { ...sketch, params: { w: { value: 90 } } }, all), false, 'only a size changed');
  assert.equal(redesigned(sketch, now(round('base'), round('post')), new Set(['base'])), false, 'the rest was changed by hand');
  assert.equal(redesigned(sketch, now(round('base'), post, lid), all, new Set(['new_1'])), false, 'a stand-in that is gone does not count');
  assert.equal(redesigned(sketch, now(round('base'), round('post'), lid), all, new Set(['new_1'])), true, 'nor one among the rest');
  assert.equal(redesigned(emptyPart(), now(base), all), false, 'there was nothing to redesign');
});

test('a sketch is not redesigned by words that only change sizes, whatever its steps are', () => {
  const box = { id: 'box', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 60, h: 40 }, hollow: { t: 2, open: ['+Z'] } };
  const can = { id: 'can', type: 'cylinder', group: 'can', at: [0, 0, 30], d: 40, h: 60, hollow: { t: 2, open: ['+Z'] } };
  const knob = { id: 'knob', type: 'revolve', group: 'knob', at: [0, 0, 90], profile: [[0, 0], [10, 0], [6, 12], [0, 12]] };
  const rib = { id: 'rib', type: 'extrude', depth: 3, shape: { kind: 'path', start: [0, 0], to: [[9, 0], [0, 9]] } };
  const both = (was, now) => redesigned({ ...emptyPart(), features: [was, { ...was, id: 'twin' }] }, { ...emptyPart(), features: [now, { ...now, id: 'twin' }] }, new Set([was.id, 'twin']));

  const same = [
    ['a wall', box, { ...box, hollow: { t: 'wall', open: ['+Z'] } }],
    ['a wall for what was solid', knob, { ...knob, hollow: { t: 2.5, open: ['-Z'] } }],
    ['a size and its name', box, { ...box, label: 'Box', op: 'add', at: [0, 0, 0], shape: { h: 'deep', w: 'wide - 2', kind: 'rect' } }],
    ['a cylinder', can, { ...can, at: [0, 0, 'tall'], d: 'can_d', h: 80, hollow: { t: 2.5, open: ['+Z'] } }],
    ['a revolve', knob, { ...knob, profile: [[0, 0], ['knob_d/2', 0], [7, 15], [0, 15]] }],
    ['a drawn outline', rib, { ...rib, shape: { ...rib.shape, to: [['rib', 0], [0, 12]] } }],
  ];
  for (const [what, was, now] of same) assert.equal(both(was, now), false, what);

  const other = [
    ['another type', box, { ...can, id: 'box', group: undefined }],
    ['another outline', box, { ...box, shape: { kind: 'circle', d: 40 } }],
    ['a profile with more points', knob, { ...knob, profile: [...knob.profile, [0, 6]] }],
    ['another piece', can, { ...can, group: 'lid' }],
    ['a cut', can, { ...can, op: 'cut' }],
    ['another direction', can, { ...can, axis: '+X' }],
    ['open on another side', box, { ...box, hollow: { t: 2, open: ['-Z'] } }],
    ['no longer hollow', box, { ...box, hollow: undefined }],
    ['more of them', can, { ...can, at: [[0, 0, 30], [50, 0, 30]] }],
  ];
  for (const [what, was, now] of other) assert.equal(both(was, now), true, what);
});

test('a new size of a slower answer waits for the line that uses it', () => {
  const [d, w] = [{ param: 'd', value: 3 }, { param: 'w', value: 4 }];
  const now = { ...emptyPart(), params: { w: { label: 'W', value: 3, unit: 'mm', source: 'guess' } } };
  assert.deepEqual(unusedSizes([d, w], now), [d]);
  assert.deepEqual(unusedSizes([d, w, { feature: { id: 'ball', type: 'sphere', d: 'd' } }], now), []);
});

test('a sentence that asks for a name is told from one that only holds those letters', () => {
  for (const t of ['Call it a bracket.', 'The name is Clamp', 'Rename it', "It's called a clip"]) assert.equal(asksForName(t), true, t);
  for (const t of ['It runs vertically', 'It is basically flat', 'There is an ornament on it']) assert.equal(asksForName(t), false, t);
});

test('a sentence that only names the part gives the name as it was said', () => {
  const cases = {
    'rename it to phone stand': 'Phone stand', 'Rename the part to phone stand.': 'Phone stand', 'rename this to Phone Stand': 'Phone Stand',
    'name the part phone stand': 'Phone stand', 'name it bracket': 'Bracket', 'call the part coat hook': 'Coat hook', 'Change the name to étagère.': 'Étagère',
    'Okay, can you rename it to Café table, please?': 'Café table', 'No, wait, name it box 2 instead.': 'Box 2', 'Let’s name it Stand v1.5': 'Stand v1.5',
    'name it Android holder': 'Android holder', 'name it one hand clamp': 'One hand clamp',
  };
  for (const [said, name] of Object.entries(cases)) assert.equal(nameGiven(said), name, said);
});

test('a sentence that may mean more than the name of the part gives none', () => {
  for (const said of [
    'call it phone stand', 'rename the lid to cover', 'rename the width to depth', 'change the name of the lid to cover', 'call this part lid', 'call the part on the left lid',
    'name it bracket and make it 5 mm thicker', 'name it bracket, then add a hole', 'Name it bracket. Make it thicker.', 'name it bracket 5 mm thicker', 'name it clip or clamp', 'name it bracket but keep the hole',
    "don't rename it to bracket", 'rename it', 'rename it to', 'name it please', 'name it a bracket', 'rename it to something shorter', 'rename it to what it was', 'name it after my dog', 'rename it to the old name', 'rename it to my first name', 'rename it to um bracket', '',
  ]) assert.equal(nameGiven(said), null, said);
});

test('the polite words around a command are taken off', () => {
  const cases = {
    'Undo that please': 'undo that',
    'Can you undo that?': 'undo that',
    'Okay, so could you please close the lid for me now?': 'close the lid',
    'Let’s open it again.': 'open it',
    'Start again': 'start again',
    'Okay, start again please.': 'start again',
    'Turn off the mic': 'turn off the mic',
    'Undo the last hole and make it bigger': 'undo the last hole and make it bigger',
    'Open it up to this position.': 'open it up to this position',
    'Please.': 'please',
    'No holes on this side': 'no holes on this side',
  };
  for (const [said, plain] of Object.entries(cases)) assert.equal(plainWords(said), plain, said);
});

test('a sentence that says something is wrong is told from one about a place', () => {
  for (const said of ["That's wrong.", 'No, this is not right', 'That doesn’t look right.', 'The top is wrong', "It isn't quite right yet", 'the lid does not look correct']) assert.ok(saysWrong(said), said);
  for (const said of ['Add a hole here', 'All right', 'The right side is flat', "It's not on the right side", "The hole is not right at the edge", 'That looks right']) assert.ok(!saysWrong(said), said);
});

test('a "no" or "wait" before a command is taken off', () => {
  const cases = {
    'No, undo that': 'undo that',
    'Oh wait, no, can you undo that please?': 'undo that',
    'Okay, actually, go back': 'go back',
    'Hey, cancel that.': 'cancel that',
    'Undo that': 'undo that',
    'Now open the lid': 'open the lid',
    'No': 'no',
  };
  for (const [said, left] of Object.entries(cases)) assert.equal(withoutStart(plainWords(said)), left, said);
});

test('a "yeah", "right" or "then" before a command is taken off', () => {
  const starts = ['yeah', 'Yes,', 'yep', 'alright', 'All right,', 'right', 'Right, now', 'well', 'then', 'great, now', 'cool', 'nice', 'Perfect!', 'okay, yeah, so', 'right then', 'yeah, right,'];
  for (const start of starts) {
    for (const rest of ['undo that', 'show me the back', 'hide the lid', 'open it', 'save it as an stl', 'move the hole 5 mm to the left', 'turn it around', 'stop']) {
      assert.equal(withoutStart(plainWords(`${start} ${rest}`)), rest, `${start} ${rest}`);
    }
  }
  for (const said of [...'yeah,yes,alright,all right,right,well,then,great,cool,nice,perfect'.split(','), 'right side', 'right view', 'right side view', 'right door opens 90 degrees', 'right slide 5 mm up', 'right the-lid']) assert.equal(withoutStart(said), said, said);

  const question = 'Is the lid flat?';
  for (const said of ['yeah undo that', 'yes undo that', 'yep undo that']) {
    assert.equal(withoutStart(said, question), said, said);
    assert.equal(withoutStart(said, 'How high is it?'), 'undo that', said);
  }
  assert.equal(withoutStart('alright yeah undo that', question), 'yeah undo that');
  assert.equal(withoutStart('great now undo that', question), 'undo that');

  assert.deepEqual(splitSentence('Yeah, undo that and make the wall 3 mm'), ['Yeah, undo that', 'make the wall 3 mm']);
  assert.equal(splitSentence('great, undo that'), null);
  assert.equal(splitSentence('Right, hide the lid and the drawer'), null);
});

test('an "oops" or a wish before a command is taken off, and stays before anything else', () => {
  const starts = ['oops,', 'Whoops', 'sorry,', "I'm sorry,", 'Hmm.', 'hm', 'ah,', 'ugh', 'I want to', 'I’d like to', 'let me just', 'just', 'go ahead and', 'can we', 'would you please', 'will you', 'oops, sorry, can you just', 'can you go ahead and'];
  for (const start of starts) {
    for (const rest of ['undo that', 'zoom in', 'save it as an stl']) assert.equal(withoutStart(plainWords(`${start} ${rest}`)), rest, `${start} ${rest}`);
  }
  for (const said of ['sorry', 'oops', 'hmm', 'just', 'just the lid', 'just a bit more', 'just show the lid', 'i want to make the lid open', 'i want a lid', 'let me see', 'let me open the lid', 'let me just turn it around', 'can we have a lid', 'would you say the wall is 3 mm']) {
    assert.equal(withoutStart(plainWords(said)), said, said);
  }
  assert.equal(withoutStart('sorry yes undo that', 'Is the lid flat?'), 'yes undo that');
  assert.deepEqual(splitSentence('Go ahead and undo that and make the wall 3 mm'), ['Go ahead and undo that', 'make the wall 3 mm']);
});

test('what follows a verdict is told from the verdict', () => {
  const cases = { "That's wrong, undo it": 'undo it', 'That was wrong. Undo that': 'Undo that', 'No, that is wrong, undo that': 'undo that', 'That’s not right, so undo it': 'undo it', "That's not what I meant, undo that": 'undo that' };
  for (const [said, left] of Object.entries(cases)) assert.equal(afterVerdict(said), left, said);
  for (const said of ["That's wrong", 'The lid is wrong, undo that', 'Undo that']) assert.equal(afterVerdict(said), null, said);
  assert.equal(afterVerdict("Yeah, that's wrong, undo it", 'Is the lid flat?'), null);
});

test('how many steps a sentence asks to undo is read from the whole of it', () => {
  const cases = {
    'Undo': 1, 'Undo that, please.': 1, 'Undo the last one': 1, 'Go back one step': 1, 'Revert that': 1, 'Go back to the previous version.': 1, 'Undo once': 1,
    'Undo the last two changes': 2, 'Undo the last 2 changes.': 2, 'Can you undo the last three things?': 3, 'Undo twice': 2, 'Undo that twice': 2, 'Undo three times': 3,
    'Go back two steps': 2, 'Go back 4': 4, 'Undo the last two': 2, 'Take back the last two changes': 2, 'Undo the last twenty-one steps': 21, 'Undo the last two things you did': 2,
    'Undo everything': Infinity, 'Undo all changes': Infinity, 'Undo all of that': Infinity,
    'Undo that last change': 1, 'Undo my last change.': 1, 'Undo the change': 1, 'Undo that one': 1, 'Undo this step': 1, 'Revert the previous change': 1, 'Take back the last change': 1, 'Can you take back that change?': 1,
    'Reverse that': 1, 'Can you reverse that?': 1, 'Step back': 1, 'Go back a step.': 1,
    'Take back the last three changes': 3, 'Undo all': Infinity, 'Revert all, please.': Infinity,
  };
  for (const [said, steps] of Object.entries(cases)) assert.equal(stepsToUndo(plainWords(said)), steps, said);
  for (const said of ['Undo the hole', 'Undo that last hole', 'Take back the lid', 'Undo the change to the lid', 'Undo that one on the left', 'Undo all the holes', 'Undo the two holes on the left', 'Undo the last two holes', 'Undo the two steps on the left', 'Undo step 2', 'Undo the last two changes and make it wider', 'Undo everything on the left', 'Undo the last zero changes', 'Undo one and a half steps', 'Go back 5 mm', 'Go back to the front', 'Go back to the two holes', 'Two changes', 'Step back the wall 2 mm', 'Step back 2 mm', 'Reverse the lid', 'Reverse that hole', 'Go back a step on the left']) assert.equal(stepsToUndo(plainWords(said)), null, said);
});

test('a whole sentence that rejects the last change asks to undo it, and a longer one does not', () => {
  const rejecting = ["I didn't mean that", 'I did not mean that.', "That's not what I meant!", "That wasn't what I meant", 'It was better before', 'That was better before.', 'I liked it better before', 'Put it back the way it was', 'Please put it back how it was',
    'Change it back', 'Change that back, please', 'Go back to how it was', 'Go back to the way it was before', 'I liked the old one better', 'I liked the old version better.', 'The old one was better', 'The old version was better', 'That made it worse!', "That's worse", 'That is worse', 'It looked better before'];
  for (const said of rejecting) {
    assert.ok(rejectsLast(plainWords(said)), said);
    assert.equal(stepsToUndo(plainWords(said)), 1, said);
  }
  for (const said of ["I didn't mean that, I meant the other hole", "I didn't mean that hole", 'The lid was better before', 'It was better before the hole', 'Put the lid back the way it was', 'That is what I meant', 'It is better than before',
    'Change it back to 40', 'Change it back to how the lid was', 'Change the lid back', 'Go back to how it was with the lid', 'I liked the old lid better', 'The old one was better for the lid', 'That made the lid worse', "That's worse than the hole", 'The lid looked better before']) {
    assert.ok(!rejectsLast(plainWords(said)), said);
    assert.equal(stepsToUndo(plainWords(said)), null, said);
  }
  assert.ok(!rejectsLast('undo that'));
});

test('how many steps a sentence asks to redo is read from the whole of it', () => {
  const cases = {
    'Redo': 1, 'Redo that, please.': 1, 'Redo it': 1, 'Redo the change': 1, 'Redo that change': 1, 'Redo the last change': 1, 'Redo the last one': 1, 'Redo once': 1, 'Put it back': 1, 'Put that change back': 1,
    'Redo two steps': 2, 'Redo twice': 2, 'Redo that twice': 2, 'Redo three times': 3, 'Redo the last two changes': 2, 'Can you redo the last 3 changes?': 3, 'Redo the next two steps': 2, 'Redo the last twenty-one steps': 21,
    'Redo everything': Infinity, 'Redo it all': Infinity, 'Redo all': Infinity, 'Redo all the changes.': Infinity,
  };
  for (const [said, steps] of Object.entries(cases)) assert.equal(stepsToRedo(plainWords(said)), steps, said);
  for (const said of ['Redo the hole', 'Redo the lid', 'Redo that last hole', 'Redo the change to the lid', 'Redo all the holes', 'Redo the two holes on the left', 'Redo the last two holes', 'Redo step 2', 'Redo everything on the left', 'Redo the last zero changes', 'Redo one and a half steps', 'Redo it 5 mm', 'Put the lid back', 'Undo twice', 'Two changes']) assert.equal(stepsToRedo(plainWords(said)), null, said);
});
test('saving the part as something that is no kind of file gives it that name', () => {
  const cases = {
    'save it as phone stand': 'Phone stand', 'Save this as lamp base.': 'Lamp base', 'save the part as Coat Hook': 'Coat Hook', 'save my model as bracket': 'Bracket',
    'Okay, can you save it as my phone stand, please?': 'Phone stand', 'save it as box 2': 'Box 2', 'save it as picture frame': 'Picture frame', 'save it as project box': 'Project box',
    'save it as step stool': 'Step stool', 'save it as video camera holder': 'Video camera holder', 'save it as stand for my phone': 'Stand for my phone',
  };
  for (const [said, name] of Object.entries(cases)) assert.equal(nameToSave(said), name, said);
  for (const said of [
    'save it as an STL', 'save it as STL', 'Save it as STL, please', 'save this as S.T.L.', 'save it as step', 'save it as my project', 'save it as a 3MF', 'save it as 3MF', 'save it as PDF', 'save it as a CAD file', 'save it as gcode file',
    'save it as STL for printing', 'save it as phone stand in STL format', 'save it as phone stand as an STL', 'save it as phone stand on my computer',
    'save it as something smaller', 'save it as it is', 'save it as is', 'save this as well', 'save it as before', 'save it as soon as you can', 'save it as two pieces', 'save it as a phone stand', 'save it as', 'save it as my', 'save it',
    'save it as phone stand and make it wider', 'save it as bracket 5 mm thicker', 'save the lid as cover', "don't save it as phone stand", 'rename it to phone stand',
  ]) assert.equal(nameToSave(said), null, said);
});

test('the kind of file a sentence asks for is read from the whole of it', () => {
  const cases = {
    step: ['Save it as a STEP.', 'save as step', 'Export the STEP file', 'Export STEP', 'Download it as STEP', 'Save the step file', 'Save the model as a S.T.E.P. file', 'export it as an s t e p'],
    stl: ['Save it as an STL', 'Okay, can you save it as an S.T.L. please?', 'save it as an s t l', 'Save the part as S-T-L', 'Save the STL', 'export an STL file', 'Download the model as an STL', 'No, save this as STL', 'Export to STL'],
    json: ['Save the project', 'Save it as a project.', 'save the model as a project file', 'Save my project'],
    glb: ['Save it as a GLB', 'Export the GLB file', 'save it as a g l b', 'Save the model as a G.L.B. file', 'Export to G-L-B', 'Can you download the GLB, please?'],
    pieces: ['Save the pieces side by side', 'Save the pieces side-by-side.', 'Save the pieces apart', 'Save the pieces as an STL', 'save all the pieces as an s t l file', 'Export the pieces side by side as an STL', 'Okay, download the pieces apart please'],
    film: ['Save the animation', 'Can you save the film, please?', 'Export the movie', 'Save it as a video.', 'Save it as an MP4', 'save it as an mp 4', 'Download the animation', 'Download it as a video', 'Export the part as an MP4 file'],
  };
  for (const [format, sentences] of Object.entries(cases)) for (const said of sentences) assert.equal(fileAsked(withoutStart(plainWords(said))), format, said);
  for (const said of ['Save some room for the screw', 'The step is 3 mm high', 'Save it', 'Save the step', 'Save this step', 'Save the step on the left', 'Save it as an STL and make it wider', 'Stop and save', "Don't save the project", 'Step', 'The project', 'Save the pieces', 'Keep the pieces apart', 'The pieces are side by side', 'Save the pieces apart from the lid', 'Save the pieces side by side and make them wider', 'Save the pieces as a STEP', 'Save it as a GLB and make it wider', 'Save the piece on the left', 'Save the animation and make it wider', 'Save the film on the glass', 'Put a film on the lid', 'Play the animation', 'Stop the animation', 'The video camera sits here', "Don't save the animation", 'Animation']) assert.equal(fileAsked(plainWords(said)), null, said);
});

test('a film can be asked for with what it shows', () => {
  const plain = (said) => withoutStart(plainWords(said));
  const shows = ['it moving', 'it', 'how it works', 'how it moves', 'the movement', 'the model moving', 'this part moving', 'how the model works', 'its motion', 'it in action'];
  for (const start of ['Save a film', 'Save the video', 'Export an animation', 'Record a video', 'Record a movie', 'Make a film', 'Can you make an animation', 'Create a video', 'Give me a video', 'Save it as a film', 'Download an MP4']) {
    for (const shown of shows) assert.equal(fileAsked(plain(`${start} of ${shown}.`)), 'film', `${start} of ${shown}`);
  }
  assert.equal(fileAsked(plain('Okay, can you record a video of it moving, please?')), 'film');
  assert.equal(fileAsked(plain('Save a film of it moving to my desktop')), 'film');
  assert.deepEqual(filesAsked(plain('Save the STL and a film of it moving')), ['stl', 'film']);
  for (const said of [
    'Record a video', 'Record a film', 'Make a film', 'Make a video', 'Record it', 'Record it moving', 'Record a video of this', 'Record a video of me', 'Record a video of the session',
    'Save a film of the lid opening', 'Record a video of the lid moving', 'Save a film of how the lid works', 'Save a film of it moving and make it wider', 'Save a film of it moving the lid', 'Make a film of oil on the lid',
    "Don't save a film of it moving", 'A film of it moving', 'Save an STL of it moving', 'Save a project of it', 'Make a GLB of how it works', 'Record a project of it',
  ]) assert.equal(fileAsked(plain(said)), null, said);
});

test('"save my work" asks for the project file, unless a step or piece has that very name', () => {
  const plain = (said) => withoutStart(plainWords(said));
  const box = { ...emptyPart(), features: [{ id: 'body', type: 'extrude' }, { id: 'top', type: 'extrude', group: 'work_top' }] };
  for (const said of ['Save my work', 'Save my progress.', 'Okay, can you save our work, please?', 'save the progress', 'Save my work for later', 'Save our progress for later, please']) {
    assert.equal(fileAsked(plain(said)), 'json', said);
    assert.equal(fileAsked(plain(said), box), 'json', said);
    assert.equal(pieceFileAsked(plain(said), box), null, said);
  }
  for (const said of ['Save my work surface', 'Save the work on the lid', 'Save my work and make it wider', "Don't save my work", 'My work', 'Save the lid', 'Save everything', 'Save the design']) assert.equal(fileAsked(plain(said), box), null, said);
  for (const named of [{ id: 'work' }, { id: 'top', label: 'Work' }, { id: 'top', group: 'work' }]) {
    const p = { ...emptyPart(), features: [{ id: 'body', type: 'extrude' }, { type: 'extrude', ...named }] };
    assert.equal(fileAsked('save my work', p), null);
    assert.equal(fileAsked('save my progress', p), 'json');
    assert.deepEqual(pieceFileAsked('save the work', p), { piece: 'work', format: null });
  }
});

test('"save the design" means a piece only when that is its whole name', () => {
  const withPiece = (group) => ({ ...emptyPart(), features: [{ id: 'body', type: 'extrude' }, { id: 'top', type: 'extrude', group }] });
  assert.ok(hasNamed('design', withPiece('design')));
  assert.ok(!hasNamed('design', withPiece('design_plate')));
  assert.deepEqual(pieceFileAsked('save the design', withPiece('design')), { piece: 'design', format: null });
  assert.equal(pieceFileAsked('save the design', withPiece('design_plate')), null);
  assert.deepEqual(pieceFileAsked('save the design plate', withPiece('design_plate')), { piece: 'design plate', format: null });
});

test('every kind of file can be asked for as "the file", by its format, or with "give me"', () => {
  const kinds = { step: ['STEP', 'S.T.E.P.', 's t e p'], stl: ['STL', 's-t-l'], '3mf': ['3MF', '.3mf', '3 M F', '3 mf', 'three mf', 'three m f', '3-m-f'], glb: ['GLB', 'g l b'], json: ['project'], film: ['video', 'MP4', 'animation'] };
  for (const [format, names] of Object.entries(kinds)) for (const name of names) {
    const sentences = [`Save the file as ${name}`, `Export this file as an ${name}`, `Save it in ${name} format`, `Okay, download my file in the ${name} format, please.`, `Save it as ${name} format`, `Export to ${name} file format`, `Give me the ${name} file`, `Can you give me an ${name} file?`, `I need the ${name} file`];
    if (format !== 'step') sentences.push(`Give me the ${name}`, `I need the ${name}`);
    for (const said of sentences) assert.equal(fileAsked(withoutStart(plainWords(said))), format, said);
  }
  assert.equal(fileAsked(plainWords('Save the pieces in STL format')), 'pieces');
  for (const said of ['Save the step', 'Give me the step', 'Give me a step', 'I need a step', 'I need the step on the left', 'I need it to step', 'Give me the file', 'Save it in STEP', 'Save the file in the lid', 'Give me the STL and make it wider', 'I need a project box', 'I need a video camera holder', 'Give me a film on the lid']) assert.equal(fileAsked(plainWords(said)), null, said);
});

test('a file can be asked for in the words people use for a finished part', () => {
  const plain = (said) => withoutStart(plainWords(said));
  const kinds = { step: 'STEP', stl: 'STL', '3mf': '3MF', glb: 'GLB', json: 'project', film: 'movie' };
  for (const [format, name] of Object.entries(kinds)) {
    for (const start of ['I want', "I'd like", 'I would like', 'Can I get', 'Can I have', 'Could I get', 'Get', 'Get me', 'Send me', 'Okay, can you send me', 'Make', 'Create', 'Generate']) {
      const makes = /^(?:Make|Create|Generate)$/.test(start);
      for (const which of ['', 'a ', 'the ', 'my ', 'this ']) {
        assert.equal(fileAsked(plain(`${start} ${which}${name} file`)), format, `${start} ${which}${name} file`);
        const bare = ['stl', '3mf', 'glb'].includes(format) || (format !== 'step' && !makes);
        assert.equal(fileAsked(plain(`${start} ${which}${name}`)), bare ? format : null, `${start} ${which}${name}`);
      }
    }
  }
  for (const said of ['Make a step', 'I want the step wider', 'I want a step', 'Get the lid', 'Get the file', 'Make a project', 'Make a movie', 'Make a project box', 'I want a video camera holder', 'I want the STL wider', 'Get the STL and make it wider', "I don't want the STL", 'Create a step on the left', 'Make a step file holder', 'Send me the lid']) {
    assert.equal(fileAsked(plain(said)), null, said);
    assert.equal(fileRefused(plain(said)), null, said);
  }
  assert.deepEqual(filesAsked('i want the stl and the step'), ['stl', 'step']);
  assert.deepEqual(filesAsked('make step and stl files'), ['step', 'stl']);
  for (const said of ['make a step and a film', 'make a project and a movie']) assert.equal(filesAsked(said), null, said);
});

test('a file can be asked for with the model named first', () => {
  const plain = (said) => withoutStart(plainWords(said));
  const asks = ['Can I get this as', 'Can I have it as', 'Can you give me this as', 'I need this as', 'I want it as', "I'd like the part as", 'Send me this as', 'Okay, send me my model as'];
  const starts = [...asks, 'Convert it to', 'Can you convert the model into', 'Turn it into', 'Turn this part into'];
  const kinds = { step: ['STEP', 'S.T.E.P.'], stl: ['STL', 's t l'], '3mf': ['3MF'], glb: ['GLB'], json: ['project'], film: ['video', 'MP4'] };
  for (const [format, names] of Object.entries(kinds)) for (const name of names) for (const start of starts) {
    for (const end of [`a ${name} file`, `an ${name} file, please`, `${name} file`]) assert.equal(fileAsked(plain(`${start} ${end}`)), format, `${start} ${end}`);
    for (const end of [`a ${name}`, `an ${name}`]) assert.equal(fileAsked(plain(`${start} ${end}`)), format === 'step' ? null : format, `${start} ${end}`);
  }
  for (const [format, name] of [['step', 'STEP'], ['stl', 'STL'], ['3mf', '3MF'], ['glb', 'GLB']]) {
    for (const said of [`Convert it to ${name}`, `Can I get this in ${name} format?`, `I need the model in ${name} format`]) assert.equal(fileAsked(plain(said)), format, said);
  }
  for (const start of starts) for (const end of ['an OBJ', 'an OBJ file']) {
    const said = `${start} ${end}`;
    assert.equal(fileRefused(plain(said)), fileRefused('save it as an obj'), said);
    assert.equal(fileAsked(plain(said)), null, said);
  }
  assert.deepEqual(filesAsked('can i get this as an stl and a step'), ['stl', 'step']);
  for (const said of ['Turn it into a step', 'Turn it into step', 'Convert it to a step', 'I want it as a step', 'I need it to step', 'I want it to project', 'I want this to film', 'Turn it into a box', 'Turn it into a project box', 'Turn it into a picture frame', 'Convert it to inches', 'Turn it to the left', 'Can I get this as a gift', 'I want it as a step on the left', 'Turn the lid into an STL', 'Turn it into an STL and make it wider', "Don't convert it to STL"]) {
    assert.equal(fileAsked(plain(said)), null, said);
    assert.equal(fileRefused(plain(said)), null, said);
  }
});

test('a place on the computer in a sentence that saves does not hide the kind of file', () => {
  const cases = {
    stl: ['Save it to my desktop as an STL', 'Save it as an STL on my computer', 'Save the STL to my desktop', 'Export it to this laptop in STL format', 'Save it on my Mac for 3D printing'],
    step: ['Save it as a STEP to the desktop', 'Download the STEP file to my computer', 'Export it for Fusion on my PC'],
    json: ['Save my work to my computer', 'Save the project on this laptop'],
    pieces: ['Save each piece to my desktop'],
  };
  for (const [format, sentences] of Object.entries(cases)) for (const said of sentences) assert.equal(fileAsked(plainWords(said)), format, said);
  assert.deepEqual(filesAsked('save it to my desktop as stl and step'), ['stl', 'step']);
  assert.deepEqual(filesAsked('save it as stl and step on my computer'), ['stl', 'step']);
  assert.equal(fileRefused('save it to my desktop as a pdf'), fileRefused('save it as a pdf'));
  for (const said of ['Save it to my desktop', 'Save the step on my desktop', 'Save it as an STL on the lid', 'Save it as an STL on my desktop and make it wider', 'Put the STL on my desktop', 'Make a stand on the desktop']) assert.equal(fileAsked(plainWords(said)), null, said);
});

test('what a file is for says which kind to save', () => {
  const cases = {
    stl: ['for printing', 'for 3D printing', 'for 3-D printing.', 'for three d printing', 'for 3 d printing', 'for the printer', 'for the 3D printer', 'for my printer', 'for my three-d printer', 'to print', 'to 3D print'],
    step: ['for Fusion', 'for Fusion 360', 'for fusion three sixty', 'for SolidWorks', 'for solid works', 'for Onshape', 'for on shape', 'for FreeCAD', 'for free cad', 'for CAD', 'for C.A.D.', 'as a CAD file', 'as a c a d file'],
  };
  for (const [format, uses] of Object.entries(cases)) for (const use of uses) {
    assert.equal(fileNamed(withoutStart(plainWords(`Um, ${use}, please.`))), format, use);
    for (const start of ['Save', 'Export it', 'Download this', 'Save that', 'Okay, can you save the model', 'export the part', 'Save the file']) {
      const said = `${start} ${use}`;
      assert.equal(fileAsked(withoutStart(plainWords(said))), format, said);
    }
  }
  for (const said of ['Make it stronger for printing', 'Leave a gap for the printer', 'Save some room for the printer', 'Save space for printing', 'Save the lid for printing', 'Save it for later', 'Save it for the lid', 'Save it for printing and make it wider', 'Save it for the printer on the left', "Don't save it for printing", 'It is for 3D printing', 'Export it for fusion of the two halves', 'It has to print flat', 'A case for my printer', 'A CAD file']) {
    assert.equal(fileAsked(plainWords(said)), null, said);
    assert.equal(fileNamed(plainWords(said)), null, said);
  }
  for (const said of ['for printing', 'for Fusion', 'as a CAD file']) assert.equal(fileAsked(plainWords(said)), null, said);
});

test('asking to print the model asks for an STL, and words about the part or a question do not', () => {
  const plain = (said) => withoutStart(plainWords(said));
  for (const said of ['Print it', 'Print this.', 'print that', 'Print the part', 'print the model', 'Okay, print my model please', '3D print it', '3D print this', '3-D print the part', 'three d print it', 'Can you print it, please?', "Let's print it", 'I want to print it', 'I want to 3D print this', "I'd like to print the part now", 'We need to print this', "I'm ready to print it", 'Get it ready to print', 'get it ready for printing', 'Get the model ready for 3D printing', 'make it ready for the printer', 'I want to get this ready to print', 'Send it to my printer', 'send this to the 3D printer', 'I want to send the part to my printer', 'I need a file for my printer', 'Can I get a file for 3D printing?', 'Give me the file to print', 'Make a file for the printer']) {
    assert.equal(fileAsked(plain(said)), 'stl', said);
    assert.equal(printAsked(plain(said)), true, said);
  }
  for (const said of ['Print the name on the lid', 'Print JAMES on the front', 'Print it on the lid', 'Print this on the front', 'It will be printed in PLA', 'Can I print this?', 'Could I 3D print it?', 'How do I print it?', 'Should I print this?', 'Will it print?', "Don't print it", "I don't want to print it", 'I want to print my name on it', 'I want to print it in one piece', 'Print it and make it wider', 'Print the part number on the back', 'Get it ready for the screws', 'Print', 'The print is on the left', 'Send it to the left', 'Send it to my printer and make it wider', "Don't send it to my printer", 'I need a case for my printer', 'I need a file holder for my printer', 'I need a file', 'Make room for my printer']) {
    assert.equal(fileAsked(plain(said)), null, said);
    assert.equal(printAsked(plain(said)), false, said);
  }
  for (const said of ['Save it as an STL', 'Save it for 3D printing']) assert.equal(printAsked(plain(said)), false, said);
});

test('two or more kinds of file in one sentence are read in the order said', () => {
  const asked = (said) => filesAsked(withoutStart(plainWords(said)), null, said);
  const cases = {
    'stl step': ['Save it as an STL and a STEP', 'save it as STL and STEP.', 'Okay, can you save it as STL and STEP, please?', 'Yeah, save it as an S.T.L. and an S.T.E.P.', 'save it as s t l and s t e p', 'Save it as STL, STEP', 'Save it as both STL and STEP', 'save it both as an STL and as a STEP', 'Export the STL and STEP files', 'save it in STL and STEP format', 'Give me the STL and the STEP', 'I need an STL and a STEP file', 'Save it for printing and for Fusion', 'Save it for 3D printing and as a CAD file', 'save it as an STL and save it as a STEP', 'save it as an STL and also as a STEP'],
    'step stl': ['save it as STEP and STL', 'save both the STEP and the STL', 'Save the step and the STL', 'Save the STEP, and the STL'],
    'stl json': ['export the STL and the project', 'Export the STL and save my work'],
    'step stl glb': ['Save it as STEP, STL and GLB', 'save it as STEP, STL, and GLB', 'save it as step stl and glb', 'Save the STEP, the STL and the GLB'],
    'stl 3mf': ['Save it as STL and 3MF', 'save it as stl 3mf', 'save it as an STL and a three m f'],
    'json film stl': ['Save the project, the animation and the STL', 'save the project, film and STL'],
    'pieces step': ['Save the pieces side by side and the STEP'],
  };
  for (const [formats, sentences] of Object.entries(cases)) for (const said of sentences) assert.deepEqual(asked(said), formats.split(' '), said);
  for (const said of ['Save the step and the hole', 'Save the hole and the step', 'Save it as an STL', 'Save the step', 'Save it as STL and OBJ', 'Save it as an OBJ and an STL', 'Save it as STL, STEP and PDF', 'Save it as STL and STL', 'Save it as an STL and make it wider', 'Save it as STL and STEP and make it wider', 'Save the video project', 'Save the video project and the STL', 'Save the step and the project box', "Don't save it as STL and STEP", 'STL and STEP', 'The STL and the STEP', 'Save it and the STL', 'Save both', 'Save it as phone stand and STL', 'Print it and save it as STEP', 'Both the step and the film are 3 mm high']) assert.equal(asked(said), null, said);
  const work = { ...emptyPart(), features: [{ id: 'work', type: 'extrude' }] };
  assert.deepEqual(filesAsked('save my work and the stl'), ['json', 'stl']);
  assert.equal(filesAsked('save my work and the stl', work), null);
});

test('asking for each piece, or for the pieces separately, saves them apart, and to print them too', () => {
  const plain = (said) => withoutStart(plainWords(said));
  for (const verb of ['Save', 'Export', 'Download']) {
    for (const which of ['each piece', 'every piece', 'each piece as an STL', 'every piece as an S.T.L. file', 'each piece separately', 'each piece on its own', 'each piece separately as an STL', 'the pieces separately', 'the pieces on their own', 'all the pieces', 'all of the pieces', 'all the pieces separately']) {
      const said = `${verb} ${which}`;
      assert.equal(fileAsked(plain(said)), 'pieces', said);
      assert.equal(printAsked(plain(said)), false, said);
    }
  }
  for (const said of ['Print the pieces', 'Print all the pieces.', 'Print each piece', 'print every piece separately', '3D print the pieces', 'Okay, can you print all the pieces, please?', 'I want to print each piece']) {
    assert.equal(fileAsked(plain(said)), 'pieces', said);
    assert.equal(printAsked(plain(said)), true, said);
  }
  for (const said of ['Save each piece as a STEP', 'Save every piece as a GLB', 'Save the pieces separately as a STEP', 'Export all the pieces as a STEP file', 'Save each piece as an OBJ', 'Save each piece and make it wider', 'Save all the pieces on the left', 'Print each piece in red', 'Print the name on each piece', 'Print the pieces and make them wider', "Don't print the pieces", 'Can I print the pieces?']) {
    assert.equal(fileAsked(plain(said)), null, said);
    assert.equal(printAsked(plain(said)), false, said);
  }
});

test('a kind of file that cannot be made is answered with the closest one that can', () => {
  const [printing, cad, all] = ['Say "save it as an STL" or "save it as a 3MF" for 3D printing.', 'Say "save it as a STEP" for CAD programs.', 'I can save STEP, STL, 3MF, GLB or a project.'];
  const kinds = {
    [`I cannot make an OBJ. ${printing}`]: ['OBJ', '.obj', 'O.B.J.', 'o b j'],
    [`I cannot make a DXF. ${cad}`]: ['DXF', 'd x f'],
    [`I cannot make a DWG. ${cad}`]: ['DWG', 'd-w-g'],
    [`I cannot make an IGES. ${cad}`]: ['IGES', 'IGS', 'i g e s'],
    [`I cannot save a PDF. ${all}`]: ['PDF', 'p d f'],
    [`I cannot save an SVG. ${all}`]: ['SVG', 's v g'],
    [`I cannot save a drawing. ${all}`]: ['drawing'],
    [`I cannot save a picture. ${all}`]: ['picture', 'image', 'screenshot', 'screen shot', 'PNG', 'p n g', 'JPEG', 'JPG', 'j p g', 'j p e g'],
  };
  for (const [answer, names] of Object.entries(kinds)) for (const name of names) {
    for (const said of [`Save it as a ${name}`, `Okay, can you export this as an ${name} file, please?`, `Download the model as ${name}`, `Save that in ${name} format`, `Export the part to ${name}`, `Save a ${name}`, `Export the ${name} file`, `Save an ${name} of it`, `Download a ${name} of the part.`, `I want an ${name}`, `I'd like the ${name} file`, `Can I get a ${name}?`, `Get me the ${name}`, `Send me a ${name} of it`, `Give me the ${name}`, `Make an ${name} file`]) {
      const plain = withoutStart(plainWords(said));
      assert.equal(fileRefused(plain), answer, said);
      assert.equal(fileAsked(plain), null, said);
    }
  }
  for (const said of ['Add a picture frame', 'Save the drawing area for later', 'Save it as a picture frame', 'Save a picture of the lid on the left', 'Save room for a picture', 'Save the image on the lid', 'Put an image on it', 'A picture', '3MF', "Don't save a picture", 'Save it as a 3MF', 'Save it as an OBJ and make it wider', 'Save 3 mm', 'Save it', 'Save it as an STL', 'Save the project', 'Make a drawing', 'Create an image on the lid', 'I want a picture frame', 'I want the drawing bigger', 'Get the picture off the lid']) assert.equal(fileRefused(withoutStart(plainWords(said))), null, said);
});

test('a kind of file is read from a sentence that names nothing else', () => {
  const cases = {
    step: ['STEP', 'step please', 'as STEP', 'STEP file', 'The step.', 'S.T.E.P.', 's t e p'],
    stl: ['STL', 'the STL', 'an STL please', 'as an STL file', 's t l', 'S-T-L', 'S. T. L.', 'Um, STL', 'No, the STL', 'No, wait, STL'],
    '3mf': ['3MF', 'the 3MF', 'three mf', 'as a 3-m-f file'],
    json: ['project', 'The project.', 'the project file', 'as a project'],
  };
  for (const [format, sentences] of Object.entries(cases)) for (const said of sentences) assert.equal(fileNamed(withoutStart(plainWords(said))), format, said);
  for (const said of ['The step is 3 mm high', 'the step on the left', 'two steps', 'STL and make it wider', 'project it forward', 'Project it onto the lid', 'the file', 'Save it', 'Um', '']) assert.equal(fileNamed(plainWords(said)), null, said);
});

test('the unit to show sizes in is asked for in a whole sentence', () => {
  const starts = ['use', 'switch to', 'change to', 'go back to', 'show it in', 'in', 'can I see it in', 'let me see the sizes in', 'can we use', 'show the sizes in', 'show me the sizes in', 'change the units to', 'switch the units to',
    'show', 'show me', 'I want', 'I want it in', 'I want to see', 'I want to see it in', 'work in', 'I want to work in', 'go to', 'put it in', 'display it in', 'convert it to'];
  const units = { in: ['inches', 'inch', 'imperial'], mm: ['millimetres', 'millimeters', 'mm', 'metric'] };
  for (const [unit, names] of Object.entries(units)) for (const start of starts) for (const name of names) assert.equal(unitsAsked(plainWords(`${start} ${name}`)), unit, `${start} ${name}`);
  assert.equal(unitsAsked(withoutStart(plainWords('No, wait, show it in inches, please.'))), 'in');
  for (const said of ['In inches please', 'Can I see it in inches?']) assert.equal(unitsAsked(plainWords(said)), 'in', said);
  for (const said of ['Make it 5 inches', 'In inches it is 5', 'Change it to 3 mm', 'Change to 3 mm', 'Use 5 inches', 'Show it in inches and make it wider', 'Use metric screws', 'Go back', 'Show it', 'Inches', 'mm',
    'I want 5 inches', 'Move it in 2 inches', 'Put it in 2 inches', 'I want metric screws', 'Go to the back']) assert.equal(unitsAsked(plainWords(said), said), null, said);
  for (const [said, unit] of [['Inches, please.', 'in'], ['Please, inches', 'in'], ['imperial please', 'in'], ['Millimetres please', 'mm'], ['metric please', 'mm']]) {
    assert.equal(unitsAsked(plainWords(said), said), unit, said);
    assert.equal(unitsAsked(plainWords(said)), null, said);
  }
  for (const said of ['5 inches please', 'Metric screws please', 'cm please', 'No, inches please']) assert.equal(unitsAsked(withoutStart(plainWords(said)), said), null, said);
});

test('the units are asked for without "it" or "the", and with other words for the sizes', () => {
  const asks = ['show in', 'show me in', 'display in', 'can I see in', 'convert to', 'convert all sizes to', 'convert the dimensions to', 'put the measurements in',
    ...['sizes', 'all sizes', 'all the sizes', 'all of the sizes', 'dimensions', 'the dimensions', 'measurements', 'the measurements'].flatMap((sizes) => [`show ${sizes} in`, `show me ${sizes} in`, `display ${sizes} in`])];
  const units = { inches: 'in', mm: 'mm', millimetres: 'mm', cm: null, metres: null, feet: null };
  for (const ask of asks) for (const [name, unit] of Object.entries(units)) {
    const said = `${ask} ${name}`;
    assert.equal(unitsAsked(plainWords(said), said), unit, said);
    assert.equal(otherUnitsAsked(plainWords(said), said), unit === null, said);
  }
  for (const said of ['Make it 5 inches', 'How long is it in inches', 'What are the dimensions in inches', 'Show the feet', 'Show me the feet', 'Put in feet', 'Show in 5 inches', 'Show the lid in inches',
    'Show the sizes', 'Convert the lid to inches', 'Show sizes in inches and make it wider']) {
    assert.equal(unitsAsked(plainWords(said), said), null, said);
    assert.equal(otherUnitsAsked(plainWords(said), said), false, said);
  }
});

test('a unit that the page does not show is asked for in a whole sentence', () => {
  for (const said of ['Show it in centimetres', 'use cm', 'Switch to feet', 'In centimeters, please', 'Can I see it in metres?', 'show me the sizes in meters',
    'Show centimetres', 'I want cm', 'I want to see it in feet', 'Work in feet', 'Go to centimetres', 'Put it in cm', 'Display it in feet', 'Convert it to feet', 'Centimetres please']) {
    assert.equal(otherUnitsAsked(plainWords(said), said), true, said);
    assert.equal(unitsAsked(plainWords(said), said), null, said);
  }
  for (const said of ['Make it 5 cm', 'Use 5 cm', 'Change it to 5 cm', 'In 5 cm', 'Use rubber feet', 'Show the feet', 'Show it in inches', 'use mm', 'cm', 'Show it in cm and make it wider',
    'I want 5 cm', '5 cm please', 'I want feet', 'Show feet', 'Feet please', 'Inches please']) assert.equal(otherUnitsAsked(plainWords(said), said), false, said);
});

test('a longer sentence is split where its first half ends', () => {
  const cases = {
    'Undo that and make the wall 3 mm': ['Undo that', 'make the wall 3 mm'],
    'Undo that and then make the wall 3.5 mm.': ['Undo that', 'make the wall 3.5 mm.'],
    'Undo that, then make it wider': ['Undo that', 'make it wider'],
    'Undo that. The wall should be 3 mm.': ['Undo that', 'The wall should be 3 mm.'],
    'No, wait, undo that, and make the wall 3 mm': ['undo that', 'make the wall 3 mm'],
    'Undo the last two changes and make it wider': ['Undo the last two changes', 'make it wider'],
    'Open the lid and show me the inside': ['Open the lid', 'show me the inside'],
    'Open the lid, show me the inside and make the wall 3 mm': ['Open the lid', 'show me the inside and make the wall 3 mm'],
    'Open the drawer an inch and a half and show me the inside': ['Open the drawer an inch and a half', 'show me the inside'],
    'Turn the crank 90 degrees and show me the inside': ['Turn the crank 90 degrees', 'show me the inside'],
    'Turn the model to the left and make it wider': ['Turn the model to the left', 'make it wider'],
    'Go back one step and make it wider': ['Go back one step', 'make it wider'],
    'Hide the lid and show me the back': ['Hide the lid', 'show me the back'],
    'Open the lid and the drawer and show me the back': ['Open the lid and the drawer', 'show me the back'],
    'Close both the lid and the drawer, then make the wall 3 mm': ['Close both the lid and the drawer', 'make the wall 3 mm'],
    'Open the lid and make the wall 3 mm': ['Open the lid', 'make the wall 3 mm'],
    'Bring back the lid and make it 3 mm thick': ['Bring back the lid', 'make it 3 mm thick'],
    'Bring back the lid and the spring and show me the back': ['Bring back the lid and the spring', 'show me the back'],
    'Bring the lid, the spring and the base back and make the wall 3 mm': ['Bring the lid, the spring and the base back', 'make the wall 3 mm'],
    'Hide the lid, the spring and the base and show me the back': ['Hide the lid, the spring and the base', 'show me the back'],
  };
  for (const [said, halves] of Object.entries(cases)) assert.deepEqual(splitSentence(said), halves, said);
});

test('an ending that fits is cut off, whatever comes before it', () => {
  const cases = {
    'add a slot in the lid and save it': ['add a slot in the lid', 'save it'],
    'Add a slot, round the edges, and then save it': ['Add a slot, round the edges', 'save it'],
    'Make it red, except the lid, and save it': ['Make it red, except the lid', 'save it'],
    'Can you add a slot? Then save it': ['Can you add a slot?', 'save it'],
    'save it': null,
    'Okay, save it': null,
    'save it and add a slot': null,
    'add a slot and save it for later': null,
  };
  for (const [said, halves] of Object.entries(cases)) assert.deepEqual(splitBefore(said, (rest) => rest === 'save it'), halves, said);
});

test('a sentence whose halves belong together is not split', () => {
  for (const said of [
    'Undo that.', 'Undo that and', 'Make the wall 3.5 mm', 'Undo one and a half steps', 'Open the drawer an inch and a half', 'Undo the two holes and the slot',
    'Go back and make it wider', 'No, go back, and make it wider', 'Open the lid and the drawer', 'Open the lid, the drawer and the box', 'Bring back the lid and the spring', 'Bring the lid and the spring back',
    'Show me the front and back of the model', 'Show me the front and then the back', 'Undo that and the hole on the left',
    'Undo that, but keep the hole', 'Open the lid and make it 5 mm thick', 'Shut the lid and make it 5 mm thick', 'Swing the lid open and make it 5 mm thick',
    'Slide the tray out and make it longer', 'Pull out the tray and make it longer', 'Slide the tray in and out', 'Pull it out and back in', 'Turn the crank 90 degrees and make it longer',
    'Lift up the lid and make it 5 mm thick', 'Lower the lid and make it 5 mm thick', 'Flip the lid open and make it 5 mm thick', 'Close up the lid and make it 5 mm thick',
  ]) assert.equal(splitSentence(said), null, said);
});

test('the pieces to bring back are found with "back" before or after them', () => {
  const known = ['lid', 'spring', 'base', 'seat back', 'nut and bolt'];
  const brought = (text) => piecesBrought(plainWords(text), text, (names) => names.every((name) => known.includes(name)));
  const cases = {
    'Bring back the lid.': ['lid'],
    'Okay, bring the lid back again, please.': ['lid'],
    'Bring back the lid and the spring': ['lid', 'spring'],
    'Bring the lid, the spring and base back, please.': ['lid', 'spring', 'base'],
    'Bring the seat back back': ['seat back'],
    'Bring back the seat back': ['seat back'],
    'Bring the nut and bolt back': ['nut and bolt'],
    'Bring back the handle': null,
    'Bring the lid and the handle back': null,
    'Bring the lid': null,
    'Bring the lid back to 3 mm': null,
    'Bring it back': null,
  };
  for (const [said, names] of Object.entries(cases)) assert.deepEqual(brought(said), names, said);
});

test('a moving piece is found by its joint, its group or the name of the whole part', () => {
  const p = { ...emptyPart(), name: 'Desk Stapler', features: [{ id: 'cover', group: 'lid' }, { id: 'bar', group: 'push_lever' }], joints: [{ id: 'lid_hinge', group: 'lid' }, { id: 'lever_hinge', group: 'push_lever' }] };
  const found = (name) => jointsNamed(name, p).map((j) => j.group);
  assert.deepEqual(found('lid'), ['lid']);
  assert.deepEqual(found('lid hinge'), ['lid']);
  assert.deepEqual(found('push lever'), ['push_lever']);
  assert.deepEqual(found('desk stapler'), ['lid', 'push_lever']);
  assert.deepEqual(found('gap by 2 mm'), []);
  p.features[0].off = true;
  assert.deepEqual(found('lid'), [], 'a hidden piece does not move');
  assert.deepEqual(found('desk stapler'), ['push_lever']);
  assert.deepEqual(jointsNamed('lid', { name: 'Lid', params: {}, features: [] }), []);
});

test('a moving piece is also found by a word of its group or a step on it, after exact names and the name of the whole part', () => {
  const joint = (group, type) => ({ id: `${group}_joint`, type, group, min: 0, max: 90, now: 30 });
  const p = {
    ...emptyPart(),
    name: 'Cabinet',
    features: [
      { id: 'cover', group: 'top_lid', label: 'Clear cover' }, { id: 'slot', type: 'pocket', group: 'top_lid' }, { id: 'notch', type: 'box', op: 'cut', group: 'top_lid' },
      { id: 'panel', group: 'left_door' }, { id: 'sheet_stop', group: 'paper_tray' }, { id: 'window', group: 'body' },
    ],
    joints: [joint('top_lid'), joint('left_door'), joint('paper_tray', 'slide')],
  };
  const found = (name) => jointsNamed(name, p).map((j) => j.group);
  const cases = {
    lid: ['top_lid'], 'clear cover': ['top_lid'], cover: ['top_lid'], door: ['left_door'], 'door left': ['left_door'], panel: ['left_door'], tray: ['paper_tray'], 'sheet stop': ['paper_tray'],
    window: [], or: [], sheet: [], 'right door': [], 'screw hole in the lid': [], 'lid halfway': [], slot: [], notch: [],
  };
  for (const [name, want] of Object.entries(cases)) assert.deepEqual(found(name), want, name);
  const moved = (read, said) => read(said, p) && [read(said, p).joints.map((j) => j.group).join(), ...read(said, p).places];
  assert.deepEqual(moved(openedPartly, 'open the lid halfway'), ['top_lid', 45]);
  assert.deepEqual(moved(openedPartly, 'close the door to 20 degrees'), ['left_door', 20]);
  assert.deepEqual(moved(slidTo, 'slide the tray out'), ['paper_tray', 90]);
  assert.equal(openedPartly('open the window halfway', p), null);
  assert.equal(slidTo('slide the door out', p), null, 'a hinge does not slide');

  p.features.push({ id: 'flap', group: 'cabinet_flap' }, { id: 'pane', group: 'right_door' });
  p.joints.push(joint('cabinet_flap', 'slide'), joint('right_door'));
  assert.deepEqual(found('door'), ['left_door', 'right_door'], 'both are doors');
  assert.deepEqual(found('right door'), ['right_door']);
  assert.deepEqual(found('cabinet'), ['top_lid', 'left_door', 'right_door'], 'the whole part, not the flap');
  p.features.push({ id: 'inner', group: 'lid' });
  p.joints.push(joint('lid'));
  assert.deepEqual(found('lid'), ['lid'], 'an exact name comes first');
});

test('a gripper opens and closes by any of the words for one', () => {
  const partOf = (groups, joints, more) => ({ ...emptyPart(), name: 'Arm', features: groups.map((group) => ({ id: `${group}_body`, group })), joints: joints.map(([id, group, on]) => ({ id, group, on, type: 'hinge', min: 0, max: 40, now: 0 })), ...more });
  const found = (name, p) => jointsNamed(name, p).map((j) => j.id).join();
  const arm = partOf(['base', 'upper_arm', 'jaw'], [['shoulder', 'upper_arm'], ['gripper', 'jaw', 'upper_arm']]);
  for (const name of ['gripper', 'jaw', 'jaws', 'claw', 'fingers', 'grabber', 'pincers', 'tongs']) assert.equal(found(name, arm), 'gripper', name);
  for (const name of ['hand', 'claw hole', 'gap']) assert.equal(found(name, arm), '', name);
  assert.equal(found('shoulder and the claw', arm), 'shoulder,gripper');
  assert.deepEqual(openedPartly('open the claw halfway', arm).places, [20]);
  assert.equal(withThe('close claw', 'close claw', arm), 'close the claw');
  assert.equal(severalNamed('claw', arm), null, '"the claw is"');
  assert.deepEqual(severalNamed('jaws', arm), ['jaws'], '"the jaws are"');

  // Only movements: nothing is removed or hidden by another word, and turning is mostly about the wrist.
  assert.deepEqual(stepsNamed('claw', arm), []);
  assert.equal(removalNamed(['claw'], arm), null);
  assert.equal(turnedTo('turn the claw 20 degrees', arm), null);

  const fingers = [['left_finger', 'left_finger'], ['right_finger', 'right_finger']];
  const two = partOf(['palm', 'left_finger', 'right_finger'], fingers);
  assert.equal(found('jaws', two), 'left_finger,right_finger');
  assert.equal(found('claw', two), '', 'one of two');
  const tied = { ...two, ties: [{ id: 'both', joints: ['left_finger', 'right_finger'], ratio: -1 }] };
  for (const name of ['jaws', 'claw', 'fingers']) assert.equal(found(name, tied), 'left_finger', name);

  const wrist = partOf(['gripper', 'jaw'], [['wrist_roll', 'gripper'], ['pinch', 'jaw', 'gripper']]);
  assert.equal(found('claw', wrist), 'pinch', 'the wrist only turns it');
  const lift = partOf(['gripper', 'jaw'], [['lift', 'gripper'], ['pinch', 'jaw', 'gripper']]);
  for (const name of ['claw', 'fingers']) assert.equal(found(name, lift), '', 'one carries the other');

  const labelled = (label, more) => ({ ...partOf(['tip'], [['pinch', 'tip']]), features: [{ id: 'tip_body', group: 'tip', label, ...more }] });
  assert.equal(found('claw', labelled('Left jaw')), 'pinch');
  assert.equal(found('claw', labelled('Finger grip')), '');
  assert.equal(found('claw', labelled('Finger', { op: 'cut' })), '');
});

test('another word for a gripper gives way to what is really called so', () => {
  const joint = (id, group) => ({ id, group, type: 'hinge', min: 0, max: 40, now: 0 });
  const partOf = (groups, ...joints) => ({ ...emptyPart(), features: groups.map((group) => ({ id: `${group}_body`, group })), joints });
  const found = (name, p) => jointsNamed(name, p).map((j) => j.id).join();
  const box = partOf(['box', 'lid'], joint('lid_hinge', 'lid'));
  for (const name of ['claw', 'jaws', 'fingers']) assert.equal(found(name, box), '', name);
  assert.equal(found('claw', partOf(['claw', 'tip'], joint('hook', 'claw'), joint('gripper', 'tip'))), 'hook');
  const still = partOf(['claw', 'tip'], joint('gripper', 'tip'));
  assert.equal(found('claw', still), '', 'a claw that does not move');
  assert.equal(found('jaws', still), 'gripper');
  const sized = { ...partOf(['tip'], joint('gripper', 'tip')), params: { claw: { label: 'Claw', value: 20, unit: 'mm' } } };
  assert.equal(found('claw', sized), '', 'a size');
});

test('a list, a plural, "both" and "everything" mean several moving pieces', () => {
  const joint = (group, type = 'hinge') => ({ id: `${group}_joint`, type, group, min: 0, max: 90, now: 0 });
  const partOf = (groups, ties) => ({ ...emptyPart(), features: groups.map((group) => ({ id: `${group}_body`, group })), joints: groups.map((g) => joint(g, g === 'drawer' ? 'slide' : 'hinge')), ties });
  const found = (name, p) => jointsNamed(name, p).map((j) => j.group).join();
  const four = partOf(['lid', 'drawer', 'left_door', 'right_door']);
  const cases = {
    'lid and the drawer': 'lid,drawer', 'lid and drawer': 'lid,drawer', 'lid the drawer and the left door': 'lid,drawer,left_door', 'lid and the lid': 'lid',
    doors: 'left_door,right_door', 'both doors': 'left_door,right_door', 'both the doors': 'left_door,right_door', 'both of the doors': 'left_door,right_door', 'left and right doors': 'left_door,right_door', 'left and the right door': 'left_door,right_door',
    'lid and the doors': 'lid,left_door,right_door', 'both doors and the drawer': 'left_door,right_door,drawer', 'both the lid and the drawer': 'lid,drawer',
    everything: 'lid,drawer,left_door,right_door',
    both: '', lids: '', 'both lids': '', 'both lid': '', 'both the lid and the doors': '', 'lid and the handle': '', 'handle and the lid': '', 'lid handle and drawer': '', 'lid and': '', 'lid drawer': '', and: '', windows: '',
  };
  for (const [name, want] of Object.entries(cases)) assert.equal(found(name, four), want, name);

  assert.equal(found('both', partOf(['lid', 'drawer'])), 'lid,drawer');
  const three = partOf(['left_door', 'right_door', 'back_door']);
  assert.equal(found('doors', three), 'left_door,right_door,back_door');
  for (const name of ['both doors', 'both']) assert.equal(found(name, three), '', `${name} of three`);
  assert.equal(found('shelves', partOf(['top_shelf', 'low_shelf'])), 'top_shelf,low_shelf');
  assert.equal(found('doors', partOf(['doors', 'left_door'])), 'doors', 'an exact name comes first');
  assert.equal(found('nut and bolt', partOf(['nut_and_bolt', 'lid'])), 'nut_and_bolt');

  const mirrored = partOf(['left_door', 'right_door', 'lid'], [{ id: 'gears', joints: ['left_door_joint', 'right_door_joint'], ratio: -1 }]);
  for (const name of ['doors', 'both doors', 'left door and the right door']) assert.equal(found(name, mirrored), 'left_door', `${name}: the tie moves the other`);
  assert.equal(found('everything', mirrored), 'left_door,lid');
  assert.equal(found('right door and the lid', mirrored), 'right_door,lid');
  assert.equal(found('everything', partOf(['crank', 'rod', 'piston'], [{ id: 'pin', groups: ['rod', 'piston'], at: [0, 0, 0] }])), 'crank');

  const halfway = (said) => openedPartly(said, four) && [openedPartly(said, four).name, ...openedPartly(said, four).places];
  assert.deepEqual(halfway('open both doors halfway'), ['both doors', 45, 45]);
  assert.deepEqual(halfway('open the lid and the drawer halfway'), ['lid and the drawer', 45, 45]);
  assert.equal(halfway('open both halfway'), null);
  assert.equal(asOpenOrClose('shut both doors', four), 'close both doors');
  assert.equal(asOpenOrClose('open everything up', four), 'open everything');
  assert.deepEqual(severalNamed('lid and drawer', four), ['lid', 'drawer']);
  assert.equal(severalNamed('left door', four), null);
});

test('a piece that is out is found by its name, a word of it, or a step on it', () => {
  const p = { ...emptyPart(), features: [{ id: 'cover', group: 'top_lid', label: 'Clear cover' }, { id: 'foam', group: 'insert' }] };
  const found = (name, out = ['top_lid', 'insert']) => outNamed(name, p, out);
  assert.deepEqual(found('top lid'), ['top_lid']);
  assert.deepEqual(found('lid'), ['top_lid']);
  assert.deepEqual(found('clear cover'), ['top_lid']);
  assert.deepEqual(found('insert'), ['insert']);
  assert.deepEqual(found('screw hole in the lid'), [], 'this is about something else');
  assert.deepEqual(found('lid', ['insert']), [], 'it is in its place');
  assert.deepEqual(found('lid', ['top_lid', 'lid']), ['lid']);
});

test('a name means all steps of a piece, or one step with just that name', () => {
  const p = { ...emptyPart(), features: [{ id: 'body' }, { id: 'cover', group: 'top_lid', label: 'Clear cover' }, { id: 'knob', group: 'top_lid' }, { id: 'foam', group: 'insert' }] };
  const found = (name) => stepsNamed(name, p).map((f) => f.id);
  assert.deepEqual(found('top lid'), ['cover', 'knob']);
  assert.deepEqual(found('lid'), ['cover', 'knob']);
  assert.deepEqual(found('clear cover'), ['cover'], 'not the rest of its piece');
  assert.deepEqual(found('body'), ['body']);
  assert.deepEqual(found('back'), []);
  assert.deepEqual(found('screw hole in the lid'), [], 'this is about something else');
  p.features.push({ id: 'rim', group: 'lid' });
  assert.deepEqual(found('lid'), ['rim'], 'the whole name goes before a word of it');
});

test('a piece alone keeps its own cuts, and a cut is no piece', () => {
  const p = { ...emptyPart(), features: [{ id: 'body', type: 'extrude' }, { id: 'hole', type: 'hole' }, { id: 'cover', type: 'extrude', group: 'top_lid' }, { id: 'knob', type: 'cylinder', group: 'top_lid' }, { id: 'slot', type: 'extrude', op: 'cut', group: 'top_lid' }, { id: 'coil', type: 'spring', group: 'spring' }] };
  const rest = (name) => aloneNamed(name, p)?.rest.map((f) => f.id).join() ?? null;
  assert.equal(rest('lid'), 'body,hole,coil');
  assert.equal(rest('body'), 'cover,knob,slot,coil', 'its hole stays');
  assert.equal(rest('knob'), 'body,hole,cover,slot,coil');
  assert.equal(rest('spring'), 'body,hole,cover,knob,slot');
  for (const name of ['hole', 'slot', 'back']) assert.equal(rest(name), null, name);
});

test('one piece to save is read from the whole sentence, with the kind of file if that is said', () => {
  const p = { ...emptyPart(), features: [{ id: 'body', type: 'extrude' }, { id: 'hole', type: 'hole' }, { id: 'cover', type: 'extrude', group: 'top_lid' }] };
  const asked = (said) => pieceFileAsked(withoutStart(plainWords(said)), p);
  const cases = {
    stl: ['Save the lid as an STL', 'save only the lid as STL', 'Okay, can you export just the lid as an S.T.L. file, please?', 'download the lid in STL format', 'save the lid for 3D printing'],
    step: ['Export only the lid as STEP', 'export the lid to STEP', 'save the lid for Fusion', 'save the lid as a CAD file'],
    glb: ['Save the lid as a GLB'],
    '3mf': ['Save the lid as a 3MF', 'export only the lid as a three m f'],
    null: ['Save the lid', 'export only the lid'],
  };
  for (const [format, sentences] of Object.entries(cases)) for (const said of sentences) assert.deepEqual(asked(said), { piece: 'lid', format: format === 'null' ? null : format }, said);
  assert.deepEqual(asked('save the top lid as an STL'), { piece: 'top lid', format: 'stl' });
  for (const said of ['Save it as an STL', 'Save the part as an STL', 'Save the model', 'Save the project', 'Save the pieces side by side', 'Save the animation', 'Save the hole as an STL', 'Save the handle as an STL', 'Save the lid as a project', 'Save the lid as an STL and make it wider', "Don't save the lid", 'Save some room for the lid', 'The lid as an STL']) assert.equal(asked(said), null, said);
});

test('asking to print one piece asks for its STL, and words about the part or a question do not', () => {
  const p = { ...emptyPart(), features: [{ id: 'body', type: 'extrude' }, { id: 'hole', type: 'hole' }, { id: 'cover', type: 'extrude', group: 'top_lid' }, { id: 'arm', type: 'extrude', group: 'phone_holder' }, { id: 'plate', type: 'extrude', group: 'design_plate' }] };
  const asked = (said) => pieceFileAsked(withoutStart(plainWords(said)), p);
  for (const piece of ['lid', 'top lid', 'phone holder', 'body', 'design plate']) {
    for (const said of [`Print the ${piece}`, `3D print the ${piece}.`, `three d print the ${piece}`, `print only the ${piece}`, `Print just the ${piece}`, `I want to print the ${piece}`, `I want to 3D print only the ${piece}`, `We'd like to print just the ${piece} now`, `I'm ready to print the ${piece}`, `Okay, can you print the ${piece}, please?`]) {
      assert.deepEqual(asked(said), { piece, format: 'stl', toPrint: true }, said);
    }
    for (const said of [`Print the name on the ${piece}`, `Print JAMES on the ${piece}`, `Print the ${piece} in red`, `Can I print the ${piece}?`, `Should I print the ${piece}?`, `How do I print the ${piece}?`, `Don't print the ${piece}`, `I don't want to print the ${piece}`, `Print the ${piece} and make it wider`, `Print the ${piece} upside down`, `The ${piece} will be printed`]) assert.equal(asked(said), null, said);
  }
  for (const said of ['Print the handle', 'Print the hole', 'Print the design', 'Print it', 'Print the part', 'Print only the model']) assert.equal(asked(said), null, said);
});

test('several pieces to save or print are read from one list, and one unknown name spoils it', () => {
  const piece = (id) => ({ id, type: 'extrude', group: id });
  const p = { ...emptyPart(), features: [piece('lid'), piece('base'), piece('arm'), piece('nut_and_bolt'), { id: 'slot', type: 'hole', group: 'lid' }] };
  const asked = (said) => pieceFileAsked(withoutStart(plainWords(said)), p, said);
  const both = ['lid', 'base'];
  for (const said of ['Print the lid and the base', 'Okay, print the lid, and the base, please.', 'I want to 3D print only the lid and base']) assert.deepEqual(asked(said), { piece: both, format: 'stl', toPrint: true }, said);
  assert.deepEqual(asked('Save the lid and the base as an STL.'), { piece: both, format: 'stl' });
  assert.deepEqual(asked('Export the lid, the base and the arm as a STEP'), { piece: ['lid', 'base', 'arm'], format: 'step' });
  assert.deepEqual(asked('save the lid and the base'), { piece: both, format: null });
  assert.deepEqual(asked('print the nut and bolt'), { piece: 'nut and bolt', format: 'stl', toPrint: true });
  assert.deepEqual(asked('print the lid, please'), { piece: 'lid', format: 'stl', toPrint: true });
  for (const said of ['Print the lid and the handle', 'Save the lid, the handle and the base as an STL', 'Save the lid and the slot', 'Save the lid and the model', 'Print the lid and the design', 'Print the lid and make it wider', 'Save the lid as an STL and the base as a STEP', "Don't print the lid and the base", 'Can I print the lid and the base?']) assert.equal(asked(said), null, said);
});

test('all but the named pieces is asked for in one sentence, and an unknown name spoils it', () => {
  const piece = (id) => ({ id, type: 'extrude', group: id });
  const p = { ...emptyPart(), features: [piece('lid'), piece('base'), piece('arm')] };
  const asked = (said) => pieceFileAsked(withoutStart(plainWords(said)), p, said);
  const except = ['lid'];
  for (const said of ['Print everything except the lid', 'print all but the lid', 'Okay, print everything, except for the lid, please.', 'I want to 3D print everything but the lid', 'print all the pieces apart from the lid', 'print everything except lid']) assert.deepEqual(asked(said), { piece: { except }, format: 'stl', toPrint: true }, said);
  assert.deepEqual(asked('Save everything except the lid as an STL'), { piece: { except }, format: 'stl' });
  assert.deepEqual(asked('save everything except the lid'), { piece: { except }, format: null });
  assert.deepEqual(asked('Export everything except the lid and the base as a STEP'), { piece: { except: ['lid', 'base'] }, format: 'step' });
  assert.deepEqual(asked('Export everything except the lid, the base and the arm as a STEP'), { piece: { except: ['lid', 'base', 'arm'] }, format: 'step' });
  for (const said of ['Print everything except the handle', 'Print everything except the lid and the handle', 'Save everything except the model as an STL', 'Print everything except the lid and make it wider', "Don't print everything except the lid", 'Can I print everything except the lid?', 'Print everything except the lid in red', 'Hide everything except the lid']) assert.equal(asked(said), null, said);
});

test('all but the named pieces holds the unnamed body and leaves out what is hidden', () => {
  const p = {
    ...emptyPart(),
    name: 'Box',
    features: [{ id: 'body', type: 'extrude' }, { id: 'bore', type: 'hole' }, { id: 'cover', type: 'extrude', group: 'lid' }, { id: 'rim', type: 'fillet', group: 'lid' }, { id: 'foot', type: 'cylinder', group: 'foot', off: true }, { id: 'arm', type: 'extrude', group: 'arm' }, { id: 'grip', type: 'extrude', group: 'arm', off: true }, { id: 'edge', type: 'fillet', group: 'arm' }],
  };
  const before = clone(p);
  const left = (...except) => pieceAlone({ except }, p)?.steps.map((f) => f.id) ?? null;
  assert.deepEqual(left('lid'), ['body', 'bore', 'arm', 'edge']);
  assert.deepEqual(left('body'), ['cover', 'rim', 'arm', 'edge']);
  assert.deepEqual(left('lid', 'arm'), ['body', 'bore']);
  assert.deepEqual(left('foot'), ['body', 'bore', 'cover', 'rim', 'arm', 'edge']);
  assert.deepEqual(left('body', 'lid', 'arm'), [], 'only the hidden foot is left');
  assert.equal(left('lid', 'handle'), null);
  const { part } = pieceAlone({ except: ['lid', 'arm'] }, p);
  assert.equal(fileName(part, 'stl'), 'box-without-lid-and-arm.stl');
  assert.deepEqual(part.features.filter((f) => !f.off).map((f) => f.id), ['body', 'bore']);
  assert.deepEqual(p, before);
});

test('several pieces alone for a file keep all their steps, and only what is not among them stays aside', () => {
  const p = {
    ...emptyPart(),
    name: 'Box',
    features: [{ id: 'body', type: 'extrude' }, { id: 'bore', type: 'hole' }, { id: 'cover', type: 'extrude', group: 'lid', off: true }, { id: 'knob', type: 'cylinder', group: 'lid' }, { id: 'rim', type: 'fillet', group: 'lid' }, { id: 'seat', type: 'pocket', group: 'lid', for: 'magnet' }, { id: 'disc', type: 'copy', group: 'magnet', of: 'coin' }, { id: 'round', type: 'cylinder', group: 'coin' }, { id: 'foot', type: 'cylinder', group: 'foot' }],
  };
  const { part, steps } = pieceAlone(['lid', 'magnet'], p);
  assert.equal(fileName(part, 'stl'), 'box-lid-and-magnet.stl');
  assert.deepEqual(steps.map((f) => f.id), ['cover', 'knob', 'rim', 'seat', 'disc']);
  assert.deepEqual(part.features.filter((f) => f.off).map((f) => f.id), ['body', 'bore', 'foot']);
  assert.deepEqual(part.aside, ['coin']);
  assert.deepEqual(pieceAlone(['body', 'foot'], p).steps.map((f) => f.id), ['body', 'bore', 'foot']);
  assert.deepEqual(pieceAlone(['cover', 'knob'], p).steps.map((f) => f.id), ['cover', 'knob', 'rim', 'seat'], 'together they are the whole lid');
  assert.equal(fileName(pieceAlone(['body', 'lid', 'foot'], p).part, 'step'), 'box-body-lid-and-foot.step');
  assert.equal(pieceAlone(['lid', 'handle'], p), null);
});

test('a piece alone for a file has all its steps, and what it is made from stays aside', () => {
  const p = {
    ...emptyPart(),
    name: 'Box',
    features: [{ id: 'body', type: 'extrude' }, { id: 'cover', type: 'extrude', group: 'lid', off: true }, { id: 'rim', type: 'fillet', group: 'lid' }, { id: 'seat', type: 'pocket', group: 'lid', for: 'magnet' }, { id: 'disc', type: 'copy', group: 'magnet', of: 'coin' }, { id: 'round', type: 'cylinder', group: 'coin' }, { id: 'foot', type: 'cylinder', group: 'foot' }],
  };
  const before = clone(p);
  const { part, steps } = pieceAlone('lid', p);
  assert.deepEqual(p, before);
  assert.equal(fileName(part, 'stl'), 'box-lid.stl');
  assert.deepEqual(steps.map((f) => f.id), ['cover', 'rim', 'seat']);
  assert.deepEqual(part.features.filter((f) => f.off).map((f) => f.id), ['body', 'foot']);
  assert.deepEqual(part.aside, ['magnet', 'coin']);
  assert.deepEqual(pieceAlone('foot', p).part.aside, []);
  assert.equal(pieceAlone('handle', p), null);
});

test('the piece a sentence is about is the only one it names', () => {
  const p = { ...emptyPart(), features: [{ id: 'body', type: 'extrude' }, { id: 'hole', type: 'hole' }, { id: 'cover', type: 'extrude', group: 'top_lid' }] };
  assert.equal(pieceNamed('Make the lid 3 mm thicker.', p), 'lid');
  assert.equal(pieceNamed('Make the hole in the top lid bigger', p), 'top lid');
  assert.equal(pieceNamed('the lid, I mean the top lid', p), 'top lid');
  assert.equal(pieceNamed('put the lid on the body', p), null);
  for (const words of ['zoom in', 'show me the top', 'make the hole bigger']) assert.equal(pieceNamed(words, p), undefined, words);
});

test('a name to remove means one whole group or one step, and nothing that stays may need it', () => {
  const body = { id: 'body', type: 'extrude' };
  const hole = { id: 'hole', type: 'hole' };
  const lid = [{ id: 'cover', type: 'extrude', group: 'top_lid' }, { id: 'knob', type: 'cylinder', group: 'top_lid' }];
  const base = [body, hole, ...lid];
  const found = (name, features = base, joints = []) => {
    const all = removalNamed([name].flat(), { ...emptyPart(), features, joints });
    return all && [...all.steps, ...all.groups.map((g) => `all of ${g}`)].join();
  };
  assert.equal(found('lid'), 'cover,knob,all of top_lid');
  assert.equal(found('hole'), 'hole');
  assert.equal(found('knob'), 'knob');
  assert.equal(found('cover'), null, 'the knob is built on it');
  assert.equal(found('body'), null, 'the hole is cut from it');
  assert.equal(found('handle'), null);
  assert.equal(found('top'), null, 'not the head word of "top lid"');
  assert.equal(found('hole', [body, hole, { ...hole, id: 'hole_2', label: 'Hole' }]), null, 'two steps');
  assert.equal(found('lid', [...base, { ...lid[0], id: 'low', group: 'low_lid' }]), null, 'two groups');
  assert.equal(found('lid', [...base, { ...hole, id: 'lid' }]), null, 'a group and a step elsewhere');
  assert.equal(found('body', [body]), 'body');
  for (const needs of [{ type: 'copy', group: 'other', of: 'top_lid' }, { type: 'pocket', for: 'top_lid' }, { type: 'spring', to: 'top_lid' }]) {
    assert.equal(found('lid', [...base, { id: 'more', ...needs }]), null, needs.type);
  }
  const joint = (id, group, on) => ({ id, group, on });
  assert.ok(found('lid', base, [joint('lid_hinge', 'top_lid', 'arm')]), 'its own joint goes along');
  assert.equal(found('lid', base, [joint('arm_hinge', 'arm', 'top_lid')]), null, 'it carries the arm');

  assert.equal(found(['lid', 'hole']), 'hole,cover,knob,all of top_lid');
  assert.equal(found(['cover', 'knob']), 'cover,knob,all of top_lid', 'nothing is left on the cover');
  assert.equal(found(['lid', 'knob']), 'cover,knob,all of top_lid', 'the knob is on the lid');
  assert.equal(found(['body', 'hole']), 'body,hole');
  assert.equal(found(['lid', 'body']), null, 'the hole is cut from the body');
  assert.equal(found(['lid', 'handle']), null);
  const arm = { id: 'bar', type: 'extrude', group: 'arm' };
  const carried = [joint('arm_hinge', 'arm', 'top_lid')];
  assert.equal(found(['lid', 'arm'], [...base, arm], carried), 'cover,knob,bar,all of top_lid,all of arm', 'what it carries goes too');
  const spring = { id: 'coil', type: 'spring', group: 'spring', to: 'top_lid' };
  assert.equal(found(['lid', 'spring'], [...base, spring]), 'cover,knob,coil,all of top_lid,all of spring');
  assert.equal(found(['lid', 'spring'], [...base, spring, { id: 'twin', type: 'copy', group: 'twin', of: 'spring' }]), null, 'the copy stays');
});

test('"all the holes" means every step that the name fits, unless one more may be meant', () => {
  const step = (id, more) => ({ id, type: 'extrude', ...more });
  const hole = (id, label) => ({ id, label, type: 'hole' });
  const body = step('body');
  const all = (names, ...features) => removalNamed([names].flat(), { ...emptyPart(), features: [body, ...features] }, true)?.steps ?? null;
  assert.deepEqual(all('holes', hole('hole_1', 'Hole'), hole('hole2', 'Hole'), hole('h3', 'Screw holes')), ['hole_1', 'hole2', 'h3']);
  assert.deepEqual(all('screw holes', hole('h1', 'Screw hole'), hole('h2', 'Pin hole')), ['h1']);
  assert.deepEqual(all('ribs', step('left', { group: 'ribs' }), step('rib_2')), ['left', 'rib_2']);
  assert.deepEqual(all('holes', hole('h1', 'Hole'), hole('drain', 'Drain')), null, 'the drain is a hole too');
  assert.deepEqual(all('ribs', step('rib_1'), step('soft', { label: 'Rib rounding' })), null);
  assert.deepEqual(all('holes on the left', hole('hole_1'), hole('hole_2')), null);
  assert.deepEqual(all('ribs', step('rib_1', { group: 'lid' }), step('knob', { group: 'lid' })), null, 'the knob is built on it');
  const lids = [step('a', { group: 'top_lid' }), step('b', { group: 'low_lid' })];
  assert.deepEqual(all('lid', ...lids), null, '"all of the lid" is one lid');
  assert.deepEqual(all('lid', lids[0]), ['a']);
  assert.deepEqual(all(['holes', 'lid'], hole('hole_1'), hole('hole_2'), ...lids), null, '"all" is said of the holes only');
  assert.deepEqual(all(['holes', 'lid'], hole('hole_1'), hole('hole_2'), lids[0]), ['hole_1', 'hole_2', 'a']);
});

test('a sentence points at something when it says "this" and names no step', () => {
  const p = { ...emptyPart(), features: [{ id: 'body', type: 'extrude' }, { id: 'h2', label: 'Holes', type: 'hole' }, { id: 'cover', type: 'extrude', group: 'top_lid' }] };
  for (const words of ['Make this thicker.', 'round it', 'add a slot here', 'that’s too thin', 'make this hole bigger', 'make that cover thinner']) assert.ok(pointsOnly(words, p), words);
  for (const words of ['make the wall thicker', 'the hole is too small, make it bigger', 'move this to the top lid', 'is this the cover', 'add thistles and a white rim']) assert.ok(!pointsOnly(words, p), words);
});

test('"move the holes 5 mm to the left" changes where the step is, and nothing else', () => {
  const body = { id: 'body', type: 'extrude', at: [0, 0, 0] };
  const holes = { id: 'holes', type: 'hole', at: [10, 0, 30] };
  const ribs = [{ id: 'rib_1', type: 'extrude', group: 'ribs', at: [0, 5, 2] }, { id: 'rib_2', type: 'extrude', group: 'ribs' }];
  const partOf = (features, joints = []) => ({ ...emptyPart(), features, joints });
  const at = (said, part = partOf([body, holes, ...ribs]), unit) => stepsMoved(said, part, unit)?.steps.map((f) => f.at) ?? null;
  const before = partOf([body, holes, ...ribs]);
  const kept = clone(before);
  assert.deepEqual(stepsMoved('Move the holes 5 mm to the left.', before), { name: 'holes', steps: [{ ...holes, at: [5, 0, 30] }], value: 5, unit: 'mm', way: 'to the left' });
  assert.deepEqual(before, kept);
  assert.deepEqual(at('move the ribs up by 3 mm'), [[0, 5, 5], [0, 0, 3]]);
  for (const [said, spot] of Object.entries({
    'Okay, can you slide the holes to the right by 5 mm, please?': [15, 0, 30],
    'shift the holes down 2': [10, 0, 28],
    'move the holes by five millimetres forward': [10, -5, 30],
    'move the holes 1 cm to the front': [10, -10, 30],
    'no, move the holes 5 mm back': [10, 5, 30],
    'move the holes backwards 5 mm': [10, 5, 30],
    'move the holes half an inch up': [10, 0, 42.7],
    'move the holes 2 inches to the right': [60.8, 0, 30],
  })) assert.deepEqual(at(said), [spot], said);
  assert.deepEqual(at('move the holes up 1', undefined, 'in'), [[10, 0, 55.4]], 'the unit of the page');

  const placed = (more) => partOf([body, { ...holes, ...more }]);
  const byName = at('move the holes 5 mm to the left', placed({ at: ['w/2 - 4', 0, 'h'] }));
  assert.deepEqual(byName, [['w/2 - 4 - 5', 0, 'h']]);
  assert.equal(evaluate(byName[0][0], { w: 40 }), 11);
  assert.deepEqual(at('move the holes 5 mm up', placed({ at: ['w/2', 0, 'h'] })), [['w/2', 0, 'h + 5']]);
  assert.deepEqual(at('move the holes 5 mm to the left', placed({ at: [[10, 0, 0], ['-w/2', 4, 0]] })), [[[5, 0, 0], ['-w/2 - 5', 4, 0]]]);

  for (const more of [{ repeat: { mirror: 'X' } }, { repeat: [{ linear: { count: 2, step: [0, 9, 0] } }, { mirror: '+X' }] }, { repeat: { circle: { count: 4 } } }, { rot: { axis: 'Y', deg: 30, about: [0, 0, 0] } },
    { within: { axis: 'Z' } }, { round: { r: 1, edges: { near: [1, 2, 3] } } }]) assert.equal(at('move the holes 5 mm to the left', placed(more)), null, JSON.stringify(more));
  for (const more of [{ repeat: { mirror: 'Y' } }, { repeat: { linear: { count: 2, step: [9, 0, 0] } } }, { repeat: { circle: { count: 4, axis: 'X' } } }, { rot: { axis: 'Y', deg: 30 } }]) {
    assert.deepEqual(at('move the holes 5 mm to the left', placed(more)), [[5, 0, 30]], JSON.stringify(more));
  }
  assert.equal(at('move the holes 5 mm to the left', partOf([body, holes, { id: 'soft', type: 'fillet', edges: { x: 10 } }])), null, 'the edges are found by their place');
});

test('"move the holes a bit to the left" and "nudge the ribs up" go a small share of the longest side', () => {
  const holes = { id: 'holes', type: 'hole', at: [10, 0, 30] };
  const part = { ...emptyPart(), features: [{ id: 'body', type: 'extrude' }, holes, { id: 'rib', type: 'extrude', group: 'ribs', at: [0, 0, 0] }] };
  const moved = (said, unit = 'mm', longest = 100, of = part) => stepsMoved(said, of, unit, longest);
  assert.deepEqual(moved('Move the holes a bit to the left.'), { ...moved('move the holes 2 mm to the left'), value: 2, unit: 'mm', way: 'to the left' });
  for (const [said, spot] of Object.entries({
    'move the holes left a bit': [8, 0, 30],
    'okay, slide the holes slightly to the right, please': [12, 0, 30],
    'shift the holes up by a little bit': [10, 0, 32],
    'nudge the holes a little down': [10, 0, 28],
    'nudge the holes forward': [10, -2, 30],
    'nudge the holes back': [10, 2, 30],
    'nudge the holes 5 mm to the left': [5, 0, 30],
  })) assert.deepEqual(moved(said)?.steps.map((f) => f.at), [spot], said);
  assert.deepEqual(moved('nudge the ribs up').steps[0].at, [0, 0, 2]);

  const yeah = 'yeah, move the holes 5 mm to the left';
  assert.deepEqual(moved(yeah)?.steps[0].at, [5, 0, 30]);
  assert.deepEqual(stepsMoved(yeah, part, 'mm', 100, 'How high is it?')?.steps[0].at, [5, 0, 30]);
  assert.equal(stepsMoved(yeah, part, 'mm', 100, 'Is the lid flat?'), null, 'an answer');

  for (const [longest, unit, value] of [[3, 'mm', 0.5], [60, 'mm', 1], [240, 'mm', 5], [1000, 'mm', 20], [20, 'in', 1 / 32], [100, 'in', 1 / 16], [254, 'in', 1 / 4], [1300, 'in', 1]]) {
    const { steps, ...rest } = moved('nudge the holes right', unit, longest);
    assert.deepEqual(rest, { name: 'holes', value, unit, way: 'right' }, `${longest} mm in ${unit}`);
    assert.ok(Math.abs(steps[0].at[0] - 10 - value * (unit === 'in' ? 25.4 : 1)) < 1e-5);
  }

  for (const said of ['move the holes to the left', 'move the holes left', 'move the holes a bit', 'nudge the holes', 'nudge it up', 'nudge the handle up', 'move the holes a bit closer to the left', 'move the holes a bit to the left of the slot']) assert.equal(moved(said), null, said);
  for (const said of ['move the holes a bit to the left', 'nudge the ribs up']) assert.equal(moved(said, 'mm', 0), null, 'no model to go by');
  const hinged = { ...part, joints: [{ id: 'hinge', group: 'ribs', axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 0 }] };
  for (const said of ['move the ribs a bit up', 'nudge the ribs up']) assert.equal(moved(said, 'mm', 100, hinged), null, 'on a hinge');
  const seats = { ...part, features: [...part.features, { id: 'seat', type: 'extrude', group: 'seat' }, { id: 'pad', type: 'extrude', group: 'seat_back' }] };
  for (const said of ['nudge the seat back', 'slide the seat back a bit']) assert.equal(moved(said, 'mm', 100, seats), null, 'the piece may be the seat back');
  for (const said of ['move the seat 5 mm back', 'move the seat a bit back']) assert.ok(moved(said, 'mm', 100, seats), said);
});

test('"raise the lid 2 mm", "lower the lid by 2 mm" and "move the lid 2 mm higher" move it up or down', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const lid = { id: 'cover', type: 'extrude', group: 'lid', at: [1, 2, 30] };
  const part = { ...emptyPart(), params: { lid_h: size('Lid height', 4), h: size('Height', 40) }, features: [{ id: 'body', type: 'extrude' }, lid] };
  const moved = (said, more = {}, unit = 'mm') => stepsMoved(said, { ...part, ...more }, unit, 100);
  assert.deepEqual(moved('Raise the lid 2 mm.'), { name: 'lid', steps: [{ ...lid, at: [1, 2, 32] }], value: 2, unit: 'mm', way: 'up' });
  for (const [said, z] of Object.entries({
    'raise the lid by 2 mm': 32, 'lift the lid 2 mm': 32, 'Okay, can you lift the lid by 2 mm, please?': 32, 'raise the lid 2': 32,
    'lower the lid 2 mm': 28, 'lower the lid by 2 mm': 28, 'no, lower the lid by half an inch': 17.3,
    'move the lid 2 mm higher': 32, 'move the lid by 2 mm higher': 32, 'move the lid higher by 2 mm': 32, 'shift the lid 2 mm lower': 28,
  })) assert.deepEqual(moved(said)?.steps.map((f) => f.at), [[1, 2, z]], said);
  assert.equal(moved('lower the lid by 2 mm').way, 'down');
  assert.equal(moved('move the lid 2 mm higher').way, 'higher');
  assert.deepEqual(moved('raise the lid 1', {}, 'in').steps[0].at, [1, 2, 55.4], 'the unit of the page');

  for (const said of ['raise the lid', 'lower the lid a bit', 'move the lid higher', 'move the lid a bit higher', 'nudge the lid lower', 'raise the lid to 10 mm', 'raise the lid by 5 degrees', 'raise the lid 2 mm and 3 mm to the left',
    'raise it 2 mm', 'raise the handle 2 mm', "don't raise the lid 2 mm", 'raise the lid 2 mm above the body']) assert.equal(moved(said), null, said);
  const said = ['raise the lid 2 mm', 'lift the lid by 2 mm', 'lower the lid by 2 mm', 'move the lid 2 mm higher'];
  for (const type of ['hinge', 'slide']) {
    const joints = [{ id: 'joint', type, group: 'lid', axis: '+Z', at: [0, 0, 0], min: 0, max: 90, now: 0 }];
    for (const words of said) assert.equal(moved(words, { joints }), null, `${words}, on a ${type}`);
  }
  const ribs = { features: [...part.features, { id: 'bar', type: 'extrude', group: 'rib' }, { id: 'bar_2', type: 'extrude', group: 'rib_2' }] };
  assert.equal(moved('raise the rib 2', ribs), null, 'the number is in the name');
  assert.ok(moved('raise the rib 2 mm', ribs));

  // A piece that is called as the size is does not take its words.
  const named = { features: [...part.features, { id: 'height', type: 'extrude', group: 'height' }] };
  for (const [words, value] of [['lower the height by 5 mm', 35], ['raise the height by 5 mm', 45]]) {
    assert.equal(moved(words, named), null, words);
    assert.deepEqual(quickEdits(words, { ...part, ...named }).map((l) => [l.param, l.value]), [['h', value]], words);
  }
});

test('a move by a rough distance, as in "about 5 mm" or "over 5 mm", goes as far as the plain one', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const step = (id, group, more) => ({ id, type: 'extrude', at: [1, 2, 30], ...(group && { group }), ...more });
  const part = { ...emptyPart(), params: { h: size('Height', 40) }, features: [step('body'), step('hole', '', { type: 'hole' }), step('cover', 'lid'), step('seat', 'seat')] };
  const moved = (said, more = {}, unit = 'mm') => stepsMoved(said, { ...part, ...more }, unit, 100);
  const same = {
    'move the hole 5 mm to the left': ['move the hole about 5 mm to the left', 'move the hole around 5 mm to the left', 'move the hole roughly 5 mm to the left', 'move the hole maybe 5 mm to the left', 'Move the hole, like, 5 mm to the left.',
      'move the hole over 5 mm to the left', 'move the hole over about 5 mm to the left', 'move the hole over by 5 mm to the left', 'move the hole by like maybe 5 mm to the left', 'okay, can you move the hole about five millimetres to the left, please?'],
    'move the hole left by 5 mm': ['move the hole left by maybe 5 mm', 'move the hole left about 5 mm', 'move the hole left maybe by 5 mm', 'move the hole left over 5 mm'],
    'shift the hole up half an inch': ['shift the hole up about half an inch', 'shift the hole up by roughly half an inch'],
    'slide the seat 5 back': ['slide the seat like 5 back', 'slide the seat over 5 back'],
    'raise the lid by 2 mm': ['raise the lid by about 2 mm', 'raise the lid maybe 2 mm'],
    'move the lid 2 mm higher': ['move the lid about 2 mm higher'],
  };
  for (const [plain, rough] of Object.entries(same)) {
    assert.ok(moved(plain), plain);
    for (const said of rough) assert.deepEqual(moved(said), moved(plain), said);
  }
  assert.deepEqual(moved('move the hole about 1 to the left', {}, 'in'), moved('move the hole 1 to the left', {}, 'in'));

  for (const said of ['move the hole about 5 mm', 'move the hole over to the left', 'move the hole by over 5 mm to the left', 'move the hole about 5 or 6 mm to the left', 'move the hole about 5 degrees to the left', 'move the hole about 5 mm to the left of the slot',
    'move the hole like the slot', "don't move the hole about 5 mm to the left", 'move the handle about 5 mm to the left', 'raise the lid to about 10 mm']) assert.equal(moved(said), null, said);
  const rough = ['move the lid about 5 mm to the left', 'move the lid over 5 mm to the left', 'move the lid left by maybe 5 mm'];
  for (const said of rough) {
    assert.ok(moved(said), said);
    assert.equal(moved(said, { features: [...part.features, step('more', '', { label: 'Lid' })] }), null, `${said}, with two of that name`);
    for (const type of ['hinge', 'slide']) {
      const joints = [{ id: 'joint', type, group: 'lid', axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 0 }];
      assert.equal(moved(said, { joints }), null, `${said}, on a ${type}`);
    }
  }
  const back = { features: [...part.features, step('pad', 'seat_back')] };
  for (const said of ['slide the seat back about 5 mm', 'slide the seat back over 5 mm']) assert.equal(moved(said, back), null, 'the piece may be the seat back');
  const named = { features: [...part.features, step('height', 'height')] };
  for (const said of ['lower the height by about 5 mm', 'raise the height by maybe 5 mm']) assert.equal(moved(said, named), null, `${said}, which is about the size`);
});

test('a move said as a wish, as in "the hole needs to go 5 mm to the left" or "put the hole 5 mm higher", goes as the plain one', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const step = (id, group, more) => ({ id, type: 'extrude', at: [1, 2, 30], ...(group && { group }), ...more });
  const plate = { ...emptyPart(), params: { h: size('Height', 40) }, features: [step('body'), step('hole', '', { type: 'hole' }), step('rib')] };
  const box = { ...emptyPart(), params: { rib_h: size('Rib height', 9) }, features: [step('shell_body'), step('drain', '', { type: 'hole', label: 'Drain hole', at: ['w/2', 0, 'h'] }), step('bar', 'rib', { depth: 'rib_h' }), step('seat', 'seat')] };
  const moved = (said, part = plate, unit = 'mm') => stepsMoved(said, part, unit, 100);

  for (const [part, name] of [[plate, 'hole'], [box, 'drain hole']]) {
    for (const [plain, wishes] of Object.entries({
      'move the # 5 mm to the left': ['the # needs to go 5 mm to the left', 'the # should be 5 mm to the left', 'The # has to go about 5 mm to the left.', 'put the # 5 mm to the left', 'the # should be 5 mm further to the left', 'yeah, the # needs to be moved over 5 mm to the left'],
      'move the # 5 mm left': ['the # should be 5 mm further left', 'the # must be 5 mm farther left', 'put the # 5 mm further left'],
      'move the # right by 5 mm': ['the # needs to go right by 5 mm', 'the # should be further right by 5 mm'],
      'move the # 5 mm higher': ['the # has to be 5 mm higher', 'the # should be 5 mm higher', 'put the # 5 mm higher', 'okay, can you put the # 5 mm higher, please?'],
      'move the # 5 mm lower': ['the # should be 5 mm lower', 'put the # 5 mm lower'],
      'move the # half an inch back': ['the # needs to go half an inch back', 'the # should move half an inch back'],
      'move the # 5 mm up': ['the # needs to go 5 mm up', 'the # should be 5 mm further up'],
    })) {
      const expected = moved(plain.replace('#', name), part);
      assert.ok(expected, plain);
      for (const said of wishes) assert.deepEqual(moved(said.replace('#', name), part), expected, said.replace('#', name));
    }
    for (const said of ['the # should be 5 mm from the left', 'put the # 5 mm from the left', 'the # should be 5 mm to the left of the rib', 'should the # be 5 mm higher?', 'the # should be 5 mm higher?', 'does the # need to go 5 mm to the left?', 'the # should not be 5 mm higher', "the # doesn't need to go 5 mm to the left",
      'the # should be over 5 mm to the left', 'the # needs to go 5 mm down', 'the # should be 5 mm', 'the # should be 5 mm wider', 'the # should be 5 mm deep', 'the # needs to go to the left', 'the # should be higher', 'the # should be 5 degrees to the left']) assert.equal(moved(said.replace('#', name), part), null, said.replace('#', name));
    assert.equal(moved(`the ${name} needs to go 5 mm to the left`, { ...part, features: [...part.features, step('more', '', { label: name })] }), null, 'two of that name');
  }
  assert.deepEqual(moved('the hole needs to go 5 mm to the left').steps[0].at, [-4, 2, 30]);
  assert.deepEqual(moved('put the hole 5 mm higher').steps[0].at, [1, 2, 35]);
  assert.deepEqual(moved('the hole needs to go 1 to the right', plate, 'in').steps[0].at, [26.4, 2, 30], 'the unit of the page');

  for (const part of [plate, box]) {
    for (const said of ['the rib should be 5 mm higher', 'the rib has to be 5 mm lower', 'the rib needs to go 5 mm up']) assert.equal(moved(said, part), null, `${said}, which may be about its height`);
    assert.deepEqual(moved('the rib needs to go 5 mm to the left', part)?.steps[0].at, [-4, 2, 30]);
    assert.deepEqual(moved('put the rib 5 mm higher', part)?.steps[0].at, [1, 2, 35]);
  }
  const hinged = { ...box, joints: [{ id: 'hinge', group: 'seat', axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 0 }] };
  assert.ok(moved('the seat should be 5 mm further back', box));
  assert.equal(moved('the seat should be 5 mm further back', hinged), null, 'on a hinge');
  assert.equal(moved('put the seat back 5 mm', { ...box, features: [...box.features, step('pad', 'seat_back')] }), null, 'the piece may be the seat back');
});

test('"center the slot" and "move the rib to the middle" put a step in the middle of its body, which it then follows', () => {
  const size = (value) => ({ label: 'Size', value, unit: 'mm', source: 'said' });
  const box = { id: 'body', type: 'extrude', at: [0, 0, 0], depth: 2, shape: { kind: 'rect', w: 60, h: 40 } };
  const rib = { id: 'rib', type: 'extrude', at: [10, 0, 2], depth: 8, shape: { kind: 'rect', w: 4, h: 20 } };
  const hole = { id: 'hole', type: 'hole', at: [10, 5, 2], d: 5, depth: 'through' };
  const partOf = (...features) => ({ ...emptyPart(), params: { w: size(60), l: size(40), x: size(30) }, features });
  const at = (said, part, pointed) => stepsMoved(said, part, 'mm', 0, '', pointed)?.steps.map((f) => f.at) ?? null;

  const part = partOf(box, rib);
  assert.deepEqual(stepsMoved('Move the rib to the middle.', part), { name: 'rib', steps: [{ ...rib, at: [0, 0, 2] }], centered: true, already: false });
  for (const said of ['center the rib', 'Okay, centre the rib, please', 're-center the rib', 'move the rib to the center', 'put the rib in the middle', 'put the rib in the centre of the box', 'move the rib to the middle of the body', 'center the rib on the box', 'center the rib left to right', 'center the rib from side to side', 'center it left to right']) {
    assert.deepEqual(at(said, part), [[0, 0, 2]], said);
  }
  assert.equal(stepsMoved('center the rib', partOf(box, { ...rib, at: [0, 0, 2] })).already, true);
  for (const said of ['center it', 'center the view', 'center the handle', 'move the rib to the middle hole', 'move it to the middle', "don't center the rib", 'center the rib on the left', 'center the body', 'center the rib in the middle of the lid']) assert.equal(at(said, part), null, said);

  assert.deepEqual(at('center the hole', partOf({ ...box, at: [30, 0, 0] }, hole)), [[30, 0, 2]]);
  assert.deepEqual(at('center the hole left to right', partOf(box, hole)), [[0, 5, 2]]);
  assert.deepEqual(at('center the hole front to back', partOf(box, hole)), [[10, 0, 2]]);
  assert.deepEqual(at('center the hole', partOf(box, { ...hole, axis: '+Y', at: [10, -20, 0.5] })), [[0, -20, 1]], 'along Y it is X and Z');
  assert.equal(at('center the hole front to back', partOf(box, { ...hole, axis: '+Y' })), null, 'that is the way it goes in');

  // It follows a box that starts at x and grows to the right.
  const growing = partOf({ ...box, axis: '+X', at: ['x', 0, 0], depth: 'w', shape: { kind: 'path', start: [0, 0], to: [['l', 0], ['l', 2], [0, 2]] } }, hole);
  const centered = at('center the hole', growing)[0];
  const spot = (sizes) => centered.map((v) => evaluate(v, sizes));
  assert.deepEqual(spot({ x: 30, w: 60, l: 40 }), [60, 20, 2]);
  assert.deepEqual(spot({ x: 10, w: 100, l: 50 }), [60, 25, 2]);

  const holes = (...spots) => partOf(box, { ...hole, id: 'holes', at: spots });
  assert.deepEqual(at('center the holes', holes([0, 5, 2], [10, 5, 2], [20, 5, 2])), [[[-10, 0, 2], [0, 0, 2], [10, 0, 2]]]);
  assert.equal(at('center the holes', holes([0, 0, 2], [5, 0, 2], [20, 0, 2])), null, 'uneven');
  const byName = at('center the holes', holes(['w/2 - 4', 0, 2], [0, 0, 2]))[0];
  for (const w of [60, 90]) assert.deepEqual(byName.map((p) => evaluate(p[0], { w })), [w / 4 - 2, 2 - w / 4]);
  assert.deepEqual(at('center the hole', partOf(box, { ...hole, repeat: { linear: { count: 3, step: [10, 0, 0] } } })), [[-10, 0, 2]]);
  assert.deepEqual(at('center the hole', partOf(box, { ...hole, type: 'extrude', op: 'cut', axis: '-Z', shape: { kind: 'rect', w: 4, h: 4, c: ['x', 0] } })), [['-x', 0, 2]]);
  for (const more of [{ repeat: { mirror: 'X' } }, { repeat: { circle: { count: 4 } } }, { rot: { axis: 'Y', deg: 30 } }]) assert.equal(at('center the hole', partOf(box, { ...hole, ...more })), null, JSON.stringify(more));

  // The face that something added sits on is where it stands out.
  assert.deepEqual(at('center the rib', partOf({ ...box, depth: 20 }, { ...rib, at: [32, 5, 0] })), [[32, 0, 6]], 'on the right side');
  assert.deepEqual(at('center the rib', partOf(box, { ...rib, axis: '+Y', at: [10, 3, 6], shape: { kind: 'rect', w: 4, h: 8 } })), [[0, -4, 6]], 'on top, though drawn along Y');
  assert.equal(at('center the rib', partOf({ ...box, depth: 20 }, { ...rib, axis: '+Y', at: [10, 3, 6], shape: { kind: 'rect', w: 4, h: 8 } })), null, 'inside, and drawn along Y');

  for (const body of [{ repeat: { mirror: 'X' } }, { at: ['nothing', 0, 0] }, { rot: { axis: 'Y', deg: 5 } }, { shape: { kind: 'path', start: [0, 0], to: [[9, 0], { arc: [0, 9], via: [7, 7] }] } }]) assert.equal(at('center the hole', partOf({ ...box, ...body }, hole)), null, JSON.stringify(body));

  const lid = { ...box, id: 'cover', group: 'lid', at: [100, 0, 0] };
  assert.deepEqual(at('center the hole', partOf(box, lid, { ...hole, group: 'lid' })), [[100, 0, 2]], 'the body of its own group');
  for (const said of ['move the hole to the middle of the lid', 'center the hole in the lid']) assert.deepEqual(at(said, partOf(box, lid, hole)), [[100, 0, 2]], said);
  assert.equal(at('center the hole', partOf(box, hole, { ...hole, id: 'hole_2', label: 'Hole' })), null, 'two of that name');
  assert.equal(at('center it left to right', partOf(box, rib, hole)), null, 'it may be either');
  assert.deepEqual(at('center it left to right', partOf(box, rib, hole), 'hole'), [[0, 5, 2]], 'the one they clicked on');
  const hinge = { id: 'hinge', group: 'lid', axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 0 };
  assert.equal(at('move the lid to the middle of the body', { ...partOf(box, lid), joints: [hinge] }), null, 'on a hinge');
});

test('what is wrong with a place, as in "the slot is 5 mm too high", moves the step the opposite way', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const step = (id, more) => ({ id, type: 'extrude', at: [1, 2, 30], ...more });
  const box = { ...emptyPart(), params: { h: size('Height', 40) }, features: [step('box'), step('slot', { op: 'cut' }), step('rib'), step('drain', { type: 'hole', label: 'Drain hole' }), step('seat', { group: 'seat' })] };
  const moved = (said, more = {}, longest = 100) => stepsMoved(said, { ...box, ...more }, 'mm', longest);
  const at = (...args) => moved(...args)?.steps[0].at ?? null;

  for (const [said, spot] of Object.entries({
    'The slot is 5 mm too high.': [1, 2, 25], 'the slot is about 5 mm too low': [1, 2, 35], 'the slot is too high by 5 mm': [1, 2, 25], 'the drain hole is 5 mm too high': [1, 2, 25],
    'the rib is 5 mm too far left': [6, 2, 30], 'the rib is 5 mm too far to the right': [-4, 2, 30], 'the rib is too far left by 5 mm': [6, 2, 30],
    'the rib is 5 mm too far forward': [1, 7, 30], 'the rib is 5 mm too far back': [1, -3, 30], 'the rib is 5 mm too far backwards': [1, -3, 30], 'the rib is 5 mm too far up': [1, 2, 25], 'the slot is 5 mm too far down': [1, 2, 35],
    'the rib should be 5 mm further left': [-4, 2, 30], 'the rib should be 5 mm further back': [1, 7, 30], 'the slot should be 5 mm higher': [1, 2, 35], 'the slot should be 5 mm lower': [1, 2, 25],
    'push the rib back 5 mm': [1, 7, 30], 'bring the rib forward 5 mm': [1, -3, 30], 'pull the rib 5 mm to the right': [6, 2, 30], 'scoot the rib over 5 mm to the left': [-4, 2, 30], 'right, scoot the rib left 5 mm': [-4, 2, 30],
    'shift the rib 5 mm toward the front': [1, -3, 30], 'move the rib towards the back by 5 mm': [1, 7, 30], 'push the rib 5 mm towards the left': [-4, 2, 30], 'the rib should be 5 mm toward the right': [6, 2, 30],
    'the slot is too high': [1, 2, 28], 'the slot is a bit too low': [1, 2, 32], 'the rib is too far left': [3, 2, 30], 'the rib is slightly too far back': [1, 0, 30],
    'the rib should be further left': [-1, 2, 30], 'the rib should be a bit further to the right': [3, 2, 30], 'the rib needs to go further back': [1, 4, 30], 'push the rib back a bit': [1, 4, 30],
  })) assert.deepEqual(at(said), spot, said);
  assert.equal(moved('the slot is 5 mm too high').way, 'lower');
  assert.equal(moved('the rib is 5 mm too far left').way, 'to the right');

  for (const said of ['the box is 5 mm too high', 'the box is too high', 'the box is 5 mm too far left', 'the rib is 5 mm too high', 'the rib is too low', 'the height is 5 mm too high', 'the height is too high', 'the slot is 5 mm too wide',
    'the slot is 5 mm too high?', 'the rib should be further left?', 'is the slot 5 mm too high?', 'the slot is not too high', "the slot isn't 5 mm too high", 'the slot is 5 mm too far from the left', 'the slot is over 5 mm too high',
    'the slot is 5 degrees too high', 'the handle is 5 mm too far left', 'it is 5 mm too high', 'push the rib back', 'push the rib 5 mm', 'push the rib 5 mm toward the slot', 'the slot should be higher']) assert.equal(moved(said), null, said);
  for (const said of ['the slot is too high', 'the rib should be further left']) assert.equal(moved(said, {}, 0), null, 'no model to go by');

  const sized = { params: { slot_h: size('Slot height', 12) } };
  for (const said of ['the slot is 5 mm too high', 'the slot is too high', 'the slot is a bit too low', 'the slot should be 5 mm higher']) assert.equal(moved(said, sized), null, `${said}, which may be about its height`);
  assert.deepEqual(at('the slot is 5 mm too far left', sized), [6, 2, 30]);
  const height = { features: [...box.features, step('height', { op: 'cut' })] };
  for (const said of ['the height is 5 mm too high', 'the height is too high']) assert.equal(moved(said, height), null, `${said}, with a step of that name`);

  const said = ['the seat is 5 mm too far left', 'the seat is too far back', 'push the seat 5 mm to the left', 'the seat should be further left'];
  const joints = [{ id: 'hinge', group: 'seat', axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 0 }];
  for (const words of said) {
    assert.ok(moved(words), words);
    assert.equal(moved(words, { joints }), null, `${words}, on a hinge`);
    assert.equal(moved(words, { features: [...box.features, step('more', { label: 'Seat' })] }), null, `${words}, with two of that name`);
  }
  assert.equal(moved('push the seat back 5 mm', { features: [...box.features, step('pad', { group: 'seat_back' })] }), null, 'the piece may be the seat back');
});

test('a move that is not clear, or takes more than the step itself, is left to Claude', () => {
  const step = (id, group, more) => ({ id, type: 'extrude', at: [0, 0, 0], ...(group && { group }), ...more });
  const features = [step('body'), step('holes', '', { type: 'hole' }), step('cover', 'lid'), step('knob', 'lid'), step('seat', 'seat'), step('pad', 'seat_back')];
  const hinge = { id: 'lid_hinge', group: 'lid', axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 0 };
  const moved = (said, more = [], joints = [hinge]) => stepsMoved(said, { ...emptyPart(), features: [...features, ...more], joints });
  for (const said of ['move the lid up', 'move the lid up 5 mm', 'move the knob up 5 mm', 'move the holes a bit', 'move the holes a bit to the left', 'move it closer to the edge', 'move it 5 mm to the left',
    'move the holes 5 mm', 'move the holes to the left', 'move the holes 5 degrees to the left', 'move the holes 0 mm up', 'move the holes 3/8 up', 'move the holes 5 mm to the left and 3 mm up', 'move the holes 5 mm to the left of the slot',
    'move the holes 5 mm closer to the left', "don't move the holes 5 mm up", 'move the handle 5 mm up', 'move the body 5 mm up', 'slide the seat back 5 mm']) assert.equal(moved(said), null, said);
  assert.ok(moved('move the lid up 5 mm', [], []), 'on no joint');
  assert.equal(moved('move the cover up 5 mm', [], []), null, 'the knob is built on it');
  assert.equal(moved('move the holes 5 mm up', [step('more', '', { label: 'Holes' })]), null, 'two steps');
  for (const more of [{ type: 'copy', of: 'seat' }, { type: 'pocket', for: 'seat' }]) assert.equal(moved('move the seat 5 mm up', [step('more', 'other', more)]), null, more.type);
});

test('a sentence names one piece or a list of them, and every one has to be found', () => {
  const known = ['lid', 'spring', 'base', 'top lid', 'nut and bolt'];
  const listed = (text, start = /^hide the /) => piecesListed(start, plainWords(text), text, (names) => names.every((name) => known.includes(name)));
  const cases = {
    'Hide the lid.': ['lid'],
    'Hide the lid and the spring.': ['lid', 'spring'],
    'Hide the lid and spring': ['lid', 'spring'],
    'Okay, can you hide the top lid, the  Spring, and the base, please?': ['top lid', 'spring', 'base'],
    'hide the lid,spring and base': ['lid', 'spring', 'base'],
    'Hide the lid and the lid': ['lid'],
    'Hide the nut and bolt': ['nut and bolt'],
    'Hide the lid and the handle': null,
    'Hide the lid, handle and spring': null,
    'Hide the lid and': null,
    'Hide the lid and show me the back': null,
    'Show the lid': null,
  };
  for (const [said, names] of Object.entries(cases)) assert.deepEqual(listed(said), names, said);
  assert.deepEqual(listed('Get rid of the lid and the base', /^(?:remove|delete|get rid of) the /), ['lid', 'base']);
});

test('what follows "hide the lid and" may be one more name or a sentence of its own', () => {
  for (const said of ['handle', 'spring and handle', 'top handle', 'the big red handle', 'um, handle']) assert.ok(mayStartWithName(said), said);
  for (const said of ['show me the back', 'make it wider', 'the wall is thin', 'the wall should be thicker', 'thanks.', 'Thank you, that is great', 'okay?', 'thicken it', 'okay, make it wider']) assert.ok(!mayStartWithName(said), said);
});

test('a group is taken out with its joint, and the ties and moves that need them', () => {
  const step = (id, group, h) => ({ id, group, type: 'cylinder', d: 5, h });
  const joint = (id, group, max) => ({ id, group, axis: '+X', at: [0, 0, 0], min: 0, max, now: 0 });
  const p = emptyPart();
  for (const [param, value] of [['lid_h', 4], ['lid_max', 80], ['arm_h', 9]]) applyLine(p, { param, value, unit: param === 'lid_max' ? 'deg' : 'mm' });
  for (const feature of [step('body'), step('cover', 'lid', 'lid_h'), step('arm', 'arm', 'arm_h'), step('leg', 'leg', 'arm_h')]) applyLine(p, { feature });
  for (const j of [joint('lid_hinge', 'lid', 'lid_max'), joint('arm_hinge', 'arm', 90), joint('leg_hinge', 'leg', 90)]) applyLine(p, { joint: j });
  applyLine(p, { tie: { id: 'pin', groups: ['lid', 'arm'], at: [0, 0, 5] } });
  applyLine(p, { tie: { id: 'gears', joints: ['lid_hinge', 'arm_hinge'], ratio: 2 } });
  applyLine(p, { tie: { id: 'legs', joints: ['arm_hinge', 'leg_hinge'], ratio: 1 } });
  applyLine(p, { motion: { id: 'round', moves: [{ together: [{ joint: 'lid_hinge', to: 80 }, { joint: 'arm_hinge', to: 40 }] }, { joint: 'lid_hinge', to: 0 }] } });
  assert.equal(p.ties.length, 3);
  const only = clone(p);
  takeOut(only, ['cover']);
  assert.equal(only.joints.length, 3, 'one step alone leaves the joints');
  assert.deepEqual([...takeOut(p, ['cover'], ['lid'])].sort(), ['lid_h', 'lid_max']);
  assert.deepEqual(p.features.map((f) => f.id), ['body', 'arm', 'leg']);
  assert.deepEqual(p.joints.map((j) => j.id), ['arm_hinge', 'leg_hinge']);
  assert.deepEqual(p.ties.map((t) => t.id), ['legs']);
  assert.deepEqual(p.motion.moves, [{ joint: 'arm_hinge', to: 40, s: 1 }]);
});

// A case with a lid and an arm that are geared together. `out` is the part without the pieces named, and `back` puts them in again.
function caseWithLid() {
  const step = (id, group, h, more) => ({ id, ...(group && { group }), type: 'cylinder', d: 5, h, ...more });
  const joint = (id, group, max) => ({ id, group, axis: '+X', at: [0, 0, 0], min: 0, max, now: 0 });
  const p = emptyPart();
  for (const [param, value, unit] of [['wall', 3, 'mm'], ['lid_h', 4, 'mm'], ['lid_max', 80, 'deg']]) applyLine(p, { param, value, unit });
  for (const feature of [step('body', '', 'wall'), step('cover', 'lid', 'lid_h + wall'), step('knob', 'lid', 6), { id: 'hole', type: 'hole', d: 'wall' }, step('arm', 'arm', 9)]) applyLine(p, { feature });
  for (const j of [joint('lid_hinge', 'lid', 'lid_max'), joint('arm_hinge', 'arm', 90)]) applyLine(p, { joint: j });
  applyLine(p, { tie: { id: 'gears', joints: ['lid_hinge', 'arm_hinge'], ratio: 1 } });
  applyLine(p, { motion: { id: 'round', moves: [{ joint: 'lid_hinge', to: 80 }, { joint: 'arm_hinge', to: 40 }] } });
  const out = (part, ...names) => {
    const [left, { steps, groups }] = [clone(part), removalNamed(names, part)];
    dropGuesses(left, takeOut(left, steps, groups));
    return left;
  };
  const back = (part, was, ...names) => putBackIn(part, was, removalNamed(names, was));
  return { p, out, back };
}

test('a piece that was removed comes back as it was, and what was changed since stays', () => {
  const { p, out, back } = caseWithLid();
  const now = out(p, 'lid');
  assert.deepEqual([now.features.map((f) => f.id), Object.keys(now.params), now.joints.length, now.ties], [['body', 'hole', 'arm'], ['wall'], 1, undefined]);
  assert.deepEqual(back(now, p, 'lid'), { ...p, params: { wall: p.params.wall, lid_h: p.params.lid_h, lid_max: p.params.lid_max } });

  applyLine(now, { param: 'wall', value: 4, source: 'user' });
  applyLine(now, { feature: { id: 'foot', type: 'cylinder', d: 8, h: 2 } });
  const untouched = clone(now);
  const both = back(now, p, 'lid');
  assert.deepEqual(now, untouched, 'the part given is not changed itself');
  assert.equal(both.params.wall.value, 4);
  assert.deepEqual(both.features.map((f) => f.id), ['body', 'cover', 'knob', 'hole', 'arm', 'foot']);
  assert.deepEqual([both.joints, both.ties, both.motion], [p.joints, p.ties, p.motion]);

  const hidden = clone(p);
  hidden.features[1].off = true;
  assert.equal(back(out(hidden, 'lid'), hidden, 'lid').features[1].off, undefined, 'it is to be seen again');
  assert.deepEqual(back(out(p, 'knob'), p, 'knob'), p, 'one step of a piece');
  assert.deepEqual(back(out(p, 'lid', 'arm'), p, 'lid', 'arm').features, p.features, 'two pieces');
});

test('what the last change removed or hid is found, unless it changed more than that', () => {
  const { p, out } = caseWithLid();
  const now = out(p, 'lid');
  assert.deepEqual(lastGone(p, now), { steps: ['cover', 'knob'], groups: ['lid'] });
  assert.deepEqual(putBackIn(now, p, lastGone(p, now)).features, p.features);
  const stepOnly = clone(p);
  takeOut(stepOnly, ['arm']);
  assert.deepEqual(lastGone(p, stepOnly), { steps: ['arm'], groups: [] }, 'its joint is still there');
  assert.deepEqual(putBackIn(stepOnly, p, lastGone(p, stepOnly)), p);

  const hide = (part, ...ids) => ({ ...part, features: part.features.map((f) => (ids.includes(f.id) ? { ...f, off: true } : f)) });
  assert.deepEqual(lastGone(p, hide(p, 'cover', 'knob')), { hidden: ['cover', 'knob'] });
  assert.deepEqual(lastGone(hide(p, 'arm'), hide(p, 'arm', 'hole')), { hidden: ['hole'] }, 'what was hidden before stays so');

  assert.equal(lastGone(p, p), null);
  assert.equal(lastGone(now, p), null, 'steps came');
  assert.equal(lastGone(hide(p, 'arm'), p), null, 'a step was shown');
  assert.equal(lastGone(p, hide(now, 'arm')), null, 'one removed and another hidden');
  const changed = (...lines) => lines.reduce((all, line) => (applyLine(all, line), all), clone(now));
  assert.equal(lastGone(p, changed({ param: 'wall', value: 4, source: 'user' })), null, 'a size too');
  assert.equal(lastGone(p, changed({ feature: { id: 'arm', group: 'arm', type: 'cylinder', d: 5, h: 12 } })), null, 'another step too');
  assert.equal(lastGone(p, changed({ feature: { id: 'foot', type: 'cylinder', d: 8, h: 2 } })), null, 'something in its place');
});

test('a piece goes behind the nearest earlier step that is left, and without a tie to one that is gone', () => {
  const { p, out, back } = caseWithLid();
  const now = out(out(p, 'lid'), 'arm');
  const armOnly = back(now, p, 'arm');
  assert.deepEqual(armOnly.features.map((f) => f.id), ['body', 'hole', 'arm']);
  assert.deepEqual([armOnly.joints.map((j) => j.id), armOnly.ties], [['arm_hinge'], undefined]);
  const noBody = { ...now, features: now.features.filter((f) => f.id === 'foot') };
  assert.deepEqual(back(noBody, p, 'lid').features.map((f) => f.id), ['cover', 'knob']);
});

test('a piece does not come back when it needs what is gone, or when its name is in use again', () => {
  const { p, out, back } = caseWithLid();
  const now = out(p, 'lid');
  const add = (part, ...lines) => lines.reduce((all, line) => (applyLine(all, line), all), clone(part));
  assert.equal(back(add(now, { feature: { id: 'knob', type: 'sphere', d: 4 } }), p, 'lid'), null, 'a step with that id');
  assert.equal(back(add(now, { feature: { id: 'flap', group: 'lid', type: 'sphere', d: 4 } }), p, 'lid'), null, 'a group with that name');
  assert.equal(back(add(now, { joint: { id: 'lid_hinge', group: 'door', axis: '+X', at: [0, 0, 0], max: 90 } }), p, 'lid'), null, 'a joint with that id');
  assert.equal(back(now, p, 'knob'), null, 'the piece it is on is gone');
  assert.equal(back(add(out(p, 'hole'), { remove: 'body' }), p, 'hole'), null, 'nothing is left to cut the hole in');
  const carried = add(p, { joint: { ...p.joints[0], on: 'arm' } });
  assert.equal(back(out(out(carried, 'lid'), 'arm'), carried, 'lid'), null, 'what carries it is gone');
  const copied = add(p, { feature: { id: 'twin', group: 'twin', type: 'copy', of: 'arm' } });
  assert.equal(back(out(out(copied, 'twin'), 'arm'), copied, 'twin'), null, 'what it is a copy of is gone');
});

test('"open it" means the hinges, or the slides when there is no hinge, and a named slide always moves', () => {
  const p = { ...emptyPart(), name: 'Stapler', features: [{ id: 'cover', group: 'lid' }, { id: 'block', group: 'pusher' }], joints: [{ id: 'lid_hinge', group: 'lid' }, { id: 'pusher_slide', type: 'slide', group: 'pusher' }] };
  const ids = (joints) => joints.map((j) => j.id);
  assert.deepEqual(ids(jointsOpened(p)), ['lid_hinge']);
  assert.deepEqual(ids(jointsNamed('stapler', p)), ['lid_hinge']);
  assert.deepEqual(ids(jointsNamed('pusher', p)), ['pusher_slide']);
  p.features[0].off = true;
  assert.deepEqual(ids(jointsOpened(p)), ['pusher_slide'], 'a hidden hinge does not count');
  p.joints.shift();
  assert.deepEqual(ids(jointsOpened(p)), ['pusher_slide']);
  assert.deepEqual(ids(jointsNamed('stapler', p)), ['pusher_slide']);
  p.joints = [];
  assert.deepEqual(jointsOpened(p), []);
});

test('a joint that goes both ways closes to its middle, and any other to the start of its way', () => {
  const joint = (group, min, max, now) => ({ id: `${group}_joint`, group, min, max, now });
  const part = (name, ...joints) => ({ ...emptyPart(), name, features: joints.map(({ group }) => ({ id: `${group}_body`, group })), joints });
  const arm = part('Robot', joint('base', -90, 90, -45), joint('elbow', -60, 60, 30), joint('gripper', 0, 40, 20), joint('wrist', -180, 0, -20));
  assert.deepEqual(arm.joints.map(closedPlace), [0, 0, 0, -180]);
  const places = (said, p = arm) => openedPartly(asOpenOrClose(plainWords(said), p), p)?.places;
  assert.deepEqual(places('Close everything all the way'), [0, 0, 0, -180]);
  assert.deepEqual(places('Close the elbow all the way'), [0]);
  assert.deepEqual(places('Open the elbow all the way'), [60]);
  assert.deepEqual(places('Close the elbow a bit'), [6]);
  assert.deepEqual(places('Close the base a bit'), [-9], 'towards the middle from either side');
  assert.deepEqual(places('Open the elbow less'), [6]);
  assert.deepEqual(places('Open the elbow halfway'), [30]);
  arm.joints[1].now = 10;
  assert.deepEqual(places('Close the elbow a bit more'), [0], 'never past the middle');

  const ids = (joints) => joints.map((j) => j.group);
  for (const name of [undefined, 'arm', 'robot arm', 'robot']) assert.deepEqual(ids(jointsStraightened(name, arm)), ['base', 'elbow', 'gripper', 'wrist']);
  assert.deepEqual(jointsStraightened('elbow', arm), []);
  const tied = { ...arm, ties: [{ id: 'gears', joints: ['base_joint', 'elbow_joint'], ratio: 1 }] };
  assert.deepEqual(ids(jointsStraightened('arm', tied)), ['base', 'gripper', 'wrist'], 'a tie takes the elbow along');

  const box = part('Box', joint('lid', 0, 110, 80));
  assert.deepEqual(places('Close it all the way', box), [0]);
  assert.deepEqual(places('Close it a bit', box), [58]);
  assert.deepEqual(jointsStraightened(undefined, box), []);
});

test('a piece opens halfway or to an angle or distance, held between its ends, when the unit fits', () => {
  const p = { ...emptyPart(), name: 'Box', features: [{ id: 'cover', group: 'lid' }, { id: 'tray', group: 'drawer' }], joints: [{ id: 'lid_hinge', group: 'lid', min: 0, max: 110, now: 0 }, { id: 'drawer_slide', type: 'slide', group: 'drawer', min: 10, max: 60, now: 10 }] };
  const opened = (said) => {
    const to = openedPartly(plainWords(said), p);
    return to && [to.joints.map((j) => j.group).join(), ...to.places];
  };
  const cases = {
    'Open it halfway.': ['lid', 55], 'Open it half way': ['lid', 55], 'Can you open the lid half-way, please?': ['lid', 55], 'Open the drawer halfway': ['drawer', 35],
    'Open it 45 degrees': ['lid', 45], 'Open it up to 45°.': ['lid', 45], 'Open the lid to forty five degrees': ['lid', 45], 'Open the box to 22.5 degrees.': ['lid', 22.5], 'Open it 300 degrees': ['lid', 110],
    'Open the drawer 20 millimeters': ['drawer', 20], 'Open the drawer to 2.5 cm': ['drawer', 25], 'Open the drawer half an inch': ['drawer', 12.7], 'Open the drawer 2 mm': ['drawer', 10],
    'Close the lid halfway': ['lid', 55], 'Close it halfway.': ['lid', 55], 'Shut the drawer half way': ['drawer', 35], 'Swing the lid open halfway': ['lid', 55],
    'Close the lid to 20 degrees': ['lid', 20], 'Shut it to 20°': ['lid', 20], 'Swing it closed to 20 degrees': ['lid', 20], 'Swing the lid open to 45 degrees': ['lid', 45], 'Close the lid to 300 degrees': ['lid', 110], 'Close the drawer to 2 mm': ['drawer', 10],
  };
  for (const [said, want] of Object.entries(cases)) assert.deepEqual(opened(said), want, said);
  for (const said of ['Open it', 'Open it half', 'Open it 20 mm', 'Open the drawer 45 degrees', 'Open the door halfway', 'Open it by 10 degrees', 'Open it 10 degrees more', 'Open it 12,5 degrees', 'Close the gap halfway', 'Close it 20 degrees', 'Close the lid by 20 degrees', 'Close the lid to 20 mm', 'Close the drawer to 20 degrees', 'Close the lid halfway and make it red', 'Swing the lid halfway', 'Shut the lid', 'It opens 45 degrees']) assert.equal(opened(said), null, said);
});

test('a piece opens to about an angle, a distance or halfway, and to a share of the way from closed', () => {
  const p = { ...emptyPart(), name: 'Box', features: [{ id: 'cover', group: 'lid' }, { id: 'tray', group: 'drawer' }], joints: [{ id: 'lid_hinge', group: 'lid', min: 0, max: 110, now: 80 }, { id: 'drawer_slide', type: 'slide', group: 'drawer', min: 10, max: 60, now: 10 }] };
  const opened = (said) => {
    const to = openedPartly(asOpenOrClose(plainWords(said), p), p);
    return to && [to.joints.map((j) => j.group).join(), ...to.places.map((place) => +place.toFixed(2))];
  };
  const cases = {
    'Open it about 45 degrees': ['lid', 45], 'Open the lid to around 45 degrees.': ['lid', 45], 'Open it to roughly 45°': ['lid', 45], 'Open it, like, 45 degrees': ['lid', 45], 'Open it up to about forty five degrees': ['lid', 45], 'Swing the lid open to about 45 degrees': ['lid', 45], 'Open it to like maybe 45 degrees': ['lid', 45],
    'Open the drawer about 20 mm': ['drawer', 20], 'Open the drawer to around 2.5 cm': ['drawer', 25], 'Close the lid to about 20 degrees': ['lid', 20], 'Close it about to 20 degrees': ['lid', 20],
    'Open the lid about halfway': ['lid', 55], 'Open it to about half way': ['lid', 55], 'Open the drawer roughly halfway': ['drawer', 35], 'Close the lid like halfway': ['lid', 55], 'Lift the lid about halfway': ['lid', 55], 'Open the lid up about halfway': ['lid', 55],
    'Open the lid a third of the way': ['lid', 36.67], 'Open it two thirds of the way': ['lid', 73.33], 'Open it two-thirds of the way': ['lid', 73.33], 'Open it a quarter of the way': ['lid', 27.5], 'Open it about three quarters of the way': ['lid', 82.5], 'Open it 1/3 of the way': ['lid', 36.67],
    'Open the drawer a quarter of the way': ['drawer', 22.5], 'Open the drawer to about three-quarters of the way': ['drawer', 47.5], 'Open the lid and the drawer a quarter of the way': ['lid,drawer', 27.5, 22.5],
  };
  for (const [said, want] of Object.entries(cases)) assert.deepEqual(opened(said), want, said);
  for (const said of ['Open it about 20 mm', 'Open the drawer about 45 degrees', 'Close it about 20 degrees', 'Open it by about 10 degrees', 'Open it about 10 degrees more', 'Open the door about halfway', 'Open it a third', 'Open it a third of the width', 'Open it 3 of the way', 'Open it another third of the way', 'Open the door a third of the way', 'Close the lid a third of the way']) assert.equal(opened(said), null, said);
});

test('a piece opens to a number without a unit, by an amount said first, a crack, or less', () => {
  const hinge = (group) => ({ id: `${group}_hinge`, group, min: 0, max: 110, now: 60 });
  const p = { ...emptyPart(), name: 'Box', features: ['lid', 'drawer', 'left_door', 'right_door'].map((group) => ({ id: `${group}_body`, group })), joints: [hinge('lid'), { id: 'drawer_slide', type: 'slide', group: 'drawer', min: 0, max: 50, now: 20 }] };
  const opened = (said, shownIn, part = p) => {
    const to = openedPartly(asOpenOrClose(plainWords(said), part, shownIn), part, shownIn);
    return to && [to.joints.map((j) => j.group).join(), ...to.places.map((place) => +place.toFixed(2)), ...(to.where ? [to.where] : [])];
  };
  const cases = {
    'Open the lid to 90.': ['lid', 90], 'Open the lid 45': ['lid', 45], 'Open it to 45': ['lid', 45], 'Open it about 45': ['lid', 45], 'Open the lid to forty five': ['lid', 45], 'Close the lid to 20': ['lid', 20], 'Open the lid up to 90': ['lid', 90], 'Swing the lid open to 90': ['lid', 90],
    'Open the drawer to 20': ['drawer', 20], 'Open up the drawer to 12.5': ['drawer', 12.5], 'Close the drawer to 0': ['drawer', 0],
    'Half open the lid': ['lid', 55], 'Half-open it': ['lid', 55], 'Halfway open the drawer': ['drawer', 25], 'Half close the lid': ['lid', 55], 'Half open the lid and the drawer': ['lid,drawer', 55, 25],
    'Fully open the lid': ['lid', 110, 'open'], 'Completely close the lid': ['lid', 0, 'closed'], 'Fully shut the drawer': ['drawer', 0, 'closed'],
    'Open the lid a crack': ['lid', 11], 'Open the lid just a crack': ['lid', 11], 'Open the drawer just a crack': ['drawer', 5], 'Close the lid to a crack': ['lid', 11], 'Open it just a bit': ['lid', 82],
    'Open the lid less': ['lid', 38], 'Open it a bit less': ['lid', 38], 'Open the drawer a little less': ['drawer', 10], 'Close the lid less': ['lid', 82],
  };
  for (const [said, want] of Object.entries(cases)) assert.deepEqual(opened(said), want, said);
  assert.deepEqual(opened('Open up the drawer to 1.5', 'in'), ['drawer', 38.1]);
  assert.equal(opened('Open the drawer to 20', 'in'), null, '20 inches is too far');
  for (const said of [
    'Open the lid to 300', 'Open the drawer to 60', 'Open the lid by 10', 'Close the lid 20', 'Close the lid a crack', 'Open the lid to minus 20', 'Open the lid to -20', 'Open the lid to a third', 'Open the drawer to 1/2', 'Open the lid to 45 percent',
    'Open the lid and the drawer to 20', 'Open the window to 20', 'Half open the window', 'Fully open the lid to 45', 'Half open', 'Open the lid a lot less', 'Open the lid less than that', 'The lid only opens to 90', 'Raise the lid to 30', 'Lift the lid 5',
  ]) assert.equal(opened(said), null, said);
  const doors = { ...p, joints: [hinge('left_door'), hinge('right_door')] };
  assert.equal(opened('Open the door to 45', 'mm', doors), null, 'either door');
  assert.deepEqual(opened('Open the left door to 45', 'mm', doors), ['left_door', 45]);
});

test('other ways to say open and close mean the same, and lifting or folding only for a piece on a hinge', () => {
  const p = {
    ...emptyPart(), name: 'Box',
    features: [{ id: 'cover', group: 'lid' }, { id: 'plate', group: 'tray' }, { id: 'board', group: 'shelf' }, { id: 'cap', group: 'pop_up_cap' }],
    joints: [{ id: 'lid_hinge', group: 'lid', min: 0, max: 90, now: 0 }, { id: 'tray_slide', type: 'slide', group: 'tray', min: 0, max: 40, now: 0 }, { id: 'cap_hinge', group: 'pop_up_cap', min: 0, max: 90, now: 0 }],
  };
  const same = (said, part = p) => asOpenOrClose(plainWords(said), part);
  const cases = {
    'open the lid': ['Open up the lid.', 'Open the lid up', 'Can you lift the lid, please?', 'Lift up the lid', 'Lift the lid up', 'Raise the lid', 'Flip the lid open', 'Fold the lid open', 'Open the lid'],
    'close the lid': ['Close up the lid', 'Close the lid up', 'Lower the lid', 'Lower the lid down', 'Fold the lid down', 'Flip the lid shut', 'Flip the lid closed'],
    'open it': ['Flip it open'], 'close it': ['Flip it shut'],
    'open the tray': ['Open up the tray'], 'open the pop up cap': ['Open the pop up cap', 'Lift the pop up cap'],
  };
  for (const [want, all] of Object.entries(cases)) for (const said of all) assert.equal(same(said), want, said);
  const places = (said) => openedPartly(same(said), p)?.places;
  assert.deepEqual(places('Lift the lid halfway'), [45]);
  assert.deepEqual(places('Lift the lid up halfway'), [45]);
  assert.deepEqual(places('Flip the lid open all the way'), [90]);
  assert.deepEqual(places('Raise the lid to 30 degrees'), [30]);
  for (const said of ['Raise the lid 30 degrees', 'Lift up the lid by 30 degrees', 'Lift the lid about 30 degrees']) assert.equal(same(said), plainWords(said), `${said}, which is by how much`);
  for (const said of [
    'Raise the shelf', 'Open up the shelf', 'Lift the tray', 'Lower the tray', 'Flip the tray open', 'Lift the lid 10 mm', 'Raise the lid by 5 mm', 'Lower the lid 5 mm', 'Lower the lid by 5 mm',
    'Lift it', 'Lower it', 'Flip it', 'Flip the lid', 'Lift the lid off', 'Lift the box', 'Lower the box', 'Lift the lid and make it red', 'Make the lid lower',
  ]) assert.equal(same(said), plainWords(said), said);
  assert.equal(same('Flip it open', { ...p, joints: [p.joints[1]] }), 'flip it open', 'a slide does not flip');
});

test('a piece opens or closes all the way, or a fifth of its way from where it stands, and never beyond its ends', () => {
  const part = (lid, tray) => ({ ...emptyPart(), name: 'Box', features: [{ id: 'cover', group: 'lid' }, { id: 'tray', group: 'drawer' }], joints: [{ id: 'lid_hinge', group: 'lid', min: 0, max: 90, now: lid }, { id: 'drawer_slide', type: 'slide', group: 'drawer', min: 10, max: 60, now: tray }] });
  const opened = (said, lid = 30, tray = 30) => {
    const to = openedPartly(plainWords(said), part(lid, tray));
    return to && [to.joints.map((j) => j.group).join(), ...to.places, ...(to.where ? [to.where] : [])];
  };
  const cases = {
    'Open it a bit more.': ['lid', 48], 'Open it a bit': ['lid', 48], 'Open it a little': ['lid', 48], 'Open the lid a little more, please': ['lid', 48], 'Open it more': ['lid', 48], 'Open the lid further': ['lid', 48], 'Open it up a little bit further': ['lid', 48], 'Swing the lid open a bit more': ['lid', 48],
    'Close it a bit.': ['lid', 12], 'Close the lid a little more': ['lid', 12], 'Close it further': ['lid', 12],
    'Open the lid all the way.': ['lid', 90, 'open'], 'Open it fully': ['lid', 90, 'open'], 'Open the box completely': ['lid', 90, 'open'],
    'Close the lid fully.': ['lid', 0, 'closed'], 'Close it all the way': ['lid', 0, 'closed'], 'Close it completely': ['lid', 0, 'closed'],
    'Open the drawer a bit more': ['drawer', 40], 'Close the drawer a bit': ['drawer', 20], 'Open the drawer all the way': ['drawer', 60, 'open'], 'Close the drawer fully': ['drawer', 10, 'closed'],
  };
  for (const [said, want] of Object.entries(cases)) assert.deepEqual(opened(said), want, said);
  assert.deepEqual(opened('Open it a bit more', 80), ['lid', 90]);
  assert.deepEqual(opened('Close it a bit more', 10), ['lid', 0]);
  assert.deepEqual(opened('Open the drawer more', 0, 55), ['drawer', 60]);
  assert.deepEqual(opened('Close the drawer more', 0, 15), ['drawer', 10]);
  for (const said of ['Open the door all the way', 'Open the door a bit more', 'Close the gap a bit', 'Close the gap fully', 'Open it a lot more', 'Open the lid a bit more than that', 'Make the lid open all the way', 'Open the hole all the way through']) assert.equal(opened(said), null, said);
});

test('a sliding piece goes out, in, halfway or to a length, and a hinge or a longer sentence is left alone', () => {
  const slide = (group, min, max) => ({ id: `${group}_slide`, type: 'slide', group, min, max, now: min });
  const p = { ...emptyPart(), name: 'Box', features: ['lid', 'tray', 'drawer_2'].map((group) => ({ id: `${group}_body`, group })), joints: [{ id: 'lid_hinge', group: 'lid', min: 0, max: 110, now: 0 }, slide('tray', 0, 40)] };
  const slid = (said) => {
    const to = slidTo(plainWords(said), p);
    return to && [to.joints.map((j) => j.group).join(), ...to.places];
  };
  const cases = {
    'Slide the tray out.': ['tray', 40], 'Pull the tray out': ['tray', 40], 'Push the tray in': ['tray', 0], 'Slide the tray out 10 mm': ['tray', 10],
    'Can you pull it out, please?': ['tray', 40], 'Push it in': ['tray', 0], 'Pull it out to 2 cm': ['tray', 20], 'Slide the tray out half an inch': ['tray', 12.7], 'Pull it out 1 in': ['tray', 25.4], 'Pull the tray out 90 mm': ['tray', 40],
    'Slide the tray out halfway': ['tray', 20], 'Pull it half way out': ['tray', 20], 'Push the tray in half-way': ['tray', 20],
  };
  for (const [said, want] of Object.entries(cases)) assert.deepEqual(slid(said), want, said);
  assert.equal(slidTo('slide the tray out', p).where, 'out');
  assert.equal(slidTo('slide the tray out 10 mm', p).where, undefined);
  for (const said of [
    'Slide the lid out', 'Slide the lid out 10 mm', 'Pull the box out', 'Slide the door out', 'Pull the tray out of the case and make it longer', 'Pull the tray out of the case', 'Slide the tray', 'Pull it apart', 'Put it back in',
    'Slide the tray out 10', 'Slide the tray out 45 degrees', 'Slide the tray out by 10 mm', 'Slide the tray out 10 mm more', 'Slide the tray out another 10 mm', 'Push the tray in 10 mm', 'The tray slides out',
  ]) assert.equal(slid(said), null, said);
  p.joints.push(slide('drawer_2', 5, 60));
  assert.deepEqual(slid('Pull it out'), ['tray,drawer_2', 40, 60]);
  assert.deepEqual(slid('Slide the drawer 2 in'), ['drawer_2', 5]);
  p.joints = p.joints.slice(0, 1);
  assert.equal(slid('Pull it out'), null, 'nothing slides');
});

test('a sliding piece moves with the way before its name, with "back", all the way or a fifth of its way', () => {
  const slide = (group, now) => ({ id: `${group}_slide`, type: 'slide', group, min: 0, max: 50, now });
  const part = (groups, now) => ({ ...emptyPart(), name: 'Box', features: ['lid', ...groups].map((group) => ({ id: `${group}_body`, group })), joints: [{ id: 'lid_hinge', group: 'lid', min: 0, max: 110, now: 0 }, ...groups.map((group) => slide(group, now))] });
  const slid = (said, now = 20, groups = ['tray']) => {
    const to = slidTo(plainWords(said), part(groups, now));
    return to && [to.joints.map((j) => j.group).join(), ...to.places, ...(to.where ? [to.where] : [])];
  };
  const out = ['tray', 50, 'out'];
  const back = ['tray', 0, 'in'];
  const cases = {
    'Pull out the tray.': out, 'Slide out the tray': out, 'Pull the tray all the way out': out, 'Pull it out all the way': out, 'Pull out the tray all the way': out, 'Slide the tray back out': out, 'Pull it out fully': out,
    'Push in the tray': back, 'Slide the tray back in': back, 'Push the tray back in, please': back, 'Push it back in': back, 'Push it in all the way': back, 'Push it all the way back in': back, 'Slide back in the tray': back,
    'Slide the tray out a bit': ['tray', 30], 'Pull it out a little': ['tray', 30], 'Pull it out a bit more': ['tray', 30], 'Pull the tray out further': ['tray', 30], 'Pull it a bit further out': ['tray', 30], 'Pull out the tray a little bit': ['tray', 30],
    'Push the tray in a bit': ['tray', 10], 'Slide it back in a little': ['tray', 10], 'Push it further in': ['tray', 10], 'Push in the tray a bit more': ['tray', 10],
    'Pull out the tray halfway': ['tray', 25], 'Slide the tray back in halfway': ['tray', 25], 'Pull out the tray 10 mm': ['tray', 10], 'Slide out the tray to 2 cm': ['tray', 20],
  };
  for (const [said, want] of Object.entries(cases)) {
    assert.deepEqual(slid(said), want, said);
    if (/tray/.test(said)) assert.equal(slid(said.replace('tray', 'lid')), null, `${said}, for a hinge`);
  }
  assert.deepEqual(slid('Pull it out a bit', 45), ['tray', 50]);
  assert.deepEqual(slid('Push it in a bit', 5), ['tray', 0]);
  for (const said of ['Pull out the tray and make it longer', 'Pull out the tray of the case', 'Pull out the door', 'Pull out the tray by 10 mm', 'Pull out the tray another 10 mm', 'Push in the tray 10 mm', 'Pull it halfway out a bit', 'Push it back', 'Pull out']) assert.equal(slid(said), null, said);

  for (const said of ['Pull out the pull-out tray', 'Slide the pull-out tray out', 'Slide the pull out tray all the way out']) assert.deepEqual(slid(said, 20, ['pull_out_tray']), ['pull_out_tray', 50, 'out'], said);
  assert.deepEqual(slid('Push the pull-out tray back in', 20, ['pull_out_tray']), ['pull_out_tray', 0, 'in']);
  assert.deepEqual(slid('Slide the seat back out', 20, ['seat', 'seat_back']), ['seat_back', 50, 'out'], 'the longest name goes first');
  assert.deepEqual(slid('Slide the seat back out', 20, ['seat']), ['seat', 50, 'out']);
});

test('the axis of a joint can be a slanted direction', () => {
  const size = (value, unit = 'mm') => ({ label: 'Size', value, unit, source: 'said' });
  const p = { ...withParams({ reach: size(30), rise: size(40), tilt: size(20, 'deg') }), features: [{ id: 'flap_body', group: 'flap' }] };
  const flap = { id: 'flap_hinge', group: 'flap', axis: [1, 1, 0], at: [0, 0, 0], min: 0, max: 90, now: 0 };
  const take = (axis, more) => applyLine(p, { joint: { ...flap, axis, ...more } });
  const way = () => placedJoints(p)[0].axis.map((v) => +v.toFixed(6));
  assert.equal(take([1, 1, 0]).isNew, true);
  assert.deepEqual(p.joints, [flap], 'kept as written');
  assert.deepEqual(way(), [0.707107, 0.707107, 0]);
  for (const [axis, text] of [
    [[0, 0, 0], /flap_hinge.*\[0, 0, 0\] points nowhere/], [['reach-30', 0, 0], /points nowhere/], [[1, 1], /three numbers/],
    [['nope', 0, 1], /unknown size "nope"/], [[null, 0, 1], /expected a size/], [undefined, /unknown axis/], ['Q', /unknown axis "Q"/],
  ]) assert.match(take(axis).text, text);
  assert.deepEqual(p.joints, [flap], 'a refused one changes nothing');

  const turned = (axis) => {
    take(axis);
    const [{ line }] = turnedRound('the flap opens the wrong way', p).turns;
    applyLine(p, line);
    return p.joints[0].axis;
  };
  assert.deepEqual(turned([1, -2, 0]), [-1, 2, 0]);
  assert.deepEqual(turned(['reach', 0, 'rise - 5']), ['-(reach)', 0, '-(rise - 5)']);
  assert.deepEqual(turned(p.joints[0].axis), ['reach', 0, 'rise - 5'], 'twice is as before');

  // Making the part bigger turns no axis, also where a size stands beside a plain length.
  for (const more of [{}, { type: 'slide' }]) {
    for (const [axis, after] of [
      [[1, 1, 0], [1, 1, 0]], [['reach', 0, 'rise'], ['reach', 0, 'rise']], [['cos(tilt)', 0, 'sin(tilt)'], ['cos(tilt)', 0, 'sin(tilt)']],
      [['reach/rise', 1, 0], ['reach/rise', 1, 0]], [['reach', 0, 40], ['reach', 0, 80]],
    ]) {
      take(axis, more);
      const before = way();
      const big = clone(p);
      scaleWhole(big, 2);
      assert.deepEqual(big.joints[0].axis, after);
      assert.deepEqual(placedJoints(big)[0].axis.map((v) => +v.toFixed(6)), before);
    }
  }

  take(['reach', 0, 1]);
  assert.match(applyLine(p, { remove: 'reach' }).text, /still used/);
  applyLine(p, { param: 'reach', value: 0, unit: 'mm', source: 'typed' });
  take([0, 'rise', 0]);
  applyLine(p, { param: 'rise', value: 0, unit: 'mm', source: 'typed' });
  assert.deepEqual(placedJoints(p), [], 'one that points nowhere at the new sizes is left out');
});

test('a slanted axis of a new piece follows its sizes to their free names', () => {
  const p = { ...withParams({ rise: { label: 'Rise', value: 4, unit: 'mm', source: 'said' } }), features: [{ id: 'base', type: 'extrude', depth: 'rise' }] };
  const names = {};
  const piece = { steps: [], shared: [], group: 'flap' };
  applyLine(p, lineForPiece({ param: 'rise', value: 9, unit: 'mm', source: 'guess', label: 'Flap rise' }, piece, p, names).line);
  const { line } = lineForPiece({ joint: { id: 'flap_hinge', group: 'flap', axis: ['rise', 0, 1], at: [0, 0, 'rise'] } }, piece, p, names);
  assert.deepEqual([line.joint.axis, line.joint.at], [['rise_2', 0, 1], [0, 0, 'rise_2']]);
});

test('"the lid opens the wrong way" turns the way of that piece round, and leaves the rest of its joint', () => {
  const hinge = (group, more) => ({ id: `${group}_hinge`, group, axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 30, ...more });
  const groups = ['lid', 'drawer', 'crank', 'rod', 'arm', 'hook', 'small_gear', 'big_gear', 'left_door', 'right_door', 'left_flap', 'right_flap'];
  const p = {
    ...emptyPart(),
    name: 'Box',
    params: { deep: { value: 40, unit: 'mm', label: 'Depth', source: 'said' } },
    features: groups.map((group) => ({ id: `${group}_body`, group })),
    joints: [
      hinge('lid'), { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 40, now: 10, ends: { max: 'deep' } },
      hinge('crank'), hinge('rod', { on: 'crank' }), hinge('arm'), hinge('hook', { on: 'arm' }),
      hinge('small_gear', { min: -360, max: 360 }), hinge('big_gear', { min: -180, max: 180, now: -15 }),
      hinge('left_door'), hinge('right_door', { min: -90, max: 0, now: -30 }), hinge('left_flap', { axis: 'z' }), hinge('right_flap'),
    ],
    ties: [
      { id: 'pin', groups: ['rod', 'lever'], at: [0, 0, 0] },
      { id: 'mesh', joints: ['small_gear_hinge', 'big_gear_hinge'], ratio: -0.5 },
      { id: 'doors', joints: ['left_door_hinge', 'right_door_hinge'], ratio: -1 },
    ],
  };
  const lines = (said, part = p) => turnedRound(plainWords(said), part)?.turns.map(({ line }) => line) ?? null;
  const joint = (group) => asWritten(p.joints.find((j) => j.group === group));
  const lid = [{ joint: { ...joint('lid'), axis: '-X' } }];
  const drawer = [{ joint: { ...joint('drawer'), axis: '+Y' } }];
  assert.equal(drawer[0].joint.max, 'deep', 'an end that follows a size still does');
  for (const said of ['The lid opens the wrong way.', 'the lid should open the other way', 'The lid is opening in the wrong direction', 'Can you make the lid open the other way, please?', 'the lid needs to swing up the opposite way', 'the lid turns the wrong way round', 'The lid bends the wrong way.', 'the lid should bend the other way', 'the lid is bending in the wrong direction']) assert.deepEqual(lines(said), lid, said);
  for (const said of ['The drawer slides out the wrong way', 'the drawer should slide the other way', 'the drawer opens the wrong way']) assert.deepEqual(lines(said), drawer, said);
  assert.deepEqual(lines('the flaps open the wrong way'), [{ joint: { ...joint('left_flap'), axis: '-z' } }, { joint: { ...joint('right_flap'), axis: '-X' } }]);

  const mesh = (ratio) => ({ ...p, ties: p.ties.map((t) => (t.id === 'mesh' ? { ...t, ratio } : t)) });
  const ratioOf = (part) => lines('the big gear turns the wrong way', part)[0].tie.ratio;
  assert.equal(ratioOf(p), 0.5);
  assert.equal(ratioOf(mesh('-teeth/24')), '-(-teeth/24)');
  assert.equal(ratioOf(mesh('-(-teeth/24)')), '-teeth/24', 'twice is as it was');
  assert.equal(ratioOf(mesh('-(a+1)/(b+1)')), '-(-(a+1)/(b+1))');
  assert.deepEqual(lines('the right door opens the wrong way'), [{ joint: { ...joint('right_door'), axis: '-X' } }], 'its ends allow only one side of 0');
  const played = { ...p, motion: { id: 'm', moves: [{ together: [{ joint: 'big_gear_hinge', to: 90, s: 1 }] }] } };
  assert.equal(lines('the big gear turns the wrong way', played)[0].joint.axis, '-X', 'the motion still moves the gears as before');

  for (const said of [
    'the crank turns the wrong way', 'the rod swings the wrong way', // pinned
    'the small gear turns the wrong way', 'the doors open the wrong way', // takes another along
    'the crank bends the wrong way', 'the small gear bends the wrong way', 'the drawer bends the wrong way',
    'the lid slides the wrong way', 'the drawer turns the wrong way', 'the handle opens the wrong way', 'the box turns the wrong way',
    'turn it the other way', 'it opens the wrong way', 'turn the lid the other way', 'the lid does not open the wrong way', 'the lid is on the wrong way', 'the lid opens the wrong way when I press it',
  ]) assert.equal(lines(said), null, said);
  assert.ok(lines('the arm turns the wrong way'), 'what only sits on it goes along');
  assert.equal(lines('the arm turns the wrong way', { ...p, ties: [{ id: 'pin', groups: ['base', 'hook'], at: [0, 0, 0] }] }), null, 'pinned by what sits on it');
});

test('a piece on a hinge turns by an angle from where it stands, or to one, held between its ends', () => {
  const hinge = (group, min, max, now) => ({ id: `${group}_hinge`, group, min, max, now });
  const p = { ...emptyPart(), name: 'Winch', features: ['crank', 'wheel_2', 'tray'].map((group) => ({ id: `${group}_body`, group })), joints: [hinge('crank', 0, 360, 100), hinge('wheel_2', -90, 90, 0), { ...hinge('tray', 0, 40, 0), type: 'slide' }] };
  const turned = (said) => {
    const to = turnedTo(plainWords(said), p);
    return to && [to.name, to.joints.map((j) => j.group).join(), ...to.places];
  };
  const cases = {
    'Turn the crank 90 degrees.': ['crank', 'crank', 190], 'Can you spin the crank by ninety degrees, please?': ['crank', 'crank', 190], 'Rotate the crank 22.5°': ['crank', 'crank', 122.5],
    'Rotate the crank to 45 degrees': ['crank', 'crank', 45], 'Turn the crank back to 45 degrees': ['crank', 'crank', 45],
    'Turn the crank back 90 degrees': ['crank', 'crank', 10], 'Turn the crank back by 30 degrees': ['crank', 'crank', 70],
    'Turn the crank 300 degrees': ['crank', 'crank', 360], 'Turn the crank back 300 degrees': ['crank', 'crank', 0], 'Turn the crank to 400 degrees': ['crank', 'crank', 360],
    'Turn the wheel 2 45 degrees': ['wheel 2', 'wheel_2', 45], 'Turn the wheel 2 back 45 degrees': ['wheel 2', 'wheel_2', -45], 'Turn the crank hinge 10 degrees': ['crank hinge', 'crank', 110],
  };
  for (const [said, want] of Object.entries(cases)) assert.deepEqual(turned(said), want, said);
  for (const said of [
    'Turn it 90 degrees', 'Turn 90 degrees', 'Turn it around', 'Turn the crank', 'Turn the crank around', 'Turn the model to the left', 'Turn the winch 90 degrees', 'Turn the model 90 degrees',
    'Turn the crank 90', 'Turn the crank 10 mm', 'Turn the tray 10 degrees', 'Turn the tray 10 mm', 'Turn the door 90 degrees', 'Turn the crank back minus 45 degrees', 'Turn the crank back by -45 degrees', 'Turn the crank 90 degrees and make it red', 'The crank turns 90 degrees',
  ]) assert.equal(turned(said), null, said);
  p.name = 'Crank';
  assert.deepEqual(turned('Turn the crank 90 degrees'), ['crank', 'crank', 190], 'a piece with the same name as the part');
});

test('a hinge turns by an amount said in turns as by the same amount in degrees', () => {
  const joint = (id, group, more) => ({ id, group, type: 'hinge', axis: '+Z', at: [0, 0, 0], min: -360, max: 360, now: 0, ...more });
  const part = (...joints) => ({ ...emptyPart(), name: 'Winch', features: ['foot', ...joints.map((j) => j.group)].map((group) => ({ id: `${group}_body`, group })), joints });
  const winch = (more) => part(joint('crank_hinge', 'crank', more), joint('base_turn', 'turn', more), joint('wrist_tilt', 'wrist', more), joint('wrist_twist', 'roll', more), joint('spring_hinge', 'spring', more), joint('tray_slide', 'tray', { type: 'slide' }));
  const turned = (said, on = winch()) => {
    const to = turnedTo(plainWords(said), on);
    return to && [to.joints.map((j) => j.id).join(), ...to.places];
  };
  for (const [amount, angle] of [
    ['a quarter turn', 90], ['a quarter of a turn', 90], ['a quarter-turn', 90], ['1/4 turn', 90], ['half a turn', 180], ['a half turn', 180], ['half of a turn', 180], ['three quarters of a turn', 270], ['three-quarters of a turn', 270],
    ['a full turn', 360], ['one turn', 360], ['one full turn', 360], ['two turns', 720], ['two full turns', 720], ['one and a half turns', 540], ['1 1/2 turns', 540],
  ]) {
    const far = winch({ min: -1000, max: 1000 });
    for (const [said, want] of [[`Turn the crank ${amount}.`, angle], [`rotate the crank by ${amount}`, angle], [`turn the crank back ${amount}`, -angle], [`spin the crank back by ${amount}, please`, -angle]]) assert.deepEqual(turned(said, far), ['crank_hinge', want], said);
    for (const said of [`turn the base ${amount} to the right`, `turn the base right ${amount}`]) assert.deepEqual(turned(said, far), ['base_turn', angle], said);
    assert.deepEqual(turned(`turn the base ${amount} to the left`, far), ['base_turn', -angle], amount);
  }
  assert.deepEqual(turned('turn the crank a quarter turn', winch({ now: 20 })), ['crank_hinge', 110], 'from where it stands');
  assert.deepEqual(turned('turn the crank two turns'), ['crank_hinge', 360], 'held at its end');
  assert.deepEqual(turned('twist the wrist a quarter turn'), ['wrist_twist', 90]);
  assert.deepEqual(turned('turn the base half a turn'), ['base_turn', 180]);
  const wheels = part(joint('a', 'wheel_1'), joint('b', 'wheel_2'));
  assert.deepEqual(turned('turn the wheel 2 a quarter turn', wheels), ['b', 90]);
  assert.deepEqual(turned('turn the wheel 2 turn left', part(joint('wheel_2_turn', 'wheel'))), ['wheel_2_turn', -45], 'the name of the joint, not two turns');
  assert.equal(turned('turn the wheel 2 half a turn', wheels), null, 'not a whole turn');
  for (const said of [
    'A spring with two turns', 'make the thread three turns', 'make the spring two turns', 'set the spring to two turns', 'twist the spring to three turns', 'move the spring two turns', 'the crank makes two turns', 'turn the tray half a turn', 'turn the shelf half a turn',
    'turn the winch half a turn', 'turn it half a turn', 'turn the crank two', 'turn the crank half', 'turn the crank half a turn and make it red', 'turn the crank half a turned rod',
  ]) assert.equal(turned(said), null, said);
});

test('"turn the base left" brings the front of a piece on an upright hinge that way, whichever way its axis points', () => {
  const joint = (id, group, more) => ({ id, group, type: 'hinge', axis: '+Z', at: [0, 0, 0], min: -90, max: 90, now: 0, ...more });
  const part = (joints, params = {}) => ({ ...emptyPart(), name: 'Arm', params, features: ['base', ...joints.map((j) => j.group)].map((group) => ({ id: `${group}_body`, group })), joints });
  const base = (more) => part([joint('base_turn', 'turn', more)]);
  const turned = (said, on) => turnedTo(plainWords(said), on)?.places ?? null;
  const front = (said, on) => { // how far to the right a point at the front goes
    const { joints } = mechanismOf(on);
    const [{ id, group, now }] = joints;
    return pointAt(joints, { [id]: turned(said, on)[0] }, group, [0, -10, 0])[0] - pointAt(joints, { [id]: now }, group, [0, -10, 0])[0];
  };
  for (const axis of ['+Z', '-Z', [0, 0, 2], [0, 0, -2]]) {
    const way = [axis].flat().join().includes('-') ? -1 : 1;
    for (const said of ['Turn the base left 45 degrees.', 'turn the base 45 degrees to the left', 'Rotate the base to the left 45 degrees', 'turn the base left by 45 degrees', 'Can you spin the base 45 degrees left, please?', 'turn the base left', 'swing the base to the left']) {
      assert.deepEqual(turned(said, base({ axis })), [-45 * way], `${said} about ${axis}`);
      assert.ok(front(said, base({ axis })) < -1, `${said} about ${axis}`);
    }
    for (const said of ['Rotate the base to the right 30 degrees', 'turn the base 30 degrees to the right', 'rotate the base to the right']) assert.ok(front(said, base({ axis })) > 1, `${said} about ${axis}`);
  }
  assert.deepEqual(turned('rotate the base to the right 30 degrees', base({ now: 20 })), [50], 'from where it stands');
  assert.deepEqual(turned('turn the base right 80 degrees', base({ now: 20 })), [90], 'held at its end');
  assert.deepEqual(turned('turn the base left', base({ min: 0, axis: '-Z' })), [45]);

  const carried = (now) => part([joint('head_turn', 'head', { on: 'neck' }), joint('neck_flip', 'neck', { axis: '+Y', max: 180, now })]);
  assert.deepEqual([0, 180, 90].map((now) => turned('turn the head left', carried(now))), [[-45], [45], null], 'the axis as it stands now');

  const wheels = part([joint('a', 'wheel_left'), joint('b', 'wheel_2')]);
  assert.deepEqual(turned('turn the wheel left 30 degrees', wheels), [30], 'the name of the piece goes first');
  assert.equal(turned('turn the wheel left', wheels), null, 'the piece or the way');
  assert.deepEqual(turned('turn the wheel 2 left 30 degrees', wheels), [-30]);

  for (const axis of ['+X', '-Y', [0, 1, 1]]) assert.equal(turned('turn the base left 45 degrees', base({ axis })), null, `about ${axis}`);
  assert.equal(turned('turn the base left 45 degrees', base({ type: 'slide' })), null);
  for (const said of [
    'turn it left 45 degrees', 'turn it to the left', 'turn the model left 45 degrees', 'turn the arm left 45 degrees', 'turn the shelf left', 'tilt the base left', 'turn the base left 5 mm', 'turn the base left 45', 'turn the base left -45 degrees',
    'turn the base left to 45 degrees', 'turn the base 45 degrees left 45 degrees', 'turn the base to the left side', 'turn the base left 45 degrees and make it red',
  ]) assert.equal(turned(said, base()), null, said);
  const angle = { turn: { label: 'Base angle', value: 20, unit: 'deg', source: 'said' } };
  assert.equal(turned('swing the base left', part([joint('base_turn', 'turn')], angle)), null);
});

test('bend, tilt, swing, move and set turn a hinge by or to an angle', () => {
  const hinge = (group, min, max, now) => ({ id: `${group}_hinge`, group, type: 'hinge', min, max, now });
  const part = (elbow = 0, params = {}) => ({ ...emptyPart(), name: 'Arm', params, features: ['elbow', 'wrist', 'tray'].map((group) => ({ id: `${group}_body`, group })), joints: [hinge('elbow', -60, 60, elbow), hinge('wrist', -45, 45, 10), { ...hinge('tray', 0, 40, 0), type: 'slide' }] });
  const turned = (said, on = part()) => turnedTo(plainWords(said), on)?.places ?? null;
  const cases = {
    'Bend the elbow 30 degrees.': [30], 'Bend the elbow 90 degrees': [60], 'Bend the elbow back 30 degrees': [-30], 'Can you bend the elbow by thirty degrees, please?': [30],
    'Tilt the wrist 20 degrees': [30], 'Tilt the wrist to 20 degrees': [20], 'Swing the wrist 5°': [15], 'Move the wrist back 20 degrees': [-10], 'Move the elbow to 45 degrees': [45],
    'Set the elbow to 30 degrees': [30], 'Set the elbow back to 0 degrees': [0], 'Set the elbow to 90 degrees': [60], 'Bend the elbow and the wrist 20 degrees': [20, 30],
  };
  for (const [said, want] of Object.entries(cases)) assert.deepEqual(turned(said), want, said);
  assert.deepEqual(turned('Bend the elbow 30 degrees', part(10)), [40], 'from where it stands');
  assert.deepEqual(turned('Set the elbow to 30 degrees', part(10)), [30], 'to a place');
  for (const said of [
    'Set the elbow 30 degrees', 'Set the elbow by 30 degrees', 'Set the elbow back 30 degrees', 'Set the elbow to 30', 'Set the elbow to 30 mm', 'Bend the elbow', 'Bend it 30 degrees',
    'Move the tray 10 degrees', 'Set the tray to 10 degrees', 'Move the arm 30 degrees', 'Set the arm to 30 degrees', 'Tilt the shelf 20 degrees', 'Tilt it up', 'Tilt it up 20 degrees', 'Tilt the model up 20 degrees',
  ]) assert.equal(turned(said), null, said);
  const size = (label, unit) => part(0, { bend: { label, value: 20, unit, source: 'said' } });
  for (const said of ['Set the elbow to 30 degrees', 'Bend the elbow 30 degrees']) {
    for (const label of ['Elbow', 'Elbow angle']) assert.equal(turned(said, size(label, 'deg')), null, `${said}, with the size ${label}`);
    assert.deepEqual(turned(said, size('Elbow', 'mm')), [30], 'a length is no angle');
    assert.deepEqual(turned(said, size('Wrist angle', 'deg')), [30], 'the angle of something else');
  }
  assert.deepEqual(turned('Turn the elbow 30 degrees', size('Elbow angle', 'deg')), [30]);
});

test('"move the elbow to 45" and "put the elbow at 45 degrees" turn the one hinge that is meant to that angle', () => {
  const hinge = (id, group, min, max, more) => ({ id, group, type: 'hinge', min, max, now: 10, ...more });
  const mm = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const joints = [
    hinge('base_turn', 'turn', -90, 90), hinge('shoulder', 'upper', -45, 60), hinge('elbow', 'fore', -60, 60), hinge('wrist_tilt', 'wrist', -70, 70), hinge('wrist_twist', 'roll', -90, 90),
    hinge('tray_slide', 'tray', 0, 60, { type: 'slide' }),
  ];
  const params = { base_h: mm('Base height (houses servo)', 50), upper_len: mm('Shoulder to elbow', 120), fore_len: mm('Elbow to wrist pivot', 100), wall: mm('Base wall', 3), hole: mm('Hole diameter', 5) };
  const arm = (more = {}) => ({ ...emptyPart(), name: 'Robot arm', params: { ...params, ...more }, features: ['base', 'hole', ...joints.map((j) => j.group)].map((group) => ({ id: `${group}_body`, group })), joints });
  const turned = (said, on = arm()) => {
    const to = turnedTo(plainWords(said), on);
    return to && [to.joints.map((j) => j.id).join(), ...to.places];
  };
  for (const [said, ...want] of [
    ['Move the elbow to 45.', 'elbow', 45], ['turn the elbow to 45', 'elbow', 45], ['swing the shoulder to 30', 'shoulder', 30], ['put the elbow at 45 degrees', 'elbow', 45],
    ['put the elbow at 45', 'elbow', 45], ['Can you move the elbow to forty five, please?', 'elbow', 45], ['move the elbow back to 0', 'elbow', 0], ['put the elbow back at 0 degrees', 'elbow', 0],
    ['move the elbow to -30', 'elbow', -30], ['put the elbow at minus 30 degrees', 'elbow', -30], ['move the elbow to 90', 'elbow', 60], ['put the shoulder at -80 degrees', 'shoulder', -45],
    ['tilt the wrist to 20', 'wrist_tilt', 20], ['turn the base to 45', 'base_turn', 45], ['move the base to 45 degrees', 'base_turn', 45],
  ]) assert.deepEqual(turned(said), want, said);
  for (const said of [
    'move the hole to 45', 'set the wall to 3', 'put the hole at 45 degrees', 'put the wall at 3', 'move the tray to 45', 'put the tray at 45 degrees', 'move the robot arm to 45', 'move it to 45',
    'turn the elbow 45', 'turn the elbow by 45', 'turn the elbow back 45', 'put the elbow 45 degrees', 'put the elbow to 45', 'turn the elbow at 45 degrees', 'set the elbow to 45',
    'move the elbow to 45 mm', 'move the elbow to 45 percent', 'move the elbow to 400', 'move the elbow to 3/8', 'move the elbow to 0.5', 'move the elbow to 45 and make it red',
    'move the wrist to 20', 'move the elbow and the shoulder to 20', 'move the base to 45', 'put the base at 45',
  ]) assert.equal(turned(said), null, said);
  for (const label of ['Elbow', 'Elbow height', 'Elbow position']) {
    assert.equal(turned('move the elbow to 45', arm({ size: mm(label, 40) })), null, `may be the ${label}`);
    assert.deepEqual(turned('swing the elbow to 45', arm({ size: mm(label, 40) })), ['elbow', 45], 'a length does not swing');
  }
  for (const said of ['move the elbow to 45', 'turn the elbow to 45', 'put the elbow at 45 degrees']) assert.equal(turned(said, arm({ size: mm('Elbow angle', 20, 'deg') })), null, `${said}, with an angle of that name`);
});

test('a verb that is in the id of a joint moves that one of several with the same name', () => {
  const joint = (id, group, more) => ({ id, group, type: 'hinge', min: -90, max: 90, now: 10, ...more });
  const part = (name, joints, params = {}) => ({ ...emptyPart(), name, params, features: ['base', ...joints.map((j) => j.group)].map((group) => ({ id: `${group}_body`, group })), joints });
  const turned = (said, on) => {
    const to = turnedTo(plainWords(said), on);
    return to && [to.name, to.joints.map((j) => j.id).join(), ...to.places];
  };
  const wrist = [joint('wrist_tilt', 'wrist'), joint('wrist_twist', 'roll')];
  const arm = part('Robot arm', [joint('elbow', 'fore'), ...wrist]);
  const camera = part('Camera mount', [joint('head_pan', 'yoke'), joint('head_tilt', 'cradle'), joint('head_roll', 'plate')]);
  const crank = part('Winch', [joint('crank_hinge', 'crank')]);
  for (const [said, on, want] of [
    ['Twist the wrist 45 degrees.', arm, ['wrist', 'wrist_twist', 55]], ['Twist the wrist back by 45 degrees', arm, ['wrist', 'wrist_twist', -35]], ['Twist the wrist to -30 degrees', arm, ['wrist', 'wrist_twist', -30]],
    ['Tilt the wrist 20 degrees', arm, ['wrist', 'wrist_tilt', 30]], ['Turn the wrist 45 degrees', arm, ['wrist', 'wrist_twist', 55]], ['Roll the wrist 45 degrees', arm, ['wrist', 'wrist_twist', 55]],
    ['Twist the elbow 20 degrees', arm, ['elbow', 'elbow', 30]], ['Twist the elbow and the wrist 20 degrees', arm, null], ['Twist the robot arm 20 degrees', arm, null], ['Twist the wrist', arm, null],
    ['Tilt the wrist 20 degrees', part('Arm', [joint('wrist_tilt', 'hand'), joint('wrist_twist', 'wrist')]), ['wrist', 'wrist_tilt', 30]],
    ['Pan the head 20 degrees', camera, ['head', 'head_pan', 30]], ['Tilt the head 20 degrees', camera, ['head', 'head_tilt', 30]], ['Roll the head 20 degrees', camera, ['head', 'head_roll', 30]],
    ['Twist the head 20 degrees', camera, null], ['Turn the head 20 degrees', camera, null],
    ['Twist the crank 20 degrees', crank, ['crank', 'crank_hinge', 30]], ['Roll the crank to 20 degrees', crank, ['crank', 'crank_hinge', 20]],
    ['Roll the head 20 degrees', part('Rig', [joint('head_roll_left', 'a'), joint('head_roll_right', 'b')]), null],
    ['Twist the tray 20 degrees', part('Desk', [joint('tray_twist', 'tray', { type: 'slide' })]), null],
  ]) assert.deepEqual(turned(said, on), want, said);
  for (const label of ['Wrist angle', 'Wrist twist', 'Wrist twist angle']) {
    assert.equal(turned('Twist the wrist 45 degrees', part('Arm', wrist, { size: { label, value: 20, unit: 'deg', source: 'said' } })), null, label);
  }
  assert.equal(severalNamed('head', camera), null, '"the head is", not "the head are"');
});

test('turn, rotate, bend, tilt and swing move a hinge a bit, halfway or all the way without a number', () => {
  const joint = (id, group, min, max, now = 0, type = 'hinge') => ({ id, group, type, min, max, now });
  const part = (name, joints, params = {}) => ({ ...emptyPart(), name, params, features: ['base', ...joints.map((j) => j.group)].map((group) => ({ id: `${group}_body`, group })), joints });
  const arm = (elbow = 0, params = {}) => part('Robot arm', [joint('base_turn', 'turn', -90, 90), joint('elbow', 'fore', -60, 60, elbow), joint('wrist_tilt', 'hand', -70, 70), joint('wrist_twist', 'roll', -90, 90), joint('rail', 'tray', 0, 40, 0, 'slide')], params);
  const crank = (now = 0) => part('Winch', [joint('crank_hinge', 'crank', 0, 360, now)]);
  const lid = (now = 0) => part('Box', [joint('lid_hinge', 'lid', 0, 110, now)]);
  const turned = (said, on) => {
    const to = turnedPartly(plainWords(said), on);
    return to && [to.name, to.joints.map((j) => j.id).join(), ...to.places];
  };
  for (const [on, said, want] of [
    [arm(), 'Bend the elbow a bit.', ['elbow', 'elbow', 24]], [arm(24), 'Bend the elbow a bit more', ['elbow', 'elbow', 48]], [arm(48), 'Bend the elbow more', ['elbow', 'elbow', 60]],
    [arm(), 'Can you bend the elbow just a little, please?', ['elbow', 'elbow', 24]], [arm(), 'Bend the elbow halfway', ['elbow', 'elbow', 30]], [arm(), 'Bend the elbow all the way', ['elbow', 'elbow', 60]],
    [arm(), 'Turn the base a bit', ['base', 'base_turn', 36]], [arm(), 'Rotate the base all the way', ['base', 'base_turn', 90]], [arm(), 'Tilt the wrist tilt a bit', ['wrist tilt', 'wrist_tilt', 28]],
    [arm(), 'Turn the wrist a bit', ['wrist', 'wrist_twist', 36]], [arm(), 'Twist the wrist a bit', ['wrist', 'wrist_twist', 36]], [arm(), 'Tilt the wrist a bit', ['wrist', 'wrist_tilt', 28]],
    [crank(), 'Turn the crank a bit', ['crank', 'crank_hinge', 72]], [crank(72), 'Rotate the crank a little further', ['crank', 'crank_hinge', 144]], [crank(), 'Turn the crank halfway', ['crank', 'crank_hinge', 180]],
    [lid(), 'Tilt the lid a bit', ['lid', 'lid_hinge', 22]], [lid(22), 'Swing the lid a bit more', ['lid', 'lid_hinge', 44]], [lid(), 'Swing the lid half way', ['lid', 'lid_hinge', 55]], [lid(), 'Tilt the lid fully', ['lid', 'lid_hinge', 110]],
  ]) assert.deepEqual(turned(said, on), want, said);
  for (const [on, ...sentences] of [
    [arm(), 'Bend the elbow', 'Bend it a bit', 'Swing the wrist a bit', 'Tilt the rail a bit', 'Turn the shelf a bit', 'Turn the robot arm a bit', 'Turn the model a bit', 'Bend the elbow a bit and make it red', 'Bend the elbow a bit to the left', 'Bend the elbow back a bit'],
    [crank(), 'Turn the crank', 'Turn the crank all the way', 'Rotate the crank completely'],
    [lid(), 'Tilt the lid', 'Tilt the box a bit'],
  ]) for (const said of sentences) assert.equal(turned(said, on), null, said);
  const size = (label, unit) => arm(0, { bend: { label, value: 20, unit, source: 'said' } });
  for (const said of ['Bend the elbow a bit', 'Turn the elbow all the way']) assert.equal(turned(said, size('Elbow angle', 'deg')), null, `${said}, with a size of that name`);
  assert.deepEqual(turned('Bend the elbow a bit', size('Elbow', 'mm')), ['elbow', 'elbow', 24], 'a length is no angle');
});

test('"all the way to the left" ends on the side that "left 45 degrees" goes to, whichever way the axis points', () => {
  const joint = (id, group, more) => ({ id, group, type: 'hinge', axis: '+Z', at: [0, 0, 0], min: -120, max: 90, now: 0, ...more });
  const part = (name, joints, more) => ({ ...emptyPart(), name, features: ['foot', ...joints.map((j) => j.group)].map((group) => ({ id: `${group}_body`, group })), joints, ...more });
  const turned = (said, on) => turnedTo(plainWords(said), on);
  const parts = {
    base: (more) => part('Robot arm', [joint('base_turn', 'turn', more), joint('elbow', 'fore', { axis: '+Y', on: 'turn' })]),
    turntable: (more) => part('Display', [joint('table_hinge', 'turntable', more)]),
    head: (more) => part('Lamp', [joint('head_turn', 'neck', more), joint('head_tilt', 'head', { axis: '+X', on: 'neck' })]),
  };
  for (const [name, on] of Object.entries(parts)) {
    for (const axis of ['+Z', '-Z']) {
      for (const side of ['left', 'right']) {
        const by45 = turned(`turn the ${name} ${side} 45 degrees`, on({ axis })).places[0];
        const end = by45 < 0 ? -120 : 90;
        for (const said of [
          `Turn the ${name} all the way to the ${side}.`, `rotate the ${name} all the way ${side}`, `turn the ${name} ${side} all the way`, `Can you turn the ${name} fully to the ${side}, please?`,
          `turn the ${name} to the ${side} as far as it goes`, `turn the ${name} as far as it will go to the ${side}`, `spin the ${name} as far ${side} as it can go`, `turn the ${name} as far to the ${side} as possible`,
        ]) {
          for (const now of [0, 30, end]) {
            const to = turned(said, on({ axis, now }));
            assert.deepEqual(to?.places, [end], `${said}, about ${axis} from ${now}`);
            assert.equal(stoppedShort(to, to.places, on({ axis, now }), 'mm'), ' That is as far as it goes.');
          }
        }
      }
    }
  }
  const said = 'turn the base all the way to the left';
  assert.equal(turned(said, parts.base({ axis: '+X' })), null, 'left says nothing');
  assert.equal(turned(said, parts.base({ min: 0, max: 360 })), null, 'it has no end');
  assert.equal(turned(said, parts.turntable()), null, 'no such piece');
  for (const words of ['turn it all the way to the left', 'turn the base 45 degrees all the way to the left', 'turn the base all the way to the left and make it red', 'turn the base all the way to the left side']) assert.equal(turned(words, parts.base()), null, words);
  const wheels = part('Cart', [joint('a', 'wheel_left'), joint('b', 'wheel_2')]);
  assert.equal(turned('turn the wheel all the way left', wheels), null, 'the piece or the way');
  const doors = part('Cabinet', [joint('l', 'left_door'), joint('r', 'right_door')], { ties: [{ id: 'tie', joints: ['l', 'r'], ratio: -1 }] });
  assert.deepEqual(turned('turn the left door and the right door all the way to the left', doors).joints.map((j) => j.id), ['l'], 'the tie moves the other');
  assert.deepEqual(turnedPartly('bend the elbow as far as it goes', parts.base()).places, [90]);
});

// A part of blocks, each with its box as it stands with all joints at 0, and what turnedUpOrDown() makes of a sentence on it.
function upDown(pieces, now = {}, more = {}) {
  const joints = Object.entries(pieces).map(([group, { box: _, ...joint }]) => ({ id: `${group}_hinge`, group, type: 'hinge', at: [0, 0, 0], min: -90, max: 90, now: now[group] ?? 0, ...joint }));
  const part = { ...emptyPart(), name: 'Robot', features: Object.keys(pieces).map((group) => ({ id: `${group}_body`, group })), joints, ...more };
  const groups = Object.entries(pieces).map(([name, { box }]) => ({ name, box }));
  const [rest, stand] = [() => 0, (j) => j.now].map((at) => Object.fromEntries(joints.map((j) => [j.id, at(j)])));
  const boxOf = (names, values = stand) => boxAfter(groups, jointsOf(part), rest, values, names);
  const middle = (group, values) => { const [a, b] = boxOf([group], values); return (a[2] + b[2]) / 2; };
  return (said) => {
    const to = turnedUpOrDown(plainWords(said), part, boxOf);
    if (!to) return null;
    const after = { ...stand, ...Object.fromEntries(to.joints.map((j, i) => [j.id, to.places[i]])) };
    return { places: to.places, up: to.joints.map((j) => Math.sign(+(middle(j.group, after) - middle(j.group)).toFixed(6))) };
  };
}

test('raise, lift, up, lower and down turn a hinge the way that its piece goes up or down, whatever its axis', () => {
  const out = [[0, -5, -5], [40, 5, 5]]; // along +X from the hinge
  const side = [[-5, 0, -5], [5, 40, 5]]; // along +Y
  const cases = [
    ['+Y', upDown({ elbow: { axis: '+Y', box: out } }), -20], ['-Y', upDown({ elbow: { axis: '-Y', box: out } }), 20], ['+X', upDown({ elbow: { axis: '+X', box: side } }), 20],
    ['+Y, on the other side', upDown({ elbow: { axis: '+Y', box: [[-40, -5, -5], [0, 5, 5]] } }), 20],
    ['slanted', upDown({ elbow: { axis: [1, 1, 0], box: out } }), -20],
    ['+X on a base turned by 90', upDown({ base: { axis: '+Z', max: 180, box: out }, elbow: { axis: '+X', on: 'base', box: side } }, { base: 90 }), 20],
    ['+Y on a base turned by 180', upDown({ base: { axis: '+Z', max: 180, box: out }, elbow: { axis: '+Y', on: 'base', box: out } }, { base: 180 }), -20],
    ['+Y on a piece turned upside down', upDown({ base: { axis: '+X', max: 180, box: side }, elbow: { axis: '+Y', on: 'base', box: out } }, { base: 180 }), 20],
  ];
  for (const [axis, turned, up] of cases) {
    for (const said of ['Raise the elbow 20 degrees.', 'Can you lift the elbow by twenty degrees, please?', 'Lift up the elbow 20°', 'Raise the elbow up about 20 degrees', 'Bend the elbow up 20 degrees', 'Move the elbow 20 degrees up']) assert.deepEqual(turned(said), { places: [up], up: [1] }, `${said} ${axis}`);
    for (const said of ['Lower the elbow 20 degrees', 'Lower the elbow down by 20 degrees', 'Tilt the elbow down 20 degrees', 'Tilt the elbow 20 degrees down']) assert.deepEqual(turned(said), { places: [-up], up: [-1] }, `${said} ${axis}`);
  }
  const arm = (now, more) => upDown({ elbow: { axis: '-Y', min: -30, max: 60, box: out } }, { elbow: now }, more);
  assert.deepEqual(arm(10)('raise the elbow 20 degrees').places, [30], 'from where it stands');
  assert.deepEqual(arm(10)('raise the elbow 80 degrees').places, [60], 'held at its end');
  assert.deepEqual(arm(-30)('lower the elbow 20 degrees').places, [-30], 'at its end already');
  const both = upDown({ elbow: { axis: '+Y', box: out }, wrist: { axis: '-Y', box: out } });
  assert.deepEqual(both('raise the elbow and the wrist 20 degrees').places, [-20, 20], 'each its own way');
  const size = (label) => arm(0, { params: { bend: { label, value: 20, unit: 'deg', source: 'said' } } });
  assert.equal(size('Elbow angle')('raise the elbow 20 degrees'), null, 'may be about the size');
  assert.ok(size('Wrist angle')('raise the elbow 20 degrees'));
});

test('"raise the shoulder all the way" goes to the end that is up, and "all the way down" to the other', () => {
  const out = [[0, -5, -5], [40, 5, 5]];
  for (const [axis, up, down] of [['+Y', -60, 80], ['-Y', 80, -60]]) {
    for (const now of [0, 20, up, down]) {
      const turned = upDown({ shoulder: { axis, min: -60, max: 80, box: out } }, { shoulder: now });
      for (const said of ['Raise the shoulder all the way.', 'lift the shoulder all the way up', 'tilt the shoulder up as far as it goes', 'bend the shoulder as far up as it goes']) assert.deepEqual(turned(said)?.places, [up], `${said} about ${axis} from ${now}`);
      for (const said of ['Lower the shoulder all the way', 'tilt the shoulder all the way down', 'lower the shoulder as far as it will go']) assert.deepEqual(turned(said)?.places, [down], `${said} about ${axis} from ${now}`);
    }
  }
  const lid = (now) => upDown({ lid: { axis: '-Y', min: 0, max: 110, box: out } }, { lid: now });
  assert.deepEqual(lid(0)('tilt the lid all the way up').places, [110]);
  assert.equal(lid(110)('tilt the lid all the way down'), null, 'over the top, where the other end is lower');
  assert.equal(upDown({ wheel: { axis: '+Y', min: 0, max: 360, box: out } })('raise the wheel all the way'), null, 'it has no end');
  assert.equal(upDown({ table: { axis: '+Z', box: out } })('raise the table all the way'), null, 'it goes sideways');

  const part = (min) => ({ ...emptyPart(), name: 'Box', features: [{ id: 'cover', group: 'lid' }], joints: [{ id: 'lid_hinge', group: 'lid', min, max: 90, now: 0 }] });
  for (const [said, opens] of [['raise the lid all the way', 'open the lid all the way'], ['lower the lid as far as it goes', 'close the lid all the way']]) {
    assert.equal(asOpenOrClose(said, part(0)), opens, 'a lid has a closed end');
    assert.equal(asOpenOrClose(said, part(-45)), said, 'a joint that goes both ways has none');
  }
  assert.equal(asOpenOrClose('raise the lid halfway', part(-45)), 'open the lid halfway');
});

test('"raise the upper arm" lifts it whichever way its axis points, also with a motor and screws behind the hinge', () => {
  const block = (at, depth, w, h) => ({ type: 'extrude', group: 'upper_arm', at, depth, shape: { kind: 'rect', w, h } });
  const features = [
    { id: 'beam', ...block([60, 0, 45], 10, 140, 20) }, { id: 'motor', ...block([-25, 0, 35], 30, 30, 30) },
    { id: 'screws', type: 'cylinder', group: 'upper_arm', d: 4, h: 3, at: [[-35, -10, 65], [-35, 10, 65], [-15, -10, 65], [-15, 10, 65]] },
  ];
  const plain = [[-10, -10, 45], [130, 10, 55]];
  const loaded = [[-40, -15, 35], [130, 15, 68]];
  for (const [axis, up] of [['+Y', -20], ['-Y', 20]]) {
    for (const [box, steps] of [[plain, features.slice(0, 1)], [loaded, features]]) {
      const turned = upDown({ upper_arm: { axis, at: [0, 0, 50], min: -170, max: 170, box } }, {}, { features: steps });
      for (const said of ['Raise the upper arm 20 degrees', 'lift the upper arm by 20 degrees']) assert.deepEqual(turned(said), { places: [up], up: [1] }, `${said} about ${axis}`);
      assert.deepEqual(turned('Lower the upper arm 20 degrees'), { places: [-up], up: [-1] }, `about ${axis}`);
      const part = { ...emptyPart(), features: steps, joints: [{ id: 'shoulder', group: 'upper_arm', type: 'hinge', axis, at: [0, 0, 50], min: -170, max: 170, now: 0 }] };
      const words = plainWords('Raise the upper arm 20 degrees');
      assert.equal(turnedTo(words, part), null, 'the box tells which way, not the steps');
      assert.equal(asOpenOrClose(words, part), words);
    }
  }
});

test('raise and lower are left to Claude when the piece goes sideways or over the top, or the words are not clear', () => {
  const out = [[0, -5, -5], [40, 5, 5]];
  const up = [[-5, -5, 0], [5, 5, 40]];
  const turned = upDown({ table: { axis: '+Z', box: out }, wheel: { axis: '+Y', box: [[-20, -5, -20], [21, 5, 20]] }, post: { axis: '+Y', box: up }, arm: { axis: '-Y', min: 0, max: 170, box: out }, tray: { type: 'slide', axis: '+Z', box: out } }, { arm: 60 });
  for (const said of [
    'Raise the table 20 degrees', 'Raise the wheel 20 degrees', 'Lower the post 20 degrees', 'Raise the arm 80 degrees', 'Raise the tray 20 degrees', 'Raise the robot 20 degrees', 'Raise the shelf 20 degrees',
    'Raise the arm 2 mm', 'Raise the arm 20', 'Raise the arm', 'Raise the arm to 20 degrees', 'Raise the arm -20 degrees', 'Raise the arm by minus 20 degrees', 'Raise it 20 degrees', 'Raise the arm 20 degrees and make it red', 'Lower the arm up 20 degrees', 'Bend the arm 20 degrees',
  ]) assert.equal(turned(said), null, said);
  assert.ok(turned('Raise the arm 20 degrees'));

  // The upper arm stands upright, and the forearm on it tells which way is up.
  const shoulder = upDown({ shoulder: { axis: '+Y', box: up }, elbow: { axis: '+Y', on: 'shoulder', at: [0, 0, 40], box: [[0, -5, 35], [60, 5, 45]] } });
  assert.deepEqual(shoulder('Raise the shoulder 20 degrees').places, [-20]);
  assert.deepEqual(shoulder('Lower the shoulder 20 degrees').places, [20]);
});

test('a joint called after the piece it stands on and a movement is meant by the name of that piece, only to move it', () => {
  const joint = (id, group, more) => ({ id, group, type: 'hinge', axis: '+Z', at: [0, 0, 0], min: 0, max: 180, now: 0, ...more });
  const arm = (...joints) => ({ ...emptyPart(), name: 'Arm', features: ['base', ...joints.map((j) => j.group)].map((group) => ({ id: `${group}_body`, group, type: 'cylinder', d: 5, h: 5 })), joints });
  const p = arm(joint('base_turn', 'turn'), joint('wrist_tilt', 'hand'), joint('wrist_twist', 'gripper'), joint('rail_slide', 'carriage', { type: 'slide' }), joint('elbow_cover', 'cap'));
  const turned = (said, part = p) => {
    const to = turnedTo(plainWords(said), part);
    return to && [to.name, to.joints.map((j) => j.id).join(), ...to.places];
  };
  const asked = (said, part = p) => {
    const found = howFarAsked(plainWords(said), part);
    return found && howFarSaid(found, part, 'mm');
  };
  assert.deepEqual(turned('Turn the base 90 degrees'), ['base', 'base_turn', 90]);
  assert.deepEqual(turned('Rotate the base to 45 degrees'), ['base', 'base_turn', 45]);
  assert.deepEqual(turned('Turn the wrist tilt 30 degrees'), ['wrist tilt', 'wrist_tilt', 30]);
  assert.equal(asked('How far does the base turn?'), 'The base turns to 180 degrees. It is at 0 now.');
  assert.equal(asked('how far does the rail slide'), 'The rail slides out to 180 mm. It is at 0 mm now.');
  assert.equal(severalNamed('base', p), null, '"the base is", not "the base are"');
  for (const said of ['Swing the wrist 90 degrees', 'Turn the rail 90 degrees', 'Turn the elbow 90 degrees', 'Turn the bas 90 degrees']) assert.equal(turned(said), null, said);
  for (const said of ['how far does the wrist turn', 'how far does the elbow turn']) assert.equal(asked(said), null, said);

  for (const word of ['rotation', 'swivel', 'spin', 'pan', 'tilt', 'twist', 'bend', 'hinge', 'pivot']) assert.deepEqual(turned('turn the lamp foot 90 degrees', arm(joint(`lamp_foot_${word}`, 'head'))), ['lamp foot', `lamp_foot_${word}`, 90], word);
  assert.equal(turned('turn the arm 90 degrees', arm(joint('arm_turn', 'top'))), null, 'the whole part');
  assert.deepEqual(turned('turn the base 90 degrees', arm(joint('base_turn', 'turn'), joint('foot', 'base'))), ['base', 'foot', 90], 'a joint that moves the base itself goes first');

  assert.deepEqual(jointsNamed('base', p), []);
  assert.deepEqual(stepsNamed('base', p).map((f) => f.id), ['base_body']);
  assert.deepEqual(removalNamed(['base'], p).steps, ['base_body']);
});

test('the verb chooses between the joints that a name fits', () => {
  const part = (name, ...joints) => ({ ...emptyPart(), name, features: ['base', ...joints.map(([, group]) => group)].map((group) => ({ id: `${group}_body`, group })), joints: joints.map(([id, group]) => ({ id, group, type: 'hinge', min: -90, max: 90, now: 0 })) });
  const turned = (said, on) => {
    const to = turnedTo(plainWords(said), on);
    return to && Object.fromEntries(to.joints.map((j, i) => [j.id, to.places[i]]));
  };
  const arm = part('Robot arm', ['base_turn', 'turn'], ['elbow', 'fore'], ['wrist_tilt', 'wrist'], ['wrist_twist', 'roll']);
  const lamp = part('Lamp', ['head_tilt', 'head'], ['head_turn', 'neck']);
  const mount = part('Mount', ['pan', 'camera_yoke'], ['tilt', 'camera_plate']);
  const plane = part('Plane', ['nose_pitch', 'nose'], ['nose_roll', 'ring']);
  const tied = (on, ...joints) => ({ ...on, ties: [{ id: 'tie', joints, ratio: -1 }] });
  const shoulder = part('Shoulder arm', ['shoulder_joint', 'shoulder'], ['shoulder_twist', 'shoulder']);
  const cabinet = part('Cabinet', ['left_door_hinge', 'left_door'], ['right_door_hinge', 'right_door']);
  for (const [on, said, want] of [
    [arm, 'Rotate the wrist 90 degrees', { wrist_twist: 90 }], [arm, 'Twist the wrist 45 degrees', { wrist_twist: 45 }], [arm, 'Roll the wrist back 90 degrees', { wrist_twist: -90 }],
    [arm, 'Tilt the wrist 30 degrees', { wrist_tilt: 30 }], [arm, 'Bend the wrist to 30 degrees', { wrist_tilt: 30 }], [arm, 'Rotate the wrist tilt 30 degrees', { wrist_tilt: 30 }],
    [arm, 'Rotate the wrist and the elbow 20 degrees', { wrist_twist: 20, elbow: 20 }], [arm, 'Twist the base 20 degrees', { base_turn: 20 }], [arm, 'Turn the elbow 20 degrees', { elbow: 20 }],
    [lamp, 'Turn the head 30 degrees', { head_turn: 30 }], [lamp, 'Spin the head 30 degrees', { head_turn: 30 }], [lamp, 'Tilt the head 30 degrees', { head_tilt: 30 }],
    [mount, 'Rotate the camera 30 degrees', { pan: 30 }], [mount, 'Tilt the camera 30 degrees', { tilt: 30 }],
    [plane, 'Roll the nose 30 degrees', { nose_roll: 30 }], [plane, 'Tilt the nose 30 degrees', { nose_pitch: 30 }], [plane, 'Pitch the nose 30 degrees', { nose_pitch: 30 }],
    [cabinet, 'Turn the doors 30 degrees', { left_door_hinge: 30, right_door_hinge: 30 }],
    [shoulder, 'Twist the shoulder 30 degrees', { shoulder_twist: 30 }], [shoulder, 'Turn the shoulder 30 degrees', null], [shoulder, 'Turn the shoulder joint 30 degrees', { shoulder_joint: 30 }],
    [cabinet, 'Turn the left and right doors 30 degrees', { left_door_hinge: 30, right_door_hinge: 30 }], [cabinet, 'Swing the left and right doors 30 degrees', { left_door_hinge: 30, right_door_hinge: 30 }],
    [cabinet, 'Turn the left door and the right door 30 degrees', { left_door_hinge: 30, right_door_hinge: 30 }],
    [tied(cabinet, 'left_door_hinge', 'right_door_hinge'), 'Turn the left door and the right door 30 degrees', { left_door_hinge: 30 }],
    [tied(cabinet, 'left_door_hinge', 'right_door_hinge'), 'Turn the left and right doors 30 degrees', { left_door_hinge: 30 }],
    [tied(arm, 'elbow', 'wrist_tilt'), 'Bend the elbow and the wrist 20 degrees', { elbow: 20 }], [tied(arm, 'elbow', 'wrist_tilt'), 'Rotate the elbow and the wrist 20 degrees', { elbow: 20, wrist_twist: 20 }],
    [arm, 'Move the wrist 30 degrees', null], [arm, 'Set the wrist to 30 degrees', null], [arm, 'Swing the wrist and the elbow 20 degrees', null],
    [mount, 'Swing the camera 30 degrees', null], [cabinet, 'Turn the door 30 degrees', null], [arm, 'Twist the robot arm 30 degrees', null],
  ]) assert.deepEqual(turned(said, on), want, `${on.name}: ${said}`);
});

test('a piece on a hinge turns to an angle below 0, or takes one away, with the sign spoken or written', () => {
  const turned = (said, min, max, now) => {
    const joint = { id: 'shoulder_hinge', group: 'shoulder', min, max, now };
    return turnedTo(plainWords(said), { ...emptyPart(), name: 'Arm', features: [{ id: 'shoulder_body', group: 'shoulder' }], joints: [joint] })?.places[0];
  };
  for (const angle of ['minus 30 degrees', 'negative 30 degrees', 'minus thirty degrees', '-30 degrees', '- 30 degrees', '−30 degrees', '–30 degrees', '-30°']) {
    for (const [said, from0, from20] of [
      [`Turn the shoulder to ${angle}.`, -30, -30], [`Rotate the shoulder back to ${angle}`, -30, -30],
      [`Turn the shoulder ${angle}`, -30, -10], [`Spin the shoulder by ${angle}, please`, -30, -10],
    ]) {
      assert.equal(turned(said, -45, 60, 0), from0, said);
      assert.equal(turned(said, -45, 60, 20), from20, `${said}, from 20`);
      assert.equal(turned(said, 0, 110, 0), 0, `${said}, on a joint that cannot go below 0`);
    }
  }
  assert.equal(turned('Turn the shoulder to -22.5 degrees', -45, 60, 0), -22.5);
  assert.equal(turned('Turn the shoulder to minus 80 degrees', -45, 60, 0), -45);
  assert.equal(turned('Turn the shoulder -80 degrees', -45, 60, 20), -45);
});

test('a sentence about how far a piece can go gives its joint and the new open end', () => {
  const joint = (group, more) => ({ id: `${group}_joint`, group, type: 'hinge', min: 0, max: 100, now: 0, ...more });
  const part = (...joints) => ({ ...emptyPart(), name: 'Case', features: joints.map(({ group }) => ({ id: `${group}_body`, group })), joints });
  const p = part(joint('top_lid'), joint('drawer', { type: 'slide' }), joint('left_door'), joint('right_door'), joint('flap', { min: 10 }), joint('wheel', { min: -90 }));
  const limited = (said, on = p) => {
    const to = limitSaid(plainWords(said), on);
    return to && [to.joint.group, to.at];
  };
  const cases = {
    'The lid only opens 90 degrees.': ['top_lid', 90], 'the lid opens only 90 degrees': ['top_lid', 90], 'The lid can only open ninety degrees': ['top_lid', 90], 'the lid should only open to 90°': ['top_lid', 90],
    'the lid opens to 120 degrees at most': ['top_lid', 120], 'the lid opens 120 degrees max': ['top_lid', 120], 'the lid should open up to 120 degrees': ['top_lid', 120], 'the lid opens no further than 80 degrees': ['top_lid', 80],
    "the lid can't open more than 80 degrees": ['top_lid', 80], 'the lid opens to 120 degrees': ['top_lid', 120], 'the lid opens 90 degrees': ['top_lid', 90],
    'Limit the lid to 90 degrees': ['top_lid', 90], 'can you limit the top lid to 90 degrees please': ['top_lid', 90],
    'the drawer slides out 60 mm at most': ['drawer', 60], 'the drawer only slides out 6 cm': ['drawer', 60], 'the drawer slides out 60 mm': ['drawer', 60], 'the drawer only comes out 2 inches': ['drawer', 50.8],
    'the left door only opens 80 degrees': ['left_door', 80], 'the flap opens to 80 degrees at most': ['flap', 80],
    'the lid only opens about 90 degrees': ['top_lid', 90], 'the lid opens to like 90 degrees at most': ['top_lid', 90], 'the lid only opens, like, 90 degrees': ['top_lid', 90], 'the lid can only open to around 90 degrees': ['top_lid', 90],
    "the lid can't open more than roughly 80 degrees": ['top_lid', 80], 'limit the lid to about 90 degrees': ['top_lid', 90], 'the drawer only slides out about 60 mm': ['drawer', 60], 'the drawer slides out roughly 6 cm at most': ['drawer', 60],
    'the lid only opens to 90': ['top_lid', 90], 'the lid only opens to about ninety': ['top_lid', 90], 'the lid opens to 120 at most': ['top_lid', 120], "the lid can't open further than 80": ['top_lid', 80], 'the flap opens to 80 at most': ['flap', 80],
  };
  for (const [said, want] of Object.entries(cases)) assert.deepEqual(limited(said), want, said);
  for (const said of [
    'Open the lid to 45 degrees', 'the lid should open to 45 degrees', 'the lid is open 90 degrees', 'the lid opens 90', 'the lid opens 90 mm', 'the drawer slides out 60 degrees', 'limit the drawer to 60 mm', 'the drawer slides in 60 mm',
    'the doors only open 90 degrees', 'the door only opens 90 degrees', 'the window only opens 90 degrees', 'the lid only opens 0 degrees', 'the flap only opens 80 degrees', 'the flap opens to 5 degrees at most', 'the wheel turns 45 degrees',
    'does the lid only open 90 degrees', 'the lid only opens 90 degrees when it is empty', 'the lid only opens', 'the lid is 60 mm at most',
    'the drawer only slides out 60', 'the drawer slides out about 60 at most', 'the lid only opens about 90 mm', 'the lid opens about 90', 'limit the lid to 90', 'open the lid to about 45 degrees', 'open the lid to 45', 'does the lid only open to 90',
    'the lid only opens half', 'the lid only opens a quarter', 'the lid only opens 1 1/2', 'the lid only opens to 900', 'the lid only opens to 80 or 90', 'the flap only opens 80',
  ]) assert.equal(limited(said), null, said);

  const small = part(joint('lid', { max: 110 }), joint('drawer', { type: 'slide', max: 60 }), joint('left_door'), joint('right_door'), joint('flap', { min: 10 }), joint('wheel', { min: -90 }));
  const further = {
    'The lid should be able to open to 180 degrees.': ['lid', 180], 'the lid can open to 180 degrees': ['lid', 180], 'let the lid open to 180 degrees': ['lid', 180], 'Make the lid open to 180 degrees, please': ['lid', 180],
    'the lid should open to 180 degrees': ['lid', 180], 'the lid should open 180 degrees': ['lid', 180], 'the lid needs to open to 180°': ['lid', 180], 'the lid should open all the way to 180 degrees': ['lid', 180],
    'the lid opens all the way to 180 degrees': ['lid', 180], 'let the lid open all the way to 180 degrees': ['lid', 180], 'make the lid able to open to 180 degrees': ['lid', 180],
    'let the drawer slide out 80 mm': ['drawer', 80], 'make the drawer slide out to 8 cm': ['drawer', 80], 'the drawer should come out 80 mm': ['drawer', 80], 'let the left door open to 120 degrees': ['left_door', 120], 'let the flap open to 120 degrees': ['flap', 120], 'let the lid open to about 180 degrees': ['lid', 180],
    'the lid should be able to open to 90 degrees': ['lid', 90], 'the lid should open all the way to 90 degrees': ['lid', 90],
  };
  for (const [said, want] of Object.entries(further)) assert.deepEqual(limited(said, small), want, said);
  for (const said of [
    'the lid should open to 45 degrees', 'the lid should open to 110 degrees', 'let the lid open to 45 degrees', 'make the lid open to 45 degrees', 'let the drawer slide out 40 mm', 'the lid should open to about 45 degrees',
    'the lid should be able to open to 180 mm', 'let the lid open 180 mm', 'let the drawer slide out 80 degrees', 'the lid should open to 180', 'the lid should be open to 180 degrees', 'the lid is open 180 degrees', 'open the lid to 180 degrees',
    'let the door open to 180 degrees', 'let the doors open to 180 degrees', 'let the window open to 180 degrees', 'let the flap open 120 degrees', 'let the wheel turn to 180 degrees', 'make the lid 180 mm', 'let the lid open to 180 degrees when it is empty',
  ]) assert.equal(limited(said, small), null, said);
  assert.deepEqual(limited('the case opens to 90 degrees at most', part(joint('lid'))), ['lid', 90], 'the whole part, when one piece opens it');
});

test('a limit on a joint that goes both ways sets both ends, and never gives more room', () => {
  const armWith = (min, max, more) => ({ ...emptyPart(), name: 'Arm', features: [{ id: 'elbow_body', group: 'elbow' }], joints: [{ id: 'elbow_joint', group: 'elbow', type: 'hinge', min, max, now: 0, ...more }] });
  const ends = (said, ...way) => {
    const to = limitSaid(plainWords(said), armWith(...way));
    return to && [to.from, to.at];
  };
  for (const said of [
    'The elbow only bends 45 degrees.', 'limit the elbow to 45 degrees', 'the elbow bends 45 degrees at most', 'the elbow should bend no more than 45 degrees', "the elbow can't bend more than 45 degrees",
    'the elbow can only tilt 45 degrees', 'the elbow twists only 45 degrees', 'the elbow swivels 45 degrees max', 'the elbow only turns to 45', 'the elbow bends 45 degrees and no more',
  ]) {
    assert.deepEqual(ends(said, -60, 60), [-45, 45], said);
    assert.deepEqual(ends(said, -30, 60), [-30, 45], said);
    assert.deepEqual(ends(said, -60, 30), [-45, 30], said);
    assert.deepEqual(ends(said, -30, 20), [-30, 20], said);
    assert.deepEqual(ends(said, 0, 120), [undefined, 45], said);
    assert.equal(ends(said, -60, 0), null, said);
  }
  for (const said of [
    'the elbow should bend 120 degrees', 'the elbow bends 45 degrees', 'the elbow bends up to 45 degrees', 'the elbow should be able to bend to 120 degrees', 'let the elbow bend 120 degrees', 'the elbow should bend all the way to 120 degrees',
    'the elbow only bends 0 degrees', 'the elbow only bends minus 45 degrees', 'the elbow only bends 45 mm', 'the elbow only bends 45 degrees to the left',
  ]) assert.equal(ends(said, -60, 60), null, said);
  assert.deepEqual(ends('the elbow only slides 40 mm', -60, 60, { type: 'slide' }), [-40, 40]);
  assert.equal(ends('the elbow only slides out 40 mm', -60, 60, { type: 'slide' }), null, 'out is only one of its ways');

  assert.deepEqual(ends('the elbow should bend 120 degrees', 0, 90), [undefined, 120]);
  const twisted = { ...armWith(0, 20), params: { twist: { label: 'Elbow twist', value: 30, unit: 'deg', source: 'said' } } };
  assert.equal(limitSaid('the elbow should twist 45 degrees', twisted), null, 'that is its size');
});

test('a sentence that says where a piece must stop, or what it must not go past, limits its joint', () => {
  const joint = (group, more) => ({ id: `${group}_joint`, group, type: 'hinge', min: 0, max: 120, now: 0, ...more });
  const joints = [joint('lid'), joint('drawer', { type: 'slide', max: 100 }), joint('elbow', { min: -60, max: 60 }), joint('carriage', { type: 'slide', min: -50, max: 50 }), joint('left_door'), joint('right_door'), joint('hatch', { min: -90, max: 0 })];
  const p = { ...emptyPart(), name: 'Robot', features: [{ id: 'base' }, ...joints.map(({ group }) => ({ id: `${group}_body`, group }))], joints };
  const ends = (said) => {
    const to = limitSaid(plainWords(said), p);
    return to && [to.joint.group, to.from, to.at];
  };
  const ways = (name, size) => [
    ...['go past', 'open past', 'bend beyond', 'turn further than', 'move farther than', 'go more than'].flatMap((goes) => [`Don't let the ${name} ${goes} ${size}.`, `do not let the ${name} ${goes} about ${size}`, `the ${name} can’t ${goes} ${size}`]),
    `the ${name} shouldn't go past ${size}`, `the ${name} must not go beyond ${size}`, `the ${name} cannot go past ${size}`, `never let the ${name} go past ${size}`,
    `the ${name} should stop at ${size}`, `the ${name} must stop at ${size}`, `Stop the ${name} at ${size}, please`,
  ];
  for (const [name, size, want] of [
    ['elbow', '45 degrees', [-45, 45]], ['elbow', '45', [-45, 45]], ['elbow', '80 degrees', [-60, 60]],
    ['lid', '90 degrees', [undefined, 90]], ['lid', 'ninety', [undefined, 90]],
    ['drawer', '60 mm', [undefined, 60]], ['drawer', '6 cm', [undefined, 60]], ['carriage', '40 mm', [-40, 40]],
  ]) for (const said of ways(name, size)) assert.deepEqual(ends(said), [name, ...want], said);
  for (const [name, size] of [
    ['elbow', '45 mm'], ['elbow', '0 degrees'], ['elbow', 'minus 45 degrees'], ['elbow', '-45 degrees'], ['lid', '0 degrees'], ['drawer', '60'], ['drawer', '60 degrees'],
    ['door', '90 degrees'], ['doors', '90 degrees'], ['window', '90 degrees'], ['hatch', '45 degrees'], ['lid', '90 degrees when it is empty'],
  ]) for (const said of ways(name, size)) assert.equal(ends(said), null, said);
  for (const said of [
    "don't let the carriage slide out past 40 mm", 'let the elbow go past 45 degrees', 'the elbow should go past 45 degrees', 'the elbow goes past 45 degrees', 'the elbow should not stop at 45 degrees', "don't stop the elbow at 45 degrees",
    'the elbow can stop at 45 degrees', 'does the elbow stop at 45 degrees', 'stop the elbow', "don't let the elbow go past the shoulder",
  ]) assert.equal(ends(said), null, said);
});

test('a sentence that asks for a full turn gives a hinge the ends for it', () => {
  const on = (min, max, more, ties) => ({ ...emptyPart(), name: 'Robot', features: [{ id: 'base' }, { id: 'turret_body', group: 'turret' }, { id: 'gear_body', group: 'gear' }],
    joints: [{ id: 'base_turn', group: 'turret', axis: '+Z', at: [0, 0, 0], min, max, now: 0, ...more }, { id: 'gear_joint', group: 'gear', axis: '+Z', at: [50, 0, 0], min: -90, max: 90, now: 0 }], ties });
  const ends = (said, part) => {
    const to = limitSaid(plainWords(said), part);
    return to && [to.joint.id, to.from, to.at];
  };
  const tied = [{ id: 'mesh', type: 'gear', joints: ['gear_joint', 'base_turn'], ratio: -1 }];
  for (const said of [
    'Let the base turn 360 degrees.', 'let the base rotate 360°', 'let the base turn three hundred sixty degrees', 'the base should swivel a full 360 degrees', 'the base should turn all the way round', 'Let the base turn all the way around, please',
    'the base should be able to turn a full circle', 'the base needs to rotate one full turn', 'the base should be able to spin freely', 'make the base able to swivel all the way round',
  ]) {
    assert.deepEqual(ends(said, on(-90, 90)), ['base_turn', -180, 180], said);
    assert.deepEqual(ends(said, on(0, 110)), ['base_turn', 0, 360], said);
    assert.deepEqual(ends(said, on(-360, 360)), ['base_turn', -360, 360], `${said}: it keeps its room`);
    assert.deepEqual(ends(said, on(0, 1080, { rise: 2 })), ['base_turn', 0, 1080], `${said}: a screw keeps its turns`);
    assert.equal(ends(said, on(0, 110, { type: 'slide' })), null, said);
    for (const max of [90, 110]) assert.equal(ends(said, on(max === 90 ? -90 : 0, max, {}, tied)), null, said);
    assert.equal(ends(said.replace('base', 'window'), on(-90, 90)), null, said);
  }
  for (const said of [
    'turn the base 360 degrees', 'turn the base all the way round', 'spin the base freely', 'the base turns all the way round', 'can the base turn all the way round', 'the base should not turn all the way round', "the base shouldn't spin freely",
    'let the base turn 360 mm', 'let the base turn 270 degrees', 'let the base turn all the way round when it is empty', 'let the base and the gear turn all the way round',
  ]) assert.equal(ends(said, on(-90, 90)), null, said);
});

test('a sentence about how much further a piece can go counts from its present end', () => {
  const joint = (id, group, more) => ({ id, group, type: 'hinge', axis: '+Z', at: [0, 0, 0], min: 0, max: 100, now: 0, ...more });
  const joints = [joint('gripper', 'jaw', { max: 35 }), joint('lid_joint', 'lid', { now: 40 }), joint('drawer_joint', 'drawer', { type: 'slide', max: 60 }), joint('flap_joint', 'flap', { min: 10 }), joint('hatch_joint', 'hatch', { min: -90, max: 0 }),
    joint('left_joint', 'left_door'), joint('right_joint', 'right_door'), joint('gear_joint', 'gear'), joint('elbow_joint', 'elbow', { min: -45, max: 60 }), joint('carriage_slide', 'carriage', { type: 'slide', min: -50, max: 50 }),
    joint('wrist_tilt', 'wrist', { min: -70, max: 70 }), joint('wrist_twist', 'hand', { min: -90, max: 90 })];
  const p = { ...emptyPart(), name: 'Robot', features: [{ id: 'base' }, ...joints.map(({ group }) => ({ id: `${group}_body`, group }))], joints, ties: [{ id: 'mesh', type: 'gear', joints: ['lid_joint', 'gear_joint'], ratio: 1 }] };
  const ends = (said, on = p) => {
    const to = limitSaid(plainWords(said), on);
    return to && [to.joint.id, to.from, to.at];
  };
  for (const [said, want] of Object.entries({
    'Let the gripper open 10 degrees further.': ['gripper', undefined, 45], 'let the gripper open about ten degrees wider': ['gripper', undefined, 45], 'the gripper should open 10° less': ['gripper', undefined, 25],
    'let the lid open 20 degrees further': ['lid_joint', undefined, 120], 'the lid should open 20 degrees more': ['lid_joint', undefined, 120], 'the lid should open 20 degrees less far': ['lid_joint', undefined, 80],
    'the lid should be able to open 20 degrees further': ['lid_joint', undefined, 120], 'the lid needs to swing open by 20 degrees more': ['lid_joint', undefined, 120],
    'let the drawer slide out 10 mm more': ['drawer_joint', undefined, 70], 'the drawer should slide out 1 cm less far': ['drawer_joint', undefined, 50], 'let the drawer come out 1 inch further': ['drawer_joint', undefined, 85.4],
    'let the flap open 20 degrees further': ['flap_joint', undefined, 120], 'let the left door open 20 degrees further': ['left_joint', undefined, 120],
    'let the elbow bend 20 degrees further each way': ['elbow_joint', -65, 80], 'the elbow should turn 20 degrees less far both ways': ['elbow_joint', -25, 40], 'let the carriage go 10 mm further in both directions': ['carriage_slide', -60, 60],
    'let the wrist tilt 10 degrees further each way': ['wrist_tilt', -80, 80], 'let the wrist twist 10 degrees further each way': ['wrist_twist', -100, 100],
  })) assert.deepEqual(ends(said), want, said);
  for (const said of [
    'open the lid 20 degrees more', 'open the lid 20 degrees further', 'turn the lid 20 degrees further', 'slide the drawer out 10 mm more', 'the lid opens 20 degrees more', 'let the lid open further', 'let the lid open 20 further',
    'let the lid open 20 mm further', 'let the drawer slide out 10 degrees more', 'let the lid open minus 20 degrees further', 'let the lid open 20 degrees more than the drawer', 'let the lid open 20 degrees further when it is empty',
    'the lid should open 100 degrees less far', 'the lid should open 120 degrees less far', 'the flap should open 90 degrees less far', 'the drawer should slide out 60 mm less far', 'let the drawer turn 10 mm further',
    'let the elbow bend 20 degrees further', 'the elbow should bend 20 degrees less far', 'the elbow should bend 50 degrees less far each way', 'let the lid open 20 degrees further each way', 'let the hatch open 20 degrees further',
    'let the doors open 20 degrees further', 'let the door open 20 degrees further', 'let the window open 20 degrees further', 'let the gear turn 20 degrees further',
  ]) assert.equal(ends(said), null, said);
  assert.deepEqual(openedPartly('open the lid 20 degrees more', p), null);
  const bent = { ...p, params: { bend: { label: 'Lid bend', value: 30, unit: 'deg', source: 'said' } } };
  assert.equal(ends('the lid should bend 20 degrees more', bent), null, 'that is its size');
});

test('a piece that its own end stops short of the place asked for says so, with a sentence that limitSaid() takes to let it go further', () => {
  const joint = (group, more) => ({ id: `${group}_joint`, group, type: 'hinge', axis: '+Z', at: [0, 0, 0], min: 0, max: 110, now: 0, ...more });
  const part = (...joints) => ({ ...emptyPart(), name: 'Case', features: joints.map(({ group }) => ({ id: `${group}_body`, group })), joints });
  const p = part(joint('lid'), joint('elbow', { min: -60, max: 60 }), joint('drawer', { type: 'slide', max: 60 }), joint('tray', { type: 'slide', min: 10, max: 60, now: 10 }), joint('left_door', { max: 90 }), joint('right_door'));
  const read = (said, on) => openedPartly(plainWords(said), on) ?? slidTo(plainWords(said), on) ?? turnedTo(plainWords(said), on);
  const short = (said, { on = p, ends, unit = 'mm', canFollow } = {}) => {
    const move = read(said, on);
    return stoppedShort(move, ends ?? move.places, on, unit, canFollow);
  };
  for (const [said, id, words, from, at, unit] of [
    ['Open the lid 200 degrees', 'lid_joint', 'the lid should be able to open to 200 degrees', undefined, 200],
    ['Turn the lid 200 degrees', 'lid_joint', 'the lid should be able to turn to 200 degrees', undefined, 200],
    ['Turn the lid to -20 degrees', 'lid_joint', 'the lid should go from -20 to 110 degrees', -20, 110],
    ['Turn the elbow to 200 degrees', 'elbow_joint', 'the elbow should go from -60 to 200 degrees', -60, 200],
    ['Turn the elbow back 200 degrees', 'elbow_joint', 'the elbow should go from -200 to 60 degrees', -200, 60],
    ['Slide the drawer out 80 mm', 'drawer_joint', 'let the drawer slide out 80 mm', undefined, 80],
    ['Open the drawer 80 mm', 'drawer_joint', 'let the drawer slide out 80 mm', undefined, 80],
    ['Slide the drawer out 3 1/2 inches', 'drawer_joint', 'let the drawer slide out 3 1/2 in', undefined, 88.9, 'in'],
    ['Slide the tray out 80 mm', 'tray_joint', 'the tray should go from 10 mm to 80 mm', 10, 80],
  ]) {
    assert.equal(short(said, { unit }), ` That is as far as it goes. Say "${words}" to let it go further.`, said);
    const found = limitSaid(plainWords(words), p);
    assert.deepEqual([found.joint.id, found.from, found.at], [id, from, at], words);
  }
  assert.match(short('Open it 200 degrees', { on: part(joint('lid')) }), /Say "the lid should be able to open to 200 degrees"/, 'by its own name');
  assert.equal(short('Open both doors to 100 degrees'), ' That is as far as the left door goes. Say "the left door should be able to open to 100 degrees" to let it go further.');

  for (const said of ['Open the lid 45 degrees', 'Open the lid to 110 degrees', 'Open the lid all the way', 'Slide the drawer out', 'Slide the drawer out 60 mm']) assert.equal(short(said), '', said);
  assert.equal(short('Open the lid 200 degrees', { ends: [80] }), '', 'something else stops it');
  assert.equal(short('Open the lid 200 degrees', { canFollow: () => false }), ' That is as far as it goes.', 'what is tied to it holds it too');
  const geared = { ...p, ties: [{ id: 'mesh', type: 'gear', joints: ['lid_joint', 'elbow_joint'], ratio: 1 }] };
  assert.equal(short('Turn the elbow to 200 degrees', { on: geared }), ' That is as far as it goes.', 'no sentence sets both ends of a piece that is moved along');
});

test('a sentence that names both ends of a joint gives them both', () => {
  const joint = (id, group, more) => ({ id, group, type: 'hinge', axis: '+Z', at: [0, 0, 0], min: -45, max: 45, now: 0, ...more });
  const part = (joints, more) => ({ ...emptyPart(), name: 'Robot', features: [{ id: 'base' }, ...joints.map(({ group }) => ({ id: `${group}_body`, group }))], joints, ...more });
  const arm = part([joint('base_turn', 'turret'), joint('shoulder_joint', 'shoulder'), joint('joint_2', 'forearm'), joint('left_joint', 'left_finger'), joint('right_joint', 'right_finger'),
    joint('carriage_slide', 'carriage', { type: 'slide', min: -10, max: 10 }), joint('gear_joint', 'gear')],
  { ties: [{ id: 'mesh', type: 'gear', joints: ['shoulder_joint', 'gear_joint'], ratio: -1 }] });
  const ends = (said, on = arm) => {
    const to = limitSaid(plainWords(said), on);
    return to && [to.joint.id, to.from, to.at];
  };
  for (const [said, want] of Object.entries({
    'Let the base turn 180 degrees each way.': ['base_turn', -180, 180], 'the base can rotate 90 degrees in both directions': ['base_turn', -90, 90], 'The base should swivel ninety degrees to both sides': ['base_turn', -90, 90],
    'the base should be able to turn about 90° either way': ['base_turn', -90, 90], 'the shoulder tilts 60 degrees in each direction': ['shoulder_joint', -60, 60], 'make the shoulder swing up to 60 degrees each way': ['shoulder_joint', -60, 60],
    'The shoulder should go from -90 to 90 degrees.': ['shoulder_joint', -90, 90], 'the shoulder should go from minus 90 to 90 degrees': ['shoulder_joint', -90, 90], 'the shoulder should bend from −90° to +90°': ['shoulder_joint', -90, 90],
    'the shoulder goes from negative ninety degrees to ninety degrees': ['shoulder_joint', -90, 90], 'the shoulder can move from about -30 to about 120 degrees': ['shoulder_joint', -30, 120], 'let the shoulder twist from -90 to -10 degrees': ['shoulder_joint', -90, -10],
    'the shoulder should turn from 0 to 90 degrees': ['shoulder_joint', 0, 90], 'the joint 2 should go from -90 to 90 degrees': ['joint_2', -90, 90],
    'the carriage can go 30 mm each way': ['carriage_slide', -30, 30], 'let the carriage slide 2 inches to both sides': ['carriage_slide', -50.8, 50.8], 'the carriage should move from -2 to 3 cm': ['carriage_slide', -20, 30], 'the carriage should go from -5 mm to 3 cm': ['carriage_slide', -5, 30],
  })) assert.deepEqual(ends(said), want, said);
  for (const said of [
    'turn the base 90 degrees', 'turn the base 90 degrees each way', 'the base should turn 90 degrees', 'the shoulder should go to 90 degrees', 'the shoulder should go from 90 to -90 degrees', 'the shoulder should go from 90 to 90 degrees', 'the shoulder can turn 0 degrees each way',
    'the finger can turn 30 degrees each way', 'the fingers can turn 30 degrees each way', 'the window can turn 30 degrees each way', 'the gear should turn 90 degrees each way', 'the gear should go from -90 to 90 degrees',
    'the shoulder should go from -90 to 90', 'the shoulder should go from -90 to 90 mm', 'the carriage can go 30 each way', 'the carriage can go 30 degrees each way', 'the carriage should go from -5 mm to 30 degrees', 'the shoulder can slide 30 degrees each way',
    'the shoulder should go from -90 to 90 degrees when it is empty', 'can the base turn 180 degrees each way',
  ]) assert.equal(ends(said), null, said);

  const wrist = part([joint('wrist_tilt', 'wrist'), joint('wrist_twist', 'hand')]);
  assert.deepEqual(ends('the wrist should tilt 60 degrees each way', wrist), ['wrist_tilt', -60, 60]);
  assert.deepEqual(ends('the wrist should twist 60 degrees each way', wrist), ['wrist_twist', -60, 60]);
  assert.equal(ends('the wrist should go 60 degrees each way', wrist), null, 'either of them');
  assert.deepEqual(ends('the lever should go 60 degrees each way', part([joint('pivot', 'handle')], { name: 'Lever' })), ['pivot', -60, 60], 'the whole part, when one piece moves');
});

test('one Undo or Redo says what it changed', () => {
  const wall = (value, more) => ({ wall: { label: 'Wall thickness', value, unit: 'mm', source: 'typed', ...more } });
  const steps = (...ids) => ids.map((id) => ({ id, type: 'cylinder', group: id }));
  const part = (params, features = [], joints = []) => ({ ...withParams(params), features, joints });
  const [three, five] = [part(wall(3)), part(wall(5))];
  assert.equal(takenBackSaid(five, three, null), 'Wall thickness is back to 3 mm.');
  assert.equal(takenBackSaid(three, five, null, true), 'Wall thickness is back to 5 mm.');
  assert.equal(takenBackSaid(five, part(wall(25.4)), 'in'), 'Wall thickness is back to 1 in.');
  assert.equal(takenBackSaid(three, part({}), null), 'Took back: Wall thickness.', 'it has no size any more');
  assert.equal(takenBackSaid(three, part(wall(3, { source: 'guess' })), null), 'Took back: Wall thickness.', 'it kept its size');

  const none = part({});
  const all = steps('top_lid', 'hinge', 'a', 'b', 'c', 'd', 'e', 'f');
  assert.equal(takenBackSaid(part({}, all.slice(0, 1)), none, null), 'Took back: top lid.');
  assert.equal(takenBackSaid(part({}, all.slice(0, 2)), none, null), 'Took back: top lid, hinge.');
  assert.equal(takenBackSaid(part({}, all), none, null), 'Took back: top lid, hinge and 6 more.');
  assert.equal(takenBackSaid(none, part({}, all), null, true), 'Put back: top lid, hinge and 6 more.');
  assert.equal(takenBackSaid(part({}, [{ ...all[0], label: 'Lid' }]), none, null), 'Took back: Lid.');
  assert.equal(takenBackSaid(part(wall(5), all.slice(0, 1)), three, null), 'Took back: top lid, Wall thickness.');

  const joint = (id, now, max = 90) => ({ id: `${id}_turn`, group: id, axis: 'X', at: [0, 0, 0], min: 0, max, now });
  const [shut, open] = [0, 40].map((now) => part({}, all, [joint('top_lid', now), joint('hinge', 0)]));
  assert.equal(takenBackSaid(open, shut, null), 'The top lid is back where it was.');
  assert.equal(takenBackSaid(shut, open, null, true), 'The top lid has moved again.');
  assert.equal(takenBackSaid(part({}, all, [joint('top_lid', 9), joint('hinge', 9)]), shut, null), 'The pieces are back where they were.');
  assert.equal(takenBackSaid(part({}, all, [joint('top_lid', 40, 120), joint('hinge', 0)]), shut, null), 'Took back: top lid turn.');
  assert.equal(takenBackSaid({ ...open, params: wall(5) }, { ...shut, params: wall(3) }, null), 'Wall thickness is back to 3 mm.');

  assert.equal(takenBackSaid({ ...three, name: 'Box', ties: [{ id: 'mesh' }] }, three, null), null);
});

test('what differs between two versions of a part is named', () => {
  const was = { ...withParams({ wall: { label: 'Wall', value: 2 }, w: { label: 'Width', value: 9 } }), features: [{ id: 'base', depth: 1 }, { id: 'rim', depth: 1 }] };
  const now = clone(was);
  assert.deepEqual(changedNames(was, now), { steps: [], joints: [], ties: [], sizes: [] });
  now.features = [{ id: 'base', depth: 2 }, { id: 'lid', depth: 1 }];
  now.joints.push({ id: 'pivot', now: 0 });
  delete now.params.wall;
  assert.deepEqual(changedNames(was, now), { steps: ['base', 'rim', 'lid'], joints: ['pivot'], ties: [], sizes: ['Wall'] });
  now.ties = [{ id: 'pin' }];
  assert.deepEqual(changedNames(was, now).ties, ['pin']);
  delete was.joints; // saved before there were joints
  assert.deepEqual(changedNames(was, now).joints, ['pivot']);
});

test('a report is worse with more errors, or more warnings that the part does not hold together or is solid where it should be hollow', () => {
  const error = { id: 'a', level: 'error', text: 'it removes nothing: it does not touch the solid' };
  const pieces = { id: null, level: 'warning', text: 'the part is in 2 separate pieces that do not touch' };
  const poking = { id: 'a', level: 'warning', text: '"a" sticks out through the wall of "b"' };
  const missing = { id: 'a', level: 'warning', text: '1 of 4 copies do not touch the part, the first one with its centre at [0, 0, 0]' };
  const solid = { id: 'a', level: 'warning', text: 'it was left solid: a wall of 2 mm does not fit' };
  const buried = { id: 'a', level: 'warning', text: '"a" lies inside the solid of "b": make that body hollow, or move the spring into its space' };
  const filled = { id: 'c', level: 'warning', text: '"a" and "c" lie inside the solid of "b", which is probably hollow on the real thing' };
  const small = { id: 'a', level: 'warning', text: 'only 2 of 4 edges could take the fillet' };
  const worse = (a, b) => gotWorse({ problems: a }, { problems: b });
  assert.deepEqual(faults({ problems: [error, pieces, poking, missing, solid, buried, filled, small] }), { errors: 1, warnings: 6 });
  assert.deepEqual(faults(null), { errors: 0, warnings: 0 });
  for (const p of [error, pieces, poking, missing, solid, buried, filled]) {
    assert.equal(worse([], [p]), true, p.text);
    assert.equal(worse([p], [p]), false, p.text);
    assert.equal(worse([p], []), false, p.text);
  }
  assert.equal(worse([], [small]), false);
  assert.equal(gotWorse({ problems: [] }, { problems: [small] }, true), true, 'when every warning counts');
  assert.equal(worse([error], [pieces]), true, 'fewer errors do not make up for a loose piece');
  assert.equal(worse([error, pieces], [error]), false);
});

// A base and a spring in a group of its own, which meet at the size "gap".
function twoPieces() {
  const part = emptyPart();
  for (const line of [
    { param: 'gap', value: 10 }, { param: 'base_w', value: 60 }, { param: 'wire', value: 1 },
    { feature: { id: 'base', type: 'extrude', depth: 'gap', shape: { kind: 'rect', w: 'base_w', h: 20 } } },
    { feature: { id: 'lid', type: 'extrude', group: 'lid', depth: 2, shape: { kind: 'rect', w: 'base_w', h: 20 } } },
    { joint: { id: 'lid_hinge', group: 'lid', axis: 'X', at: [0, 0, 0] } },
    { feature: { id: 'coil', type: 'spring', group: 'spring', d: 6, wire: 'wire', h: 'gap', turns: 5 } },
    { joint: { id: 'spring_slide', type: 'slide', group: 'spring', axis: 'Z', max: 5 } },
  ]) assert.equal(applyLine(part, line).changed, true);
  const piece = { steps: ['coil'], shared: ['gap'], group: 'spring' };
  const names = {};
  const send = (line) => {
    const out = lineForPiece(line, piece, part, names);
    if (out.line) assert.notEqual(applyLine(part, out.line).kind, 'error');
    else assert.ok(out.reason);
    return out;
  };
  const step = (id) => part.features.find((f) => f.id === id);
  return { part, piece, names, send, step };
}

test('an answer about one piece changes its own steps, sizes and joint', () => {
  const { part, send, step } = twoPieces();
  send({ param: 'wire', value: 1.5 });
  assert.equal(part.params.wire.value, 1.5);
  send({ param: 'coil_d', value: 7 });
  send({ feature: { ...step('coil'), d: 'coil_d' } });
  assert.equal(step('coil').d, 'coil_d');
  send({ feature: { id: 'pin', type: 'cylinder', group: 'spring', d: 2, h: 'gap' }, before: 'coil' });
  assert.deepEqual(part.features.map((f) => f.id), ['base', 'lid', 'pin', 'coil']);
  send({ feature: { id: 'pin', type: 'cylinder', group: 'spring', d: 3, h: 'gap' } });
  assert.equal(step('pin').d, 3);
  send({ joint: { id: 'spring_slide', type: 'slide', group: 'spring', axis: 'Z', max: 8 } });
  assert.equal(part.joints[1].max, 8);
  send({ remove: 'coil' });
  send({ remove: 'wire' });
  send({ remove: 'spring_slide' });
  assert.deepEqual(part.features.map((f) => f.id), ['base', 'lid', 'pin']);
  assert.equal(part.params.wire, undefined);
  assert.deepEqual(part.joints.map((j) => j.id), ['lid_hinge']);
});

test('an answer about one piece cannot touch another piece or a shared size', () => {
  const { part, send, step } = twoPieces();
  const was = clone(part);
  for (const line of [
    { feature: { ...step('lid'), depth: 9 } },
    { feature: { ...step('base'), depth: 9 } },
    { feature: { ...step('coil'), group: 'lid' } },
    { feature: { id: 'extra', type: 'sphere', d: 4 } },
    { joint: { id: 'lid_hinge', group: 'lid', axis: 'X', at: [0, 0, 5] } },
    { joint: { id: 'lid_hinge', group: 'spring', axis: 'X', at: [0, 0, 5] } },
    { param: 'gap', value: 12, source: 'said' },
    { param: 'base_w', label: 'Spring' },
    { remove: 'base' }, { remove: 'lid_hinge' }, { remove: 'gap' }, { remove: 'base_w' },
    { rename: 'Spring' }, null, [],
  ]) assert.equal(send(line).line, null, JSON.stringify(line));
  assert.deepEqual(part, was);
  assert.equal(part.params.gap.value, 10);
});

test('a size that another piece uses too is kept, also when it is not listed as shared', () => {
  const { part, piece, send, step } = twoPieces();
  piece.shared = [];
  assert.equal(send({ param: 'gap', value: 12 }).line, null);
  send({ param: 'wire', value: 2 });
  step('lid').depth = 'wire'; // the lid starts to use it while the answer comes in
  assert.equal(send({ param: 'wire', value: 3 }).line, null);
  assert.equal(part.params.wire.value, 2);
});

test('a new step whose id is taken gets a free one, and later lines follow', () => {
  const { part, send, step } = twoPieces();
  const was = clone(part.features.slice(0, 2));
  const seat = { id: 'base', type: 'cylinder', group: 'spring', d: 8, h: 1 };
  assert.equal(send({ feature: seat }).line.feature.id, 'base_2');
  send({ feature: { ...seat, h: 2 } });
  assert.equal(step('base_2').h, 2);
  assert.equal(send({ feature: { ...seat, id: 'base_2' } }).line.feature.id, 'base_2_2', 'its own base_2 is another step');
  send({ feature: { id: 'pin', type: 'sphere', group: 'spring', d: 1 }, before: 'base' });
  assert.deepEqual(part.features.map((f) => f.id), ['base', 'lid', 'coil', 'pin', 'base_2', 'base_2_2']);
  send({ remove: 'base' });
  assert.equal(step('base_2'), undefined);
  assert.equal(send({ remove: 'base' }).line, null);
  assert.deepEqual(part.features.slice(0, 2), was);
});

test('a piece in the fixed body does not replace the other steps there', () => {
  const { part, send, piece, step } = twoPieces();
  Object.assign(piece, { steps: [], group: undefined });
  assert.equal(send({ feature: clone(step('base')) }).line, null, 'the same step again adds nothing');
  send({ feature: { ...step('base'), depth: 3 } });
  assert.equal(step('base').depth, 'gap');
  assert.equal(step('base_2').depth, 3);
  assert.equal(part.features.length, 4);
});

test('a new size whose name is taken gets a free one, also inside expressions', () => {
  const { part, send, step } = twoPieces();
  assert.equal(send({ param: 'base_w', value: 8 }).line.param, 'base_w_2');
  send({ feature: { id: 'seat', type: 'extrude', group: 'spring', at: ['-base_w/2', 0, 'gap'], depth: 'max(base_w - 2*wire, 1)', shape: { kind: 'rect', w: 'base_w', h: 'base_w' } } });
  assert.deepEqual(step('seat').at, ['-base_w_2/2', 0, 'gap']);
  assert.equal(step('seat').depth, 'max(base_w_2 - 2*wire, 1)');
  assert.equal(step('seat').shape.w, 'base_w_2');
  send({ param: 'base_w', value: 9 });
  assert.equal(part.params.base_w_2.value, 9);
  assert.equal(part.params.base_w.value, 60);
  assert.deepEqual(send({ ask: 'Measure it.', params: ['base_w', 'gap'] }).line.params, ['base_w_2', 'gap']);
  send({ joint: { id: 'spring_slide', group: 'spring', axis: 'X', at: ['base_w', 0, 0] } });
  assert.deepEqual(part.joints[1].at, ['base_w_2', 0, 0]);
  send({ remove: 'seat' });
  send({ remove: 'spring_slide' });
  send({ remove: 'base_w' });
  assert.deepEqual(Object.keys(part.params), ['gap', 'base_w', 'wire']);
});

test('a renamed size leaves words that are no sizes alone', () => {
  const { part, send, step } = twoPieces();
  applyLine(part, { param: 'cut', value: 4 });
  send({ param: 'cut', value: 5 });
  send({ feature: { id: 'slit', type: 'extrude', op: 'cut', group: 'spring', depth: 'cut + 1', shape: { kind: 'circle', d: 3 } } });
  assert.equal(step('slit').op, 'cut');
  assert.equal(step('slit').depth, 'cut_2 + 1');
});

test('the words of a text are left alone when a size in it is renamed', () => {
  const { part, send, step } = twoPieces();
  applyLine(part, { param: 'cut', value: 4 });
  send({ param: 'cut', value: 5 });
  send({ feature: { id: 'sign', type: 'extrude', group: 'spring', depth: 1, shape: { kind: 'text', text: 'cut here', h: 'cut' } } });
  assert.deepEqual(step('sign').shape, { kind: 'text', text: 'cut here', h: 'cut_2' });
});

test('the group a pocket is for is not read as a size', () => {
  const part = emptyPart();
  for (const [param, value] of [['bud', 9], ['room', 0.3]]) applyLine(part, { param, value });
  const pocket = { id: 'bud_pocket', type: 'pocket', for: 'bud', gap: 'room' };
  assert.equal(applyLine(part, { feature: pocket }).changed, true);
  assert.deepEqual([...paramsUsed(pocket, part)], ['room']);
  const names = { sizes: new Map([['bud', 'bud_2'], ['room', 'room_2']]) };
  assert.deepEqual(lineForPiece({ feature: pocket }, { steps: ['bud_pocket'], shared: [] }, part, names).line.feature, { ...pocket, gap: 'room_2' });
});

test('lines that change no shape pass for one piece, and broken ones reach applyLine as they are', () => {
  const { part, piece } = twoPieces();
  for (const line of [{ say: 'Spring' }, { note: 'Steel' }, { seen: [] }, { empty: [1] }, { ask: 'Turn it.' }, { stop: 'No.' }, { param: 'cos', value: 1 }, { feature: { id: 'x', type: 'blob' } }]) {
    assert.deepEqual(lineForPiece(line, piece, part, {}), { line });
  }
});

test('a part with a hollow body or a spring has an inside to show, and a hidden step does not count', () => {
  const block = { id: 'body', type: 'extrude', depth: 5 };
  const part = (...more) => ({ ...emptyPart(), features: [block, ...more] });
  assert.equal(hasInside(part()), false);
  assert.equal(modelText(part()), 'MODEL: the current CAD model from six sides. Not a photo.');
  for (const step of [{ ...block, hollow: { t: 1, open: ['+Z'] } }, { id: 's', type: 'shell', t: 1 }, { id: 'c', type: 'spring' }]) {
    assert.equal(hasInside(part(step)), true);
    assert.match(modelText(part(step)), /six sides, and twice cut open/);
    assert.equal(hasInside(part({ ...step, off: true })), false);
  }
});

test('the text of the MODEL picture says which colour is which piece, from two pieces on', () => {
  const step = (id, group, more) => ({ id, type: 'extrude', depth: 5, ...(group && { group }), ...more });
  const text = (...features) => modelText({ ...emptyPart(), features });
  const plain = 'MODEL: the current CAD model from six sides. Not a photo.';
  assert.equal(text(step('box'), step('rim')), plain);
  assert.equal(text(step('lid', 'lid')), plain);
  assert.equal(text(step('lid', 'top_lid'), step('box')), `${plain} Colours: grey is the fixed body, blue is top lid.`);
  assert.equal(text(step('box'), step('lid', 'lid', { off: true })), plain);
  assert.equal(text(step('box'), step('lid', 'lid', { off: true }), step('pin', 'pin')), `${plain} Colours: grey is the fixed body, green is pin.`, 'a hidden piece keeps its colour');
  assert.equal(text(step('lid', 'lid'), step('tray', 'tray')), `${plain} Colours: blue is lid, green is tray.`);
});

test('a joint is placed in mm, and moves along with what carries it', () => {
  const part = withParams({ deep: { label: 'Depth', value: 4, unit: 'cm', source: 'said' } });
  const add = (group, joint) => {
    applyLine(part, { feature: { id: group, type: 'extrude', group, depth: 5, shape: { kind: 'rect', w: 5, h: 5 } } });
    assert.equal(applyLine(part, { joint: { id: `${group}_joint`, group, ...joint } }).kind, 'joint');
  };
  add('lid', { axis: '-X', at: [0, 'deep/2', 10], max: 90, now: 90 });
  add('latch', { on: 'lid', type: 'slide', axis: '-Y', max: 10, now: 5 });
  add('flap', { on: 'latch', axis: 'X', at: [1, 0, 10], now: 30 });
  add('lost', { axis: 'X', at: ['nope', 0, 0] });
  const near = (got, want) => got.forEach((v, k) => assert.ok(Math.abs(v - want[k]) < 1e-9, `got ${got}, wanted ${want}`));
  const [lid, latch, flap, ...rest] = placedJoints(part);
  assert.deepEqual(rest, []);
  near(lid.axis, [-1, 0, 0]);
  near(lid.at, [0, 20, 10]);
  near(latch.axis, [0, 0, 1]); // the lid stands up, so what slid forwards now slides up
  near(flap.axis, [1, 0, 0]);
  near(flap.at, [1, 20, 35]); // 5 along with the latch, and then up with the lid
});

test('a hinge with a rise carries what is on it along its axis, and other joints have none', () => {
  const part = withParams({ pitch: { label: 'Pitch', value: 4, unit: 'mm', source: 'said' } });
  for (const group of ['lid', 'knob']) applyLine(part, { feature: { id: group, type: 'extrude', group, depth: 5, shape: { kind: 'rect', w: 5, h: 5 } } });
  const lid = { id: 'lid_turn', group: 'lid', axis: '+Z', at: [0, 0, 0], rise: 'pitch', min: 0, max: 1080, now: 720 };
  const send = (more) => applyLine(part, { joint: { ...lid, ...more } });
  assert.equal(send().kind, 'joint');
  assert.deepEqual(part.joints[0], lid);
  assert.deepEqual([...paramsUsed(part.joints[0], part)], ['pitch']);
  applyLine(part, { joint: { id: 'knob_tilt', group: 'knob', on: 'lid', axis: 'X', at: [3, 0, 10], now: 0 } });
  placedJoints(part)[1].at.forEach((v, k) => assert.ok(Math.abs(v - [3, 0, 18][k]) < 1e-9));
  assert.match(send({ rise: 'nope' }).text, /mistake in "rise"/);
  assert.match(send({ type: 'slide' }).text, /only for a hinge/);
  assert.deepEqual(part.joints[0], lid, 'what makes no sense changes nothing');
  send({ rise: 0 });
  assert.equal('rise' in part.joints[0], false);
});

test('the rise of a hinge is scaled along with the whole part', () => {
  const doubled = (rise) => {
    const part = withParams({ pitch: { label: 'Pitch', value: 4, unit: 'mm', source: 'said' } });
    part.joints = [{ id: 'lid', group: 'lid', axis: '+Z', at: [0, 0, 0], ...(rise && { rise }), min: 0, max: 1080, now: 90 }];
    scaleWhole(part, 2);
    const [joint] = part.joints;
    assert.deepEqual([joint.max, joint.now], [1080, 90]);
    return joint.rise && evaluate(joint.rise, scopeOf(part));
  };
  assert.deepEqual([4, -1.5, 'pitch', '-pitch', 'pitch*2+1', undefined].map(doubled), [8, -3, 8, -8, 18, undefined]);
});

test('a dragged joint stops on the steps of its slider and at its ends', () => {
  const hinge = { min: 0, max: 67.5 };
  const slide = { type: 'slide', min: 0, max: 30 };
  assert.deepEqual([-8, 12.4, 90].map((v) => jointStop(hinge, v)), [0, 12, 67.5]);
  assert.deepEqual([-1, 10, 31].map((v) => jointStop(slide, v)), [0, 9.9, 30]);
});

test('a copy keeps the group it names when sizes are renamed or scaled, and does not use a size of that name', () => {
  const guess = (value) => ({ label: 'x', value, unit: 'mm', source: 'guess' });
  const p = withParams({ length: guess(100), left: guess(10), gap: guess(5) });
  const feature = { id: 'twin', type: 'copy', group: 'right', of: 'left', mirror: 'X', move: ['gap', 8, 0], rot: { axis: 'Z', deg: 90 } };
  assert.equal(applyLine(p, { feature }).changed, true);
  assert.deepEqual([...paramsUsed(feature, p)], ['gap']);
  const names = { sizes: new Map([['left', 'left_2'], ['gap', 'gap_2']]) };
  const { feature: renamed } = lineForPiece({ feature }, { steps: ['twin'], shared: [], group: 'right' }, p, names).line;
  assert.deepEqual(renamed, { ...feature, move: ['gap_2', 8, 0] });
  const old = clone(p.params.length);
  Object.assign(p.params.length, { value: 200, source: 'said' });
  scaleGuesses(p, 'length', old, 100);
  assert.deepEqual(p.features[0], { ...feature, move: ['gap', 16, 0] });
  assert.match(applyLine(p, { feature: { id: 'lost', type: 'copy', group: 'right' } }).text, /no usable group name in "of"/);
});

// A crank that pushes a slider over a rod, with a gear on it that moves a rack. All but the length are plain numbers.
function tied() {
  const guess = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
  const slide = { type: 'slide', axis: '+X', min: -100, max: 100, now: 0 };
  return {
    ...withParams({ length: guess(80), pin_x: guess(90), teeth: guess(2, '') }),
    joints: [
      { id: 'turn', group: 'crank', axis: '-Y', at: [0, 0, 0], min: 0, max: 360, now: 0 },
      { id: 'swing', group: 'rod', on: 'crank', axis: '-Y', at: [20, 0, 0], min: -360, max: 360, now: 0 },
      { ...slide, id: 'push', group: 'piston' },
      { ...slide, id: 'run', group: 'rack' },
    ],
    ties: [
      { id: 'wrist', groups: ['rod', 'piston'], at: [90, 0, 0], along: 'Y' },
      { id: 'mesh', joints: ['turn', 'run'], ratio: (10 * Math.PI) / 180 },
    ],
  };
}

// Says that the length is `value`, which was guessed as 80.
function lengthOf(p, value, ...keep) {
  const old = p.params.length;
  applyLine(p, { param: 'length', value, unit: 'mm', source: 'said' });
  scaleGuesses(p, 'length', old, 80, ...keep);
  return p;
}

test('a size that only a tie uses counts as used, and the names in a tie are not sizes', () => {
  const p = tied();
  for (const name of ['rod', 'turn', 'Z']) p.params[name] = { value: 1, unit: 'mm', source: 'guess' };
  p.ties = [{ ...p.ties[0], at: ['pin_x', 0, 0], along: 'Z' }, { ...p.ties[1], ratio: '1/teeth' }];
  assert.deepEqual(openGuesses(p).map(([name]) => name), ['pin_x', 'teeth']);
  assert.match(applyLine(p, { remove: 'teeth' }).text, /still used/);
  assert.deepEqual(dropGuesses(p, ['pin_x', 'teeth', 'rod', 'turn', 'Z']), ['rod', 'turn', 'Z']);
});

test('sizes in the direction of a slot are found, kept and renamed', () => {
  const p = tied();
  p.params.rise = { label: 'Rise', value: 30, unit: 'mm', source: 'guess' };
  const pin = { ...p.ties[0], along: ['rise', 0, 40] };
  assert.equal(applyLine(p, { tie: pin }).changed, true);
  assert.deepEqual(p.ties[0], pin);
  assert.ok(openGuesses(p).some(([name]) => name === 'rise'));
  assert.match(applyLine(p, { remove: 'rise' }).text, /still used/);
  assert.deepEqual(dropGuesses(p, ['rise']), []);

  const names = { sizes: new Map([['rise', 'rise_2']]) };
  const { line } = lineForPiece({ tie: pin }, { steps: [], shared: [], group: 'rod' }, p, names);
  assert.deepEqual(line.tie.along, ['rise_2', 0, 40]);
});

test('a slanted slot keeps its direction when the part is scaled', () => {
  for (const along of [[1, 0, 2], ['rise', 0, 40], ['rise', 0, 'rise*2'], ['cos(30)', 0, 'sin(30)']]) {
    for (const scaled of [(p) => scaleWhole(p, 2), (p) => lengthOf(p, 160)]) {
      const p = tied();
      p.params.rise = { label: 'Rise', value: 30, unit: 'mm', source: 'guess' };
      p.ties[0].along = along;
      const way = () => mechanismOf(p).ties[0].along;
      const before = way();
      scaled(p);
      assert.equal(p.params.rise.value, 60);
      way().forEach((v, k) => assert.ok(Math.abs(v - before[k]) < 1e-6, `${along}: ${way()}`));
    }
  }
});

test('a pin and a rack still fit after the first real length has scaled the guesses', () => {
  const p = lengthOf(tied(), 160);
  assert.deepEqual(p.ties[0], { id: 'wrist', groups: ['rod', 'piston'], at: [180, 0, 0], along: 'Y' });
  const { values, stuck } = drive(mechanismOf(p), { turn: 0, swing: 0, push: 0, run: 0 }, 'turn', 90);
  assert.equal(stuck, null);
  assert.ok(Math.abs(values.push - (Math.sqrt(140 ** 2 - 40 ** 2) - 180)) < 0.01, `${values.push}`);
  assert.ok(Math.abs(values.run - 10 * Math.PI) < 0.01, `${values.run}`); // a quarter of the way round a gear of radius 20
});

test('a ratio is scaled only between a hinge and a slide, and not when a length in it already was', () => {
  const ratioOf = (joints, ratio, ...keep) => lengthOf({ ...tied(), ties: [{ id: 'mesh', joints, ratio }] }, 160, ...keep).ties[0].ratio;
  assert.equal(ratioOf(['turn', 'run'], 0.2), 0.4);
  assert.equal(ratioOf(['run', 'turn'], 5), 2.5);
  assert.equal(ratioOf(['turn', 'swing'], -0.5), -0.5);
  assert.equal(ratioOf(['push', 'run'], -0.5), -0.5);
  assert.equal(ratioOf(['turn', 'run'], 'pin_x*pi/180'), 'pin_x*pi/180');
  assert.equal(evaluate(ratioOf(['turn', 'run'], '10*pi/180')), (20 * Math.PI) / 180);
  assert.equal(evaluate(ratioOf(['run', 'turn'], '3+teeth'), { teeth: 2 }), 2.5);
  assert.equal(ratioOf(['turn', 'run'], 1.25 / 360), 0.00694444444, 'a fine thread');
  assert.equal(ratioOf(['turn', 'run'], 0.2, new Set(), new Set(['mesh'])), 0.2, 'just sent by Claude');
});

test('a slower answer leaves alone a tie that has changed since', () => {
  const was = tied();
  const now = clone(was);
  now.ties = [{ ...was.ties[0], at: [95, 0, 0] }, was.ties[1], { id: 'extra', groups: ['rod', 'rack'], at: [0, 0, 0] }];
  const kept = [{ tie: { ...was.ties[1], ratio: 1 } }, { remove: 'mesh' }, { tie: { id: 'new', groups: ['rod', 'rack'], at: [0, 0, 0] } }];
  assert.deepEqual(stillWanted([{ tie: was.ties[0] }, { remove: 'wrist' }, { tie: now.ties[2] }, { remove: 'extra' }, ...kept], was, now), kept);
  delete now.ties;
  assert.deepEqual(stillWanted([{ tie: was.ties[0] }, { remove: 'mesh' }], was, now), []);
});

test('ties that differ between two versions of a part are named', () => {
  const was = tied();
  const now = clone(was);
  assert.deepEqual(changedNames(was, now), { steps: [], joints: [], ties: [], sizes: [] });
  now.ties[0].at = [95, 0, 0];
  assert.deepEqual(changedNames(was, now).ties, ['wrist']);
  delete now.ties;
  assert.deepEqual(changedNames(was, now).ties, ['wrist', 'mesh']);
  assert.deepEqual(changedNames(now, was).ties, ['wrist', 'mesh']);
});

test('an answer about one piece sends and removes only the ties that hold it, with its sizes renamed', () => {
  const p = tied();
  const [wrist, mesh] = p.ties;
  const ask = (line, group, names = {}) => lineForPiece(line, { steps: [], shared: [], group }, p, names);
  const names = () => ({ sizes: new Map([['pin_x', 'pin_x_2'], ['teeth', 'teeth_2'], ['rod', 'rod_2'], ['turn', 'turn_2'], ['Y', 'Y_2']]) });
  assert.deepEqual(ask({ tie: { ...wrist, at: ['pin_x + 1', 0, 0] } }, 'rod', names()).line, { tie: { ...wrist, at: ['pin_x_2 + 1', 0, 0] } });
  assert.deepEqual(ask({ tie: { ...mesh, ratio: '1/teeth' } }, 'rack', names()).line, { tie: { ...mesh, ratio: '1/teeth_2' } });
  for (const [tie, group] of [[wrist, 'rack'], [mesh, 'rod'], [wrist, undefined], [mesh, undefined], [{ id: 'odd' }, 'rod']]) assert.match(ask({ tie }, group).reason, /does not hold this piece/);
  assert.match(ask({ tie: { ...wrist, groups: ['rack', 'rod'] } }, 'rack').reason, /belongs to other pieces/);
  assert.deepEqual(ask({ remove: 'wrist' }, 'piston').line, { remove: 'wrist' });
  assert.match(ask({ remove: 'wrist' }, 'rack').reason, /belongs to other pieces/);
  wrist.at = ['pin_x', 0, 0];
  assert.match(ask({ param: 'pin_x', value: 95 }, 'rack').line.param, /^pin_x_2$/, 'the pin of other pieces stays');
  assert.deepEqual(ask({ param: 'pin_x', value: 95 }, 'rod').line, { param: 'pin_x', value: 95 });
});

// A box with a lid that turns and a tray that slides.
function moving() {
  const p = emptyPart();
  applyLine(p, { joint: { id: 'lid', group: 'lid', axis: 'X', at: [0, 0, 0], min: 0, max: 110 } });
  applyLine(p, { joint: { id: 'tray', type: 'slide', group: 'tray', axis: 'X', min: 0, max: 40 } });
  return p;
}
const motion = (id, ...moves) => ({ motion: { id, moves } });

test('a motion is kept, replaced and removed, one for each part', () => {
  const p = moving();
  const first = motion('unpack', { joint: 'lid', to: 90, s: 2 }, { joint: 'tray', to: 30 });
  assert.deepEqual(applyLine(p, first), { kind: 'motion', id: 'unpack', changed: true });
  assert.deepEqual(p.motion, { id: 'unpack', moves: [{ joint: 'lid', to: 90, s: 2 }, { joint: 'tray', to: 30, s: 1 }] });
  assert.equal(applyLine(p, first).changed, false);
  assert.deepEqual(applyLine(p, motion('both', { together: [{ joint: 'lid', to: 90 }, { joint: 'tray', to: 30 }] })), { kind: 'motion', id: 'both', changed: true });
  assert.deepEqual(p.motion, { id: 'both', moves: [{ together: [{ joint: 'lid', to: 90, s: 1 }, { joint: 'tray', to: 30, s: 1 }] }] });
  assert.equal(applyLine(p, { remove: 'unpack' }).kind, 'ignored');
  assert.deepEqual(applyLine(p, { remove: 'both' }), { kind: 'motion', id: 'both', changed: true });
  assert.equal(Object.hasOwn(p, 'motion'), false);
});

test('a motion stays between the ends of its joints, also when these change', () => {
  const p = moving();
  applyLine(p, motion('unpack', { joint: 'lid', to: 200, s: 60 }, { together: [{ joint: 'tray', to: -5, s: 0 }, { joint: 'lid', to: 50 }] }));
  assert.deepEqual(p.motion.moves, [{ joint: 'lid', to: 110, s: 10 }, { together: [{ joint: 'tray', to: 0, s: 0.2 }, { joint: 'lid', to: 50, s: 1 }] }]);
  applyLine(p, { joint: { ...p.joints[0], max: 70 } });
  assert.equal(p.motion.moves[0].to, 70);
  assert.equal(p.motion.moves[1].together[1].to, 50);
});

test('a motion that makes no sense is refused with the reason, and the present one stays', () => {
  const p = moving();
  applyLine(p, motion('unpack', { joint: 'lid', to: 90 }));
  const kept = clone(p.motion);
  const refused = (line, reason) => {
    const res = applyLine(p, line);
    assert.equal(res.kind, 'error');
    assert.match(res.text, reason);
  };
  refused(motion('b', { joint: 'door', to: 5 }), /motion "b" moves joint "door", which is not in the part/);
  refused(motion('b', { together: [{ joint: 'lid', to: 5 }, { joint: 'door', to: 5 }] }), /"door"/);
  refused(motion('b', null), /not in the part/);
  refused(motion('b'), /at least one move/);
  refused({ motion: { id: 'b' } }, /at least one move/);
  refused(motion('b', { together: [] }), /at least one move in "together"/);
  for (const to of [undefined, null, 'open', NaN]) refused(motion('b', { joint: 'lid', to }), /plain number in "to" for joint "lid"/);
  refused(motion('no name', { joint: 'lid', to: 5 }), /no usable id/);
  assert.deepEqual(p.motion, kept);
  assert.equal(applyLine({ params: {}, features: [], notes: [] }, motion('b', { joint: 'lid', to: 5 })).kind, 'error', 'a part without joints');
});

test('the moves of a joint go with it, and an empty motion too', () => {
  const p = moving();
  applyLine(p, motion('unpack', { joint: 'lid', to: 90 }, { together: [{ joint: 'lid', to: 20 }, { joint: 'tray', to: 30 }] }));
  applyLine(p, { remove: 'lid' });
  assert.deepEqual(p.motion, { id: 'unpack', moves: [{ joint: 'tray', to: 30, s: 1 }] });
  applyLine(p, { remove: 'tray' });
  assert.equal(Object.hasOwn(p, 'motion'), false);
});

test('a slide in a motion goes as far in proportion when the first real length scales the part', () => {
  const scaled = (...keep) => {
    const p = { ...moving(), params: { length: { label: 'x', value: 80, unit: 'mm', source: 'guess' } } };
    applyLine(p, motion('unpack', { joint: 'lid', to: 90 }, { joint: 'tray', to: 30 }));
    return lengthOf(p, 160, ...keep).motion.moves.map((m) => m.to);
  };
  assert.deepEqual(scaled(), [90, 60]);
  assert.deepEqual(scaled(new Set(), new Set(['tray'])), [90, 30]);
  assert.deepEqual(scaled(new Set(), new Set(['unpack'])), [90, 30], 'just sent by Claude');
});

test('a motion that changed since is left alone by a slower answer, named when undone, and not up to one piece', () => {
  const was = moving();
  applyLine(was, motion('unpack', { joint: 'lid', to: 90 }));
  const now = clone(was);
  const late = [motion('other', { joint: 'tray', to: 5 }), { remove: 'unpack' }];
  assert.deepEqual(stillWanted(late, was, now), late);
  assert.deepEqual(changedNames(was, now).motions, []);
  applyLine(now, motion('unpack', { joint: 'lid', to: 40 }));
  assert.deepEqual(stillWanted(late, was, now), []);
  assert.deepEqual(changedNames(was, now).motions, ['unpack']);
  assert.equal(changedNames(moving(), moving()).motions, undefined);
  for (const line of late) assert.match(lineForPiece(line, { steps: [], shared: [], group: 'lid' }, now, {}).reason, /of the whole part/);
});

test('a sentence that makes the whole part bigger or smaller gives the factor', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const p = { ...withParams({ l: size('Overall length', 100), d: size('Hole diameter', 6) }), name: 'Motor bracket', features: [{ id: 'base', type: 'extrude', label: 'Base plate' }, { id: 'hole', type: 'hole' }] };
  const factors = {
    'The whole thing is twice as big.': 2,
    'Okay, make it twice as big please': 2,
    'can you make this three times as large': 3,
    "no, it's one and a half times as big": 1.5,
    'make the motor bracket twice the size': 2,
    'I want it twice as big': 2,
    'make it half the size': 0.5,
    'the model should be half as big': 0.5,
    'make it 80 percent of its size': 0.8,
    'make it 10 percent bigger': 1.1,
    'make everything 20% smaller': 0.8,
    'make it smaller by 20 percent': 0.8,
    'reduce it by 20 percent': 0.8,
    'scale it by two': 2,
    'scale it by a factor of 1.5': 1.5,
    'could you scale the part by half': 0.5,
    'scale it to 50 percent': 0.5,
    'scale it down to 50 percent': 0.5,
    'scale it up by 10 percent': 1.1,
    'scale it down by two': 0.5,
    'double everything': 2,
    'halve the size of the part': 0.5,
    'double the size': 2,
    'Triple the size, please.': 3,
    'can you halve the size': 0.5,
    'double its size': 2,
    'double the overall size': 2,
    'double the overall size of the part': 2,
    'make it 10% bigger all round': 1.1,
    'make it 10% bigger, all around please': 1.1,
    'make it 20 percent smaller overall': 0.8,
    'make it twice as big all over': 2,
    'scale it by two in every direction': 2,
    'double the size in all directions': 2,
  };
  for (const [said, factor] of Object.entries(factors)) assert.equal(wholeFactor(said, p), factor, said);
  const not = [
    'make the hole twice as big', 'make the base plate 10 percent bigger', 'double the length', 'scale the hole by two', 'make it half the size of the hole',
    'twice as long', 'make it twice as long', 'make it 10 percent longer', 'the whole thing is 30 tall',
    'is it twice as big', 'make it twice as big?', 'should it be half the size', 'can you scale it by two?',
    'scale it', 'twice as big', '10 percent bigger',
    'make it 10 mm bigger', 'scale it to 50 mm', 'scale it by 10 percent', 'scale it to two', "it's 10 percent too big", 'make it two times bigger',
    'make it 100 percent smaller', 'scale it by one', 'scale it by zero', "don't make it twice as big", 'make it twice as big and the hole 5 mm',
    'double the size of the hole', 'double the size of the hole all round', 'make the hole 10% bigger all round', 'make it 2 times bigger', 'make it 2 times bigger all round',
    'double the size?', 'make it 10% bigger all round?', 'double the length overall', 'make it 10 mm bigger all round', 'double the hole size',
  ];
  for (const said of not) assert.equal(wholeFactor(said, p), null, said);
  assert.equal(wholeFactor('make the hole twice as big', { ...p, name: 'Hole' }), null, 'a step has the name of the part');
  assert.equal(wholeFactor('make it twice as big', { ...p, features: [] }), null, 'nothing is there to scale');
});

test('a rough word before the number gives the same factor for the whole part', () => {
  const p = { ...withParams({ l: { label: 'Overall length', value: 100, unit: 'mm', source: 'said' } }), features: [{ id: 'base', type: 'extrude', label: 'Base plate' }, { id: 'hole', type: 'hole' }] };
  const factors = {
    'make it # 10 percent bigger': 1.1,
    'make it smaller by # 20%': 0.8,
    'make it # twice as big': 2,
    'it should be # twice as big': 2,
    'make it # half the size': 0.5,
    'make it # 80 percent of its size': 0.8,
    'scale it by # 1.5': 1.5,
    'scale it by a factor of # 1.5': 1.5,
    'scale it down to # 50 percent': 0.5,
    'scale it up # 10 percent': 1.1,
  };
  const rough = ['about', 'around', 'roughly', 'maybe', 'like', ', like,', 'like about'];
  for (const [pattern, factor] of Object.entries(factors)) {
    for (const word of rough) assert.equal(wholeFactor(pattern.replace('#', word), p), factor, pattern.replace('#', word));
  }
  const not = [
    'make it about twice as big?', 'is it like twice as big', 'should it be about 10 percent bigger', 'it looks like twice as big', 'make it look like twice as big',
    'maybe make it twice as big', 'make the hole about twice as big', 'make it about 10 percent longer', 'make it about 10 mm bigger', 'scale it by about 10 percent', "don't make it like twice as big",
  ];
  for (const said of not) assert.equal(wholeFactor(said, p), null, said);

  const plain = wholeToSize('scale it to 200 mm long', p);
  for (const word of rough) assert.deepEqual(wholeToSize(`scale it to ${word} 200 mm long`, p), plain, word);
  for (const said of ['scale it to like 200 mm long?', 'scale the hole to like 200 mm long']) assert.equal(wholeToSize(said, p), null, said);
});

test('"double the size" names no piece, and the sentence before tells whether it was about just one', () => {
  for (const said of ['double the size', 'Okay, halve its size please', 'triple the size all round']) assert.equal(saysOnlySize(said), true, said);
  for (const said of ['double the overall size', 'double the size overall', 'double it', 'double the size of the part', 'make it twice as big']) assert.equal(saysOnlySize(said), false, said);

  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const step = (id, label, group) => ({ id, type: 'extrude', label, group });
  const p = { ...withParams({ l: size('Overall length', 100), t: size('Wall thickness', 2), d: size('Hole diameter', 6) }), features: [step('base', 'Base plate'), step('hole_1', 'Mounting hole', 'lid'), step('top', 'Lid', 'lid')] };
  for (const said of ['make the hole 8 mm', 'the holes look wrong', 'make the hole in the lid bigger', 'hide the lid', 'is the wall right?', 'the length is off']) assert.equal(aboutOne(said, p, p), true, said);
  for (const said of ['looks good', 'zoom in', 'make the lid and the base plate red', 'make the wall and the hole 4 mm', 'make it twice as big']) assert.equal(aboutOne(said, p, p), false, said);

  const now = (change) => {
    const part = clone(p);
    change(part);
    return part;
  };
  assert.equal(aboutOne('no, 4 mm', p, now((q) => (q.params.t.value = 4))), true, 'one size changed');
  assert.equal(aboutOne('a bit more', p, now((q) => (q.features[0].depth = 4))), true, 'one step changed');
  assert.equal(aboutOne('a bit more', p, now((q) => (q.params.t.value = q.params.d.value = 4))), false, 'two sizes changed');
  assert.equal(aboutOne('make it twice as big', p, now((q) => scaleWhole(q, 2))), false);
  for (const said of ['double the size', 'halve its size', 'make it twice as big']) assert.equal(aboutOne(said, p, now((q) => (q.params.d.value = 12))), true, `${said}, which Claude did to one size`);
  assert.equal(aboutOne('it is a box with a hole', { ...withParams({}), features: [] }, p), false, 'the first words about a part');
});

test('the whole part is made bigger or smaller without a number, by the same shares as a single size', () => {
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const p = { ...withParams({ l: size('Overall length', 100), d: size('Hole diameter', 6) }), name: 'Motor bracket', features: [{ id: 'base', type: 'extrude', label: 'Base plate' }, { id: 'lid', type: 'extrude' }, { id: 'hole', type: 'hole' }] };
  const sentences = {
    1.2: ['make it bigger', 'Okay, can you make it larger please', 'scale it up', 'the whole thing is too small', "it's too small", 'the model should be bigger', 'it needs to be bigger', 'make the motor bracket bigger', 'enlarge it'],
    1.1: ['make it a bit bigger', 'make it slightly larger', "it's a bit too small", 'scale it up a little', 'scale the part a bit up'],
    1.5: ['make it much bigger', "it's way too small", 'scale it up a lot'],
    0.8: ['make everything smaller', 'scale it down', 'it is too big', 'the part is too large', 'shrink the whole thing'],
    0.9: ['make it a bit smaller', 'it is a little too big', 'scale it down a bit', 'shrink it a little bit'],
  };
  for (const [factor, all] of Object.entries(sentences)) for (const said of all) assert.equal(wholeFactor(said, p), Number(factor), said);
  for (const [whole, one] of [['make it bigger', 'make it longer'], ['make it a bit smaller', 'make it a bit shorter'], ['it is too big', 'it is too long']]) {
    assert.equal(wholeFactor(whole, p), quickEdits(one, p)[0].value / 100, `${whole}, as ${one}`);
  }

  const not = [
    'make the lid bigger', 'make the lid a bit smaller', 'the hole is too small', 'scale the lid up', 'shrink the hole', 'make the base plate bigger',
    'is it too big?', 'is it too big', 'it is too big?', 'make it bigger?', 'should it be bigger', 'it is not too big', "don't make it bigger",
    'make it longer', 'it is too long', 'it is too high', 'make it more', 'make it even bigger', 'it is bigger', 'bigger', 'I want a bigger motor bracket',
    'make it bigger at the bottom', 'make it bigger and the hole smaller', 'make it bigger than the lid', 'it is too big for the box', 'make it bigger again', 'make it smaller instead',
  ];
  for (const said of not) assert.equal(wholeFactor(said, p), null, said);
  assert.equal(wholeFactor('make it bigger', { ...p, features: [] }), null, 'nothing is there to scale');
  assert.equal(wholeFactor('make the lid bigger', { ...p, name: 'Lid' }), null, 'a step has the name of the part');
});

test('one overall size with the wish to keep the shape gives the factor for the whole part', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const params = { l: size('Overall length', 100), w: size('Overall width', 40), t: size('Wall thickness', 4), lid: size('Lid length', 60) };
  const p = { ...withParams(params), name: 'Motor bracket', features: [{ id: 'base', type: 'extrude' }, { id: 'lid', type: 'extrude' }] };
  const read = (said, part = p, unit = 'mm') => {
    const { factor, line } = wholeToSize(said, part, unit) ?? {};
    return line ? [factor, line.param, line.value, line.unit, line.source] : null;
  };
  const long = [2, 'l', 200, 'mm', 'said'];
  const sentences = {
    'make it 200 mm long and keep the proportions': long,
    'Make the length 200, but keep the proportions.': long,
    'scale it to 200 mm long': long,
    'scale it so it is 200 long': long,
    "Scale it up so that it's 200 mm long, please": long,
    'scale it so the length is 200': long,
    'scale it to a width of 80': [2, 'w', 80, 'mm', 'said'],
    'scale the motor bracket down to 20 mm wide': [0.5, 'w', 20, 'mm', 'said'],
    'can you make the whole thing 200 long with the same proportions': long,
    'keep the proportions and make it 200 long': long,
    'reduce the overall length to 50 and keep everything in proportion': [0.5, 'l', 50, 'mm', 'said'],
    'set the length of the part to 20 cm while keeping the proportions the same': [2, 'l', 20, 'cm', 'said'],
    'make it 150, no, 200 mm long and keep the proportions': long,
    'make it 8 inches long and keep the proportions': [2.032, 'l', 8, 'in', 'said'],
    'scale it to 5 in long': [1.27, 'l', 5, 'in', 'said'],
  };
  for (const [said, want] of Object.entries(sentences)) assert.deepEqual(read(said), want, said);
  assert.deepEqual(read('scale it so it is 8 long', p, 'in'), [2.032, 'l', 8, 'in', 'said'], 'a bare number is in the unit of the page');
  const box = { ...p, name: 'Storage box', params: { l: size('Box length', 4, 'in'), lid: params.lid } };
  assert.deepEqual(read('scale it to 8 inches long', box), [2, 'l', 8, 'in', 'said']);

  const not = [
    'make it 200 long', 'make the length 200', 'scale the length to 200', 'the whole thing is 200 long', // only that size
    'make it 200 long and 80 wide and keep the proportions', 'scale it to 200 by 80', 'make it 200 long, keep the proportions and make the wall 5 mm', // two sizes
    'make the lid 200 long and keep the proportions', 'scale the lid to 200 mm long', 'make the lid length 200 and keep the proportions', 'make it 200 long and keep the proportions of the lid',
    'make it 200 long and keep the proportions?', 'can you scale it to 200 mm long?', 'should it be 200 long and keep the proportions', 'is it 200 long with the same proportions',
    'make it 200 mm high and keep the proportions', 'scale it to 20 thick', // not known
    "make it 200 long but don't keep the proportions", 'make it 200 long without keeping the proportions', "don't scale it to 200 mm long",
    'scale it to 200 mm', 'make it 200 and keep the proportions', 'keep the proportions', 'scale it to 200 degrees wide', 'scale it to 0 mm long', 'make the length half and keep the proportions',
    'scale it to 100 mm long', 'scale it up to 50 mm long', 'shrink it to 200 mm long and keep the proportions', 'make it 10 mm longer and keep the proportions',
  ];
  for (const said of not) assert.equal(wholeToSize(said, p), null, said);
  const two = { ...p, params: { ...params, total: size('Total length', 120) } };
  assert.equal(wholeToSize('scale it to 200 mm long', two), null, 'two overall lengths');
  assert.equal(wholeToSize('scale it to 200 mm long', { ...p, features: [] }), null, 'nothing is there to scale');
  assert.deepEqual(quickEdits('make it 200 long', p).map((l) => [l.param, l.value]), [['l', 200]]);
});

test('the size that was said is just that after scaling, and the rest goes along', () => {
  const size = (label, value, unit, source) => ({ label, value, unit, source });
  const p = { ...withParams({ l: { ...size('Overall length', 70, 'mm', 'typed'), conflict: { value: 71, unit: 'mm', source: 'ruler' } }, t: size('Wall thickness', 3, 'mm', 'said'), a: size('Tilt angle', 30, 'deg', 'said'), n: size('Hole count', 4, '', 'said') }), features: [{ id: 'base', type: 'extrude', depth: 7, shape: { kind: 'rect', w: 'l', h: 'l/2-7' } }] };
  const found = wholeToSize('scale it to 8 inches long', p);
  scaleWhole(p, found.factor, found.line);
  assert.deepEqual(p.params.l, size('Overall length', 8, 'in', 'said'));
  assert.deepEqual([p.params.t.value, p.params.a.value, p.params.n.value], [8.708571, 30, 4]);
  assert.equal(p.features[0].depth, 20.32);
  assert.ok(Math.abs(evaluate(p.features[0].shape.h, scopeOf(p)) - 81.28) < 1e-4);
  assert.equal(wholeSizedSaid(found), 'The overall length is now 8 in, and everything else grew with it.');
  assert.equal(wholeSizedSaid({ ...found, factor: 0.5 }), 'The overall length is now 8 in, and everything else shrank with it.');
});

test('what was done to the whole part is said', () => {
  const said = { 2: 'twice as big', 0.5: 'half as big', 3: '3 times as big', 1.1: '10 percent bigger', 0.8: '20 percent smaller' };
  for (const [factor, how] of Object.entries(said)) assert.equal(factorSaid(Number(factor)), `Everything is ${how}.`);
});

test('the whole part is scaled, whatever the source of its sizes, but no angle or count', () => {
  const size = (value, unit, source) => ({ label: 'x', value, unit, source });
  const p = {
    ...tied(),
    params: { length: { ...size(80, 'mm', 'said'), conflict: { value: 78, unit: 'mm', source: 'ruler' } }, hole: size(0.375, 'in', 'ruler'), pin_x: size(9, 'cm', 'guess'), lid: size(30, 'deg', 'typed'), holes: size(4, '', 'said') },
    motion: { id: 'go', moves: [{ joint: 'turn', to: 90, s: 1 }, { joint: 'push', to: 40, s: 1 }] },
  };
  p.joints[2].now = 12;
  const at = ['20*(holes-1)', 'length/2-7', 'length+5*holes', '3/8*in', '10*sin(lid)', 'length*hole/10', 'length*0.4', 'max(hole, 4)'];
  p.features = [{ id: 'coil', type: 'spring', to: 'lid', turns: 'holes', d: 'hole', at }, { id: 'bore', type: 'hole', depth: 'through', thread: 'M6', d: 5 }];
  const was = clone(p);
  assert.deepEqual(scaleWhole(p, 0.5), ['length', 'hole', 'pin_x']);
  assert.deepEqual(p.params, { length: { ...size(40, 'mm', 'said'), conflict: { value: 39, unit: 'mm', source: 'ruler' } }, hole: size(0.1875, 'in', 'ruler'), pin_x: size(4.5, 'cm', 'guess'), lid: was.params.lid, holes: was.params.holes });
  const { at: places, ...coil } = p.features[0];
  assert.deepEqual(coil, { id: 'coil', type: 'spring', to: 'lid', turns: 'holes', d: 'hole' });
  assert.deepEqual(p.features[1], { id: 'bore', type: 'hole', depth: 'through', thread: 'M6', d: 2.5 });
  assert.deepEqual([places[1], places[6]], ['length/2-3.5', 'length*0.4']);
  const scope = (part, holes) => Object.fromEntries(Object.entries(part.params).map(([name, { value, unit }]) => [name, name === 'holes' ? holes : value * ({ in: 25.4, cm: 10 }[unit] ?? 1)]));
  for (const holes of [4, 7]) at.forEach((expr, i) => assert.ok(Math.abs(evaluate(places[i], scope(p, holes)) - evaluate(expr, scope(was, holes)) / 2) < 1e-5, `${expr} became ${places[i]}`));
  assert.deepEqual(p.joints[0], was.joints[0]);
  assert.deepEqual(p.joints[1].at, [10, 0, 0]);
  assert.deepEqual([p.joints[2].min, p.joints[2].max, p.joints[2].now], [-50, 50, 6]);
  assert.deepEqual(p.motion.moves.map((m) => m.to), [90, 20]);
  assert.deepEqual(p.ties[0].at, [45, 0, 0]);
  assert.ok(Math.abs(p.ties[1].ratio - was.ties[1].ratio / 2) < 1e-8);
});

test('saying that a guessed size is right confirms it with the value it has', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Width', 1.5, 'in'), t: size('Wall thickness', 3), h: size('Height', 30, 'mm', 'said'), d: size('Hole diameter', 6), e: size('Hole depth', 9), n: size('Number of ribs', 4, '') });
  const cases = {
    'the wall thickness is right': ['t'],
    'The length is correct.': ['l'],
    'yes, the wall is right': ['t'],
    'Okay, yeah, the thickness of the wall is exactly right': ['t'],
    'the length and the width are right': ['l', 'w'],
    'Both the length and the width are correct': ['l', 'w'],
    'the length, the width, and the wall are right': ['l', 'w', 't'],
    'the length and the height are right': ['l'], // the height is known
    'the hole depth is right': ['e'],
    'the number of ribs is right': ['n'],
  };
  for (const [said, names] of Object.entries(cases)) {
    const lines = names.map((param) => ({ param, value: p.params[param].value, unit: p.params[param].unit, source: 'said', label: p.params[param].label }));
    assert.deepEqual(guessesConfirmed(said, p), lines, said);
    assert.equal(quickEdits(said, p), null, said);
  }

  const toClaude = [
    'is the length right?', 'is the length right', 'the length is right?', 'the length is not right', "the length isn't right", 'not the length is right',
    'the hole is on the right', 'the wall is to the right', 'the wall is right now', 'the wall is right of the hole',
    'the length is right but the width is off', 'the length is right and the width is off', 'the length is wrong, the width is right', 'the wall is right, make it longer',
    'yes', "that's right", 'that is right', 'yes, that is correct', 'it is right', 'both are right', 'everything is right', 'right',
    'the height is right', // no guess
    'the lid is right', 'the length and the lid are right', // no such size
    'the hole is right', 'the length and the hole are right', // its diameter or its depth
    'if the length is right', 'the length should be right', 'I think the length is right', 'the length is about right',
  ];
  for (const said of toClaude) assert.equal(guessesConfirmed(said, p), null, said);
  const two = withParams({ a: size('Arm length', 50), b: size('Arm length', 60), c: size('Wall thickness', 3), d: size('Inner wall thickness', 2) });
  for (const said of ['the arm length is right', 'the length is right', 'the wall is right', 'the walls are right']) assert.equal(guessesConfirmed(said, two), null, `${said}: two sizes fit`);
  assert.equal(guessesConfirmed('the wall thickness is right', two)[0].param, 'c', 'the label itself');

  assert.deepEqual(applySizes(p, guessesConfirmed('the length is right', p), 160), [], 'the other guesses keep their size');
  assert.deepEqual(p.params.l, size('Overall length', 160, 'mm', 'said'));
  assert.equal(p.params.w.source, 'guess');
});

test('holding on to a size makes a guess a size they gave', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const sizes = { w: size('Width', 80), l: size('Overall length', 6.299, 'in'), t: size('Wall thickness', 3), d: size('Hole diameter', 6), e: size('Hole depth', 9), a: size('Tilt angle', 45, 'deg'), n: size('Number of ribs', 4, '') };
  const p = withParams(sizes);
  const held = (param, value = sizes[param].value, unit = sizes[param].unit) => [{ param, value, unit, source: 'said', label: sizes[param].label }];
  const cases = {
    w: [
      'keep the width at 80 mm', 'leave the width at 80', 'the width stays 80', 'the width should stay 80 mm', 'Keep the width at 80, please.', 'can you keep the width at 80?', 'make sure the width stays 80',
      'I want to keep the width at 80', 'no, keep the width at about 80', 'keep it 80 mm wide', 'keep the width as it is', 'the width stays the same', 'leave the width the way it is', 'leave the width alone',
    ],
    l: ['the length stays as it is', 'keep the total length as it is'],
    t: ['leave the wall at 3', "let's keep the wall 3 mm thick", 'leave the wall thickness as it is'],
    d: ['keep the hole at 6'],
    e: ['keep the hole depth as it is'],
    a: ['keep the tilt at 45 degrees', 'keep the tilt angle as it is'],
    n: ['keep the number of ribs as it is'],
  };
  for (const [name, all] of Object.entries(cases)) for (const said of all) assert.deepEqual(quickEdits(said, p), held(name), said);
  assert.deepEqual(quickEdits('keep the width at 90', p), held('w', 90));
  assert.deepEqual(quickEdits('keep the width at 80, no, 90', p), held('w', 90));

  const toClaude = [
    'keep the width at 80 but make it taller', 'keep the width as it is but make it taller', 'keep the width at 80 and the wall at 3', 'keep the width at 80 or less', 'keep the width under 80', 'keep the width at least 80',
    'keep the width at half', 'keep the width at 80 percent', 'keep the width at 80 degrees', 'keep the wall 3 mm thicker', 'keep the holes 20 mm apart', 'keep a wall at 3',
    'keep the width at 80?', 'does the width stay 80', 'if the width stays 80', 'the width should not stay 80', "don't keep the width at 80",
    'keep my width', 'keep mine', 'keep it as it is', 'keep the width as it was', 'keep the width the same as the length',
    'keep the height at 80', 'keep the height as it is', // no such size
    'leave the hole as it is', 'leave the wall as it is', // the thing itself, not a size of it
  ];
  for (const said of toClaude) assert.equal(quickEdits(said, p), null, said);
  const two = withParams({ a: size('Left arm length', 50), b: size('Right arm length', 60) });
  for (const said of ['keep the arm length at 50', 'keep the arm length as it is', 'the arm length stays 60']) assert.equal(quickEdits(said, two), null, `${said}: two sizes fit`);

  assert.deepEqual(applySizes(p, quickEdits('keep the width at 80', p), 160), [], 'the other guesses keep their size');
  assert.deepEqual(p.params.w, size('Width', 80, 'mm', 'said'));
  assert.equal(p.params.t.source, 'guess');

  const open = withParams({ w: { ...size('Width', 60, 'mm', 'said'), conflict: { value: 62, unit: 'mm', source: 'ruler' } } });
  assert.deepEqual(rulerSettled('keep my width', open), { use: false, names: ['w'] });
  assert.equal(quickEdits('keep my width', open), null);
});

test('saying that all the sizes are right confirms every guess', () => {
  const size = (label, value, unit = 'mm', source = 'guess') => ({ label, value, unit, source });
  const p = withParams({ l: size('Overall length', 160), w: size('Width', 1.5, 'in'), h: size('Height', 30, 'mm', 'said'), n: size('Number of ribs', 4, '') });
  const all = ['l', 'w', 'n'].map((param) => ({ param, value: p.params[param].value, unit: p.params[param].unit, source: 'said', label: p.params[param].label }));
  const every = [
    'all the sizes are right', 'All sizes are correct.', 'the sizes are all correct', 'the guesses are right', 'all the guesses are correct', 'the measurements are all right',
    'yes, all of the dimensions are exactly right', 'okay, its sizes are right', 'every size is right', 'all the guessed sizes are right',
  ];
  for (const said of every) {
    assert.deepEqual(guessesConfirmed(said, p), all, said);
    assert.equal(quickEdits(said, p), null, said);
  }
  const toClaude = [
    'all the sizes are right except the wall', 'all the sizes are right, except the width', 'except for the width, all the sizes are right', 'all the sizes but the width are right', 'all the other sizes are right',
    'all the sizes are right?', 'are all the sizes right', 'not all the sizes are right', 'the sizes are not all right', 'all the sizes are right but make it longer', 'both the sizes are right',
    'looks good', 'everything is right', 'they are all right', 'all right', 'all of it is right', 'my sizes are right',
  ];
  for (const said of toClaude) assert.equal(guessesConfirmed(said, p), null, said);

  const named = withParams({ r: size('Ring size', 20), s: size('Size', 9), d: size('Dimensions', 5), w: size('Width', 40) });
  const confirmed = (said) => guessesConfirmed(said, named)?.map((l) => l.param);
  assert.deepEqual(confirmed('the ring size is right'), ['r']);
  assert.deepEqual(confirmed('the size is right'), ['s']);
  assert.deepEqual(confirmed('the dimensions are right'), ['d']);
  assert.deepEqual(confirmed('the sizes are right'), ['r', 's', 'd', 'w']);

  assert.deepEqual(applySizes(p, guessesConfirmed('all the sizes are right', p), 160), [], 'nothing is scaled');
  assert.deepEqual(p.params.w, size('Width', 1.5, 'in', 'said'));
  assert.equal(guessesConfirmed('all the sizes are right', p), null, 'no guess is left');
});

test('a saved file keeps the letters and digits of every language in its name', () => {
  const names = {
    'Shelf bracket': 'shelf-bracket.stl',
    'Ständer': 'ständer.stl',
    'Sta\u0308nder': 'st\u00e4nder.stl',
    'Café cup': 'café-cup.stl',
    'Ø 12 Rør': 'ø-12-rør.stl',
    'Держатель полки': 'держатель-полки.stl',
    '书架支架 2': '书架支架-2.stl',
    'हिन्दी': 'हिन्दी.stl',
    'a/b:c': 'a-b-c.stl',
    'a\\b*c?d"e<f>g|h': 'a-b-c-d-e-f-g-h.stl',
    ' -- (Lid) -- ': 'lid.stl',
    '../..': 'part.stl',
    '❤️': 'part.stl',
    '': 'part.stl',
  };
  for (const [name, file] of Object.entries(names)) assert.equal(fileName({ name }, 'stl'), file, name);
  assert.equal(fileName(undefined, 'step'), 'part.step');
});

test('"use the ruler" and "keep mine" find the open sizes by any name', () => {
  const size = (label, open = true) => ({ label, value: 60, unit: 'mm', source: 'said', ...(open && { conflict: { value: 62, unit: 'mm', source: 'ruler' } }) });
  const settled = (params) => (words) => {
    const found = rulerSettled(words, withParams(params));
    return found && [found.use, ...found.names].join(' ');
  };
  const two = settled({ w: size('Overall width'), t: size('Wall thickness'), hole: size('Hole diameter', false) });
  assert.equal(two('use the ruler'), 'true w t');
  assert.equal(two('keep my size'), 'false w t');
  for (const words of ['use the ruler for the width', 'take the ruler size for the overall width', 'the ruler is right about the width']) assert.equal(two(words), 'true w', words);
  for (const words of ['keep my wall thickness', 'keep my wall', 'my wall thickness is right', 'keep mine for the wall', 'ignore the ruler for the wall']) assert.equal(two(words), 'false t', words);
  for (const words of ['keep my hole diameter', 'keep my distance', 'keep my wall at 5', 'use the ruler for it', 'use a ruler']) assert.equal(two(words), null, words);

  const slots = settled({ a: size('Left slot width'), b: size('Right slot width'), c: size('Tile size') });
  assert.equal(slots('keep my slot width'), 'false a b');
  assert.equal(slots('keep my left slot width'), 'false a');
  assert.equal(slots('keep my tile size'), 'false c');

  const slot = { slot: size('Slot width') };
  assert.equal(settled(slot)('keep my width'), 'false slot');
  assert.equal(settled({ ...slot, w: size('Overall width', false) })('keep my width'), null, 'the overall width is not open');
  assert.equal(settled({ w: size('Width', false) })('use the ruler'), null);
});

test('stand-ins that the full answer did not send again go, with the guesses only they used', () => {
  const p = emptyPart();
  const box = (id, w) => applyLine(p, { feature: { id, type: 'extrude', depth: 5, shape: { kind: 'rect', w, h: 10 } } });
  for (const [param, source] of [['w', 'guess'], ['rib_w', 'guess'], ['told', 'said'], ['old_w', 'guess'], ['spare', 'guess']]) applyLine(p, { param, value: 20, source });
  box('body', 'w');
  box('new_1', 'w');
  box('new_1_2', 'rib_w+w');
  box('new_1_3', 'told');
  box('new_10', 4);
  const all = clone(p);
  assert.deepEqual(dropStandIns(p, 'new_1', new Set(['new_1']), ['old_w']), ['new_1_2', 'new_1_3']);
  assert.deepEqual(p.features.map((f) => f.id), ['body', 'new_1', 'new_10']);
  assert.deepEqual(Object.keys(p.params), ['w', 'told', 'spare']);
  assert.deepEqual(dropStandIns(all, 'new_2'), []);
  assert.equal(all.features.length, 5);
});

test('a question about one known size or count finds it by name', () => {
  const size = (label, unit = 'mm') => ({ label, value: 4, unit, source: 'said' });
  const asks = (params) => (words) => sizeAsked(plainWords(words), withParams(params));
  const p = asks({
    len: size('Overall length'), t: size('Wall thickness'), d: size('Hole diameter'), w: size('Slot width'), sd: size('Slot depth'),
    h: size('Shelf height', 'in'), tilt: size('Tilt angle', 'deg'), gap: size('Distance between the pegs'), n: size('Rib count', ''), teeth: size('Number of teeth', ''),
  });
  const cases = {
    t: ['How thick is the wall?', 'how thick are the walls', 'what is the wall thickness', 'What’s the wall thickness, please?', "what's the wall's thickness", 'what is the thickness of the wall', 'what size is the wall', 'what does the wall measure'],
    d: ['what size is the hole', "what's the size of the hole", 'how wide is the hole', 'how big are the holes', 'what is the hole diameter'],
    w: ['how wide is the slot', 'what is the slot width'],
    sd: ['how deep is the slot', 'what does the slot depth measure'],
    h: ['how high is the shelf', 'how tall is the shelf'],
    len: ['what is the overall length', 'what is the length'],
    tilt: ['what is the tilt angle'],
    gap: ['what is the distance between the pegs'],
    n: ['how many ribs are there', 'So how many ribs are there?', 'what is the rib count'],
    teeth: ['how many teeth are there', 'what is the number of teeth'],
  };
  for (const [name, said] of Object.entries(cases)) for (const words of said) assert.equal(p(words), name, words);
  for (const words of [
    'how thick should the wall be', 'what is the wall for', 'what is the wall', 'what is the wall made of', 'how thick is the lid', 'how deep is the wall',
    'what size is the slot', 'what size should the hole be', 'how many holes are there', 'how many ribs should there be', 'how many ribs are there on the left',
    'how thick is the wall and make it 4 mm', 'how thick is the wall, make it thicker', 'is the wall 3 mm', 'the wall thickness is 4 mm', 'make the wall thicker',
    'how long is it', 'how long is the part', 'how big is the whole thing', 'what is the', '',
  ]) assert.equal(p(words), null, words);

  const two = asks({ d: size('Hole diameter'), l: size('Large hole diameter'), a: size('Left rib count', ''), b: size('Rib count', '') });
  for (const words of ['how wide is the hole', 'what size is the hole', 'how many ribs are there']) assert.equal(two(words), null, words);
  assert.equal(two('what is the hole diameter'), 'd');
  assert.equal(two('how wide is the large hole'), 'l');
  assert.equal(two('how many left ribs are there'), 'a');
});

test('a question about a size that a step holds as a plain number finds the step and the number', () => {
  const partOf = (features, params = {}) => ({ ...withParams(params), features });
  const asks = (part) => (words) => {
    const found = plainSizeAsked(plainWords(words), part);
    return found && `${found.step.id} ${found.label} ${found.value}${found.unit}`;
  };
  const size = { label: 'Base diameter', value: 100, unit: 'mm', source: 'guess' };
  const arm = asks(partOf([
    { id: 'base', type: 'cylinder', d: 'base_d', h: 50 },
    { id: 'feet', type: 'cylinder', at: [58, 0, 0], d: 18, h: 5, repeat: { circle: { count: 4, angle: 360 } } },
    { id: 'pin', type: 'cylinder', axis: '-Y', d: 7.6, h: 6 },
    { id: 'base_window', type: 'extrude', op: 'cut', depth: 'base_d', shape: { kind: 'rect', w: 41, h: 20.5 } },
    { id: 'table_holes', type: 'hole', axis: '-Z', at: [58, 0, 5], d: 4.5, depth: 'through' },
    { id: 'horn_screws', type: 'hole', axis: '-Z', d: 2.5, depth: 4 },
  ], { base_d: size }));
  const box = asks(partOf([
    { id: 'tray', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 80, h: 60, r: 4 }, hollow: { t: 2, open: ['+Z'] } },
    { id: 'coin', label: 'Coin pocket', type: 'cylinder', op: 'cut', d: 24, h: 3 },
    { id: 'hole', type: 'hole', d: 6, depth: 10 },
    { id: 'large_hole', type: 'hole', d: 12, depth: 10 },
    { id: 'spout', type: 'cylinder', d: 20, d2: 10, h: 15 },
    { id: 'edges', type: 'fillet', r: 1.5 },
    { id: 'lip', type: 'cylinder', d: 30, h: 2, off: true },
    { id: 'pinion', type: 'gear', teeth: 24, module: 2, h: 8, bore: 6 },
  ]));
  const cases = [
    [arm, 'feet height 5mm', ['How tall are the feet?', 'how high are the feet', 'tell me how tall the feet are', 'what is the height of the feet', 'what is the foot height', "what's the feet's height", 'how tall are the feet in inches']],
    [arm, 'feet diameter 18mm', ['how wide are the feet', 'what is the diameter of the feet', 'tell me the feet diameter']],
    [arm, 'table_holes diameter 4.5mm', ['how big are the table holes', 'how big is the table hole', 'what size are the table holes', 'how wide are the table holes']],
    [arm, 'horn_screws depth 4mm', ['how deep are the horn screws']],
    [arm, 'base height 50mm', ['how tall is the base']],
    [arm, 'pin height 6mm', ['what is the height of the pin']],
    [box, 'coin height 3mm', ['how deep is the coin pocket']],
    [box, 'tray wall thickness 2mm', ['what is the wall thickness of the tray', 'how thick is the tray']],
    [box, 'tray corner radius 4mm', ['what is the corner radius of the tray']],
    [box, 'large_hole diameter 12mm', ['how big is the large hole']],
    [box, 'edges radius 1.5mm', ['how big are the edges']],
    [box, 'pinion number of teeth 24', ['what is the number of teeth of the pinion']],
  ];
  for (const [ask, found, said] of cases) for (const words of said) assert.equal(ask(words), found, words);
  for (const words of [
    'how big are the feet', 'how wide is the base', 'how big is the base', 'how deep are the table holes', 'how big are the holes', 'how tall is the pin', 'how thick are the feet', 'how tall should the feet be',
    'how tall are the feet and make them 8 mm', 'what are the feet', 'what is the color of the feet', 'make the feet taller', 'how tall is it', '',
  ]) assert.equal(arm(words), null, words);
  for (const words of ['how big is the hole', 'how deep is the hole', 'how big is the coin pocket', 'how wide is the spout', 'how tall is the lip', 'how big is the tray', 'how big is the pinion']) assert.equal(box(words), null, words);
});

test('things that no size counts are counted from the copies their step makes', () => {
  const body = { id: 'body', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 200, h: 100 } };
  const asks = (params, ...features) => (words) => copiesAsked(plainWords(words), { ...withParams(params), features: [body, ...features] });
  const count = (words, ...features) => asks({}, ...features)(words)?.count ?? null;
  const circle = (n, more) => ({ circle: { count: n, axis: 'Z', center: [0, 0, 0], ...more } });
  const feet = { id: 'feet', type: 'cylinder', at: [58, 0, 0], d: 18, h: 5, repeat: circle(4, { angle: 360 }) };
  const ribs = { id: 'lid_ribs', type: 'extrude', at: [0, 10, 5], depth: 8, shape: { kind: 'rect', w: 2, h: 40 }, repeat: { linear: { count: 'n+1', step: [12, 0, 0], centered: true } } };
  const holes = { id: 'm4', label: 'Mounting holes', type: 'hole', d: 4, depth: 'through', at: [[-90, -40, 5], [90, -40, 5], [90, 40, 5], [-90, 40, 5]] };
  const vents = { id: 'vents', type: 'extrude', op: 'cut', at: [0, 0, 0], depth: 5, shape: { kind: 'slot', len: 20, w: 3 }, repeat: [{ linear: { count: 5, step: [6, 0, 0] } }, { linear: { count: 3, step: [0, 30, 0] } }] };
  const all = asks({ n: { label: 'Gaps', value: 6, unit: '', source: 'said' } }, feet, ribs, holes, vents);

  for (const words of ['How many feet are there?', 'how many feet does it have', 'how many feet are there right now']) assert.deepEqual(all(words), { name: 'feet', count: 4 }, words);
  assert.equal(all('how many ribs are there').count, 7);
  assert.equal(all('how many vents does it have').count, 15);
  for (const words of ['how many holes are there', 'how many mounting holes does it have']) assert.equal(all(words).count, 4, words);
  assert.equal(count('how many pegs are there', { ...feet, id: 'peg', at: [[20, 10, 0], [30, 10, 0]], repeat: [{ mirror: 'X' }, { mirror: 'Y' }] }), 8);
  for (const words of ['how many lids are there', 'how many feet should there be', 'how many knobs are there', 'how many feet are there and add one', 'how many left feet are there', 'how many foot are there']) assert.equal(all(words), null, words);

  // Other steps may be meant too.
  const ask = 'how many holes are there';
  assert.equal(count(ask, holes, { ...holes, id: 'cable_hole', label: undefined, at: [0, 0, 5] }), null);
  assert.equal(count(ask, holes, { id: 'bore', type: 'cylinder', op: 'cut', d: 20, h: 5 }), null, 'a round cut is a hole by any name');
  assert.equal(count(ask, holes, { ...body, id: 'flange', shape: { ...body.shape, holes: [{ kind: 'circle', d: 5 }] } }), null);
  assert.equal(count('how many mounting holes are there', holes, { ...holes, id: 'cable_hole', label: undefined }), 4);
  assert.equal(count('how many feet are there', feet, { ...feet, id: 'foot_left', repeat: undefined }), null);
  assert.equal(count('how many feet are there', { ...feet, group: 'base' }, { id: 'twin', type: 'copy', of: 'base', group: 'twin', mirror: 'X' }), null);
  assert.equal(count('how many feet are there', feet, { id: 'feet_edges', type: 'fillet', r: 1 }), 4);

  // A step that is switched off does not count.
  assert.equal(count('how many feet are there', { ...feet, off: true }), null);
  assert.equal(count(ask, holes, { ...holes, id: 'cable_hole', off: true }), 4);

  // The count is not sure.
  assert.equal(count('how many feet are there', { ...feet, repeat: undefined }), null, 'one solid');
  assert.equal(count('how many feet are there', { ...feet, repeat: circle('missing') }), null);
  assert.equal(count('how many feet are there', { ...feet, repeat: [circle(4), { mirror: 'X' }] }), null, 'the copies fall together');
  assert.equal(count(ask, { ...holes, at: [0, 0, 5], repeat: { mirror: 'Z' } }), null, 'the same holes from below');
  assert.equal(count('how many feet are there', { ...feet, shape: { kind: 'rect', w: 5, h: 5, also: [{ kind: 'circle', d: 5 }] } }), null);

  const counted = withParams({ n: { label: 'Rib count', value: 6, unit: '', source: 'said' } });
  assert.equal(sizeAsked('how many ribs does it have', counted), 'n');
  assert.equal(copiesAsked('how many ribs does it have', { ...counted, features: [ribs] }), null, 'the size answers');
});

test('a size is also found when someone says "tell me" or asks what was made', () => {
  const size = (label, unit = 'mm') => ({ label, value: 4, unit, source: 'guess' });
  const asks = (params) => (words) => sizeAsked(plainWords(words), withParams(params));
  const p = asks({ t: size('Wall thickness'), d: size('Hole diameter'), w: size('Slot width'), h: size('Shelf height'), l: size('Handle length'), s: size('Hole spacing') });
  const cases = {
    t: ['Tell me the wall thickness.', 'can you tell me the wall thickness', "tell me the wall's thickness", 'tell me the thickness of the wall', 'tell me how thick the wall is', 'tell me how thick the walls are', 'How thick did you make the wall?', 'tell me how thick you made the wall'],
    d: ['tell me the hole diameter', 'tell me how big the hole is', 'how big did you make the holes'],
    w: ['tell me the slot width', 'tell me how wide the slot is', 'how wide did you make the slot'],
    h: ['tell me how tall the shelf is', 'how tall did you make the shelf'],
    l: ['tell me how long the handle is', 'how long did you make the handle'],
    s: ['tell me how far apart the holes are', 'tell me the distance between the holes'],
  };
  for (const [name, said] of Object.entries(cases)) for (const words of said) assert.equal(p(words), name, words);
  for (const words of [
    'tell me about the wall', 'tell me the wall', 'tell me how the wall is', 'tell me how thick the wall should be', 'tell me how thick the lid is', 'tell me the wall thickness and make it 4 mm',
    'tell me why the wall is thick', 'how did you make the wall', 'why did you make the wall thick', 'how thick did you make the lid', 'how thick did you make it', 'how thick did you make the wall and the lid',
  ]) assert.equal(p(words), null, words);

  const two = asks({ a: size('Left wall thickness'), b: size('Right wall thickness') });
  for (const words of ['tell me the wall thickness', 'tell me how thick the wall is', 'how thick did you make the wall']) assert.equal(two(words), null, words);
  assert.equal(two('how thick did you make the left wall'), 'a');
});

test('a question about how far a piece goes finds its joint and says its ends', () => {
  const p = emptyPart();
  const lines = [{ param: 'reach', value: 80, unit: 'mm', label: 'Drawer reach', source: 'said' }];
  for (const group of ['lid', 'drawer', 'crank', 'gear', 'left_door', 'right_door', 'flap']) lines.push({ feature: { id: `${group}_body`, group, type: 'cylinder', d: 5, h: 5 } });
  const hinge = (group, min, max) => ({ joint: { id: `${group}_hinge`, group, axis: '+X', at: [0, 0, 0], min, max } });
  lines.push(
    hinge('lid', 0, 110), { joint: { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 'reach/2' } }, hinge('crank', -360, 360), hinge('gear', -360, 360),
    hinge('left_door', 0, 90), hinge('right_door', -360, 360), hinge('flap', -45, 30),
    { tie: { id: 'mesh', joints: ['crank_hinge', 'gear_hinge'], ratio: 0.5 } }, { tie: { id: 'doors', joints: ['left_door_hinge', 'right_door_hinge'], ratio: -1 } },
  );
  for (const line of lines) assert.ok(applyLine(p, line), JSON.stringify(line));
  p.joints[0].now = 45;
  const before = clone(p);
  const told = (words, unit = 'mm') => {
    const asked = howFarAsked(plainWords(words), p);
    return asked && howFarSaid(asked, p, unit);
  };
  for (const words of ['How far does the lid open?', 'how far can the lid open', 'how far is the lid open now', 'how far does the lid swing open']) assert.equal(told(words), 'The lid opens to 110 degrees. It is at 45 now.', words);
  for (const words of ['how far does the drawer slide out', 'how far can the drawer come out', 'how far is the drawer out']) assert.equal(told(words), 'The drawer slides out to 40 mm. It is at 0 mm now.', words);
  assert.equal(told('how far does the drawer open', 'in'), 'The drawer opens to 1.575 in. It is at 0 in now.');
  assert.equal(told('how far does the crank turn'), 'The crank goes all the way round. It is at 0 degrees now.');
  assert.equal(told('how far does the gear turn'), 'The gear moves along with another piece. It is at 0 degrees now.');
  assert.equal(told('how far does the flap move'), 'The flap goes from -45 to 30 degrees. It is at 0 now.');
  for (const words of ['How far does the flap bend?', 'how far can the flap bend', 'how far is the flap bent now']) assert.equal(told(words), 'The flap bends from -45 to 30 degrees. It is at 0 now.', words);
  assert.equal(told('how far does the lid bend'), 'The lid bends to 110 degrees. It is at 45 now.');
  assert.equal(told('how far does the left door open'), 'The left door opens to 90 degrees. It is at 0 now.');
  for (const words of [
    'how far does the door open', 'how far can the doors open', 'how far can both doors open', 'how far does the box open', 'how far does the lid slide out', 'how far does the drawer turn', 'how far does the drawer bend', 'how far is the drawer bent',
    'how far should the lid open', 'how far is the lid from the edge', 'how far does the lid open and close it', 'the lid opens 90 degrees', 'open the lid', '',
  ]) assert.equal(told(words), null, words);
  assert.deepEqual(p, before);
});

test('a question about two joints gives the distance between their pivots as they stand', () => {
  const feature = (group) => ({ id: `${group}_body`, group, type: 'cylinder', d: 5, h: 5 });
  const hinge = (id, group, at, more) => ({ id, group, type: 'hinge', axis: '+Y', at, min: -90, max: 90, now: 0, ...more });
  const arm = (...joints) => ({ ...withParams({ upper: { value: 120, unit: 'mm', label: 'Upper arm length', source: 'said' } }), name: 'Arm', joints, features: joints.map((j) => feature(j.group)) });
  const shoulder = (more) => hinge('shoulder', 'upper_arm', [0, 0, 40], more);
  const elbow = (more) => hinge('elbow_joint', 'forearm', ['upper', 0, 40], { on: 'upper_arm', ...more });
  const told = (words, part, unit = 'mm') => {
    const asked = pivotsApartAsked(plainWords(words), part);
    return asked && pivotsApartSaid(asked, part, unit);
  };
  const ASKED = 'How far is it from the shoulder to the elbow?';
  const straight = arm(shoulder(), elbow());
  for (const words of [
    ASKED, 'what is the distance from the shoulder to the elbow', 'what’s the distance between the shoulder and the elbow', 'how far apart are the shoulder and the elbow',
    'tell me the distance between the shoulder and elbow', 'how far is it from the shoulder to the elbow in millimeters',
  ]) assert.equal(told(words, straight), 'From the shoulder to the elbow it is 120 mm.', words);
  assert.equal(told('how far apart are the elbow joint and the shoulder joint', straight), 'From the elbow joint to the shoulder joint it is 120 mm.');
  assert.equal(told('how far is it from the upper arm to the forearm', straight), 'From the upper arm to the forearm it is 120 mm.', 'by their pieces');
  assert.equal(told(ASKED, straight, 'in'), 'From the shoulder to the elbow it is 4.724 in.');

  const along = { at: ['upper', 15, 40] };
  for (const now of [0, 35, -90]) {
    assert.equal(told(ASKED, arm(shoulder({ now }), elbow({ now: 20 }))), 'From the shoulder to the elbow it is 120 mm.', `bent ${now}`);
    assert.equal(told(ASKED, arm(shoulder({ now }), elbow(along))), 'From the shoulder to the elbow it is 120 mm.', `15 mm further along its axis, bent ${now}`);
    assert.equal(told(ASKED, arm(shoulder({ now }), elbow({ ...along, axis: '-Y' }))), 'From the shoulder to the elbow it is 120 mm.', 'the other way round');
  }
  assert.equal(told(ASKED, arm(shoulder(), elbow({ at: ['upper', 50, 40], axis: '+Z' }))), 'From the shoulder to the elbow it is 130 mm.', 'axes that are not parallel');
  const jaws = (now) => arm(hinge('left_pivot', 'left_jaw', [0, 0, 0]), { ...hinge('slider', 'sled', [0, 0, 0]), type: 'slide', axis: '+X', now }, hinge('right_pivot', 'right_jaw', [30, 0, 0], { on: 'sled' }));
  assert.equal(told('how far apart are the left jaw and the right jaw', jaws(20)), 'From the left jaw to the right jaw it is 50 mm.', 'moved apart by a slide');

  assert.equal(told('how far apart are the left jaw and the sled', jaws(0)), null, 'a slide');
  assert.equal(told('how far is it from the jaw to the left jaw', jaws(0)), null, 'two jaws');
  const twoElbows = arm(shoulder(), hinge('left_elbow', 'left_fore', [50, 0, 0]), hinge('right_elbow', 'right_fore', [80, 0, 0]));
  assert.equal(told(ASKED, twoElbows), null, 'two elbows');
  assert.equal(told(ASKED, arm(shoulder(), elbow({ at: ['gone', 0, 0] }))), null, 'a pivot that cannot be worked out');
  for (const words of [
    'how far apart are the holes', 'how far is it from the shoulder to the wrist', 'how far is it from the shoulder to the shoulder', 'how far is it from the arm to the elbow', 'how far is it to the elbow',
    'how far apart should the shoulder and the elbow be', 'how far is it from the shoulder to the elbow and make it longer', 'how far does the elbow bend', '',
  ]) assert.equal(told(words, straight), null, words);

  // The base turns a piece called "shoulder", and the shoulder joint itself moves the upper arm.
  const robot = ([base, pitch, bend], piece = 'shoulder') => arm(
    hinge(base, piece, [0, 0, 0], { axis: '+Z' }), hinge(pitch, 'upper_arm', [0, 0, 60], { on: piece }), hinge(bend, 'forearm', ['upper', 0, 60], { on: 'upper_arm' }),
  );
  for (const ids of [['base_yaw', 'shoulder_pitch', 'elbow_pitch'], ['base_joint', 'shoulder_joint', 'elbow_joint'], ['base_turn', 'shoulder_bend', 'elbow_bend'], ['base', 'shoulder_yaw', 'elbow_yaw']]) {
    for (const piece of ['shoulder', 'shoulder_bracket']) {
      const part = robot(ids, piece);
      assert.equal(told(ASKED, part), null, `${ids[1]} beside the piece ${piece}`);
      const own = ids[1].replace('_', ' ');
      assert.equal(told(`how far is it from the ${own} to the elbow`, part), `From the ${own} to the elbow it is 120 mm.`, 'its full name is clear');
      const hidden = { ...part, features: part.features.map((f) => ({ ...f, off: f.group === 'upper_arm' })) };
      assert.equal(told(ASKED, hidden), null, 'the base is no answer when the upper arm is hidden either');
    }
  }
  assert.equal(told(ASKED, robot(['base_yaw', 'shoulder', 'elbow'], 'shoulder_bracket')), 'From the shoulder to the elbow it is 120 mm.');
  assert.equal(told(ASKED, robot(['base_yaw', 'shoulder_pitch', 'elbow_pitch'], 'turret')), 'From the shoulder to the elbow it is 120 mm.');

  const holes = { ...straight, params: { ...straight.params, s: { value: 50, unit: 'mm', label: 'Hole spacing', source: 'said' } } };
  assert.equal(sizeAsked('how far apart are the holes', holes), 's');
  assert.equal(sizeAsked(plainWords(ASKED), holes), null);
});

test('a question about the last change is told from other sentences', () => {
  const asks = (words) => lastChangeAsked(plainWords(words));
  for (const words of [
    'What did you change?', 'what did you just change', 'What just changed?', 'what did you do', 'what did you just do', 'what changed', 'what’s changed', 'What has changed?', 'what is different now',
    'Okay, what have you done?', 'tell me what you changed', 'what did you change on the model', 'what did you do just now', 'what was the last change',
  ]) assert.ok(asks(words), words);
  for (const words of [
    'what did you change the wall to', 'what did you do that for', 'what did you do to the lid', 'what do you do', 'what can you change', 'what should I change', 'undo the last change', 'change it',
    'what did you guess', 'what would you do', 'what is the change', 'what did you change and make it 4 mm', '',
  ]) assert.ok(!asks(words), words);
});

test('the last change is told with its sizes, or with the names of what it added, changed and removed', () => {
  const wall = (value, more) => ({ wall: { label: 'Wall thickness', value, unit: 'mm', source: 'typed', ...more } });
  const steps = (...ids) => ids.map((id) => ({ id, type: 'cylinder', group: id }));
  const part = (params, features = [], joints = []) => ({ ...withParams(params), features, joints });
  const [three, four] = [part(wall(3)), part(wall(4))];
  assert.equal(lastChangeSaid(three, four, null), 'Wall thickness went from 3 mm to 4 mm.');
  assert.equal(lastChangeSaid(part(wall(25.4)), part(wall(50.8)), 'in'), 'Wall thickness went from 1 in to 2 in.');
  assert.equal(lastChangeSaid(part(wall(1, { unit: 'in' })), part(wall(2, { unit: 'in' })), 'mm'), 'Wall thickness went from 25.4 mm to 50.8 mm.');
  assert.equal(lastChangeSaid(part({}), three, null), 'Added: Wall thickness.');
  assert.equal(lastChangeSaid(three, part(wall(3, { source: 'guess' })), null), 'Changed: Wall thickness.', 'it kept its size');

  const all = steps('top_lid', 'hinge', 'a', 'b', 'c');
  const none = part({});
  assert.equal(lastChangeSaid(none, part({}, all.slice(0, 1)), null), 'Added: top lid.');
  assert.equal(lastChangeSaid(part({}, all.slice(0, 1)), none, null), 'Removed: top lid.');
  assert.equal(lastChangeSaid(none, part({}, all.slice(0, 3)), null), 'Added: top lid, hinge, a.');
  assert.equal(lastChangeSaid(none, part({}, all), null), 'Added: top lid, hinge, a and 2 more.');
  const wider = all.slice(1, 3).map((f) => ({ ...f, d: 9 }));
  assert.equal(lastChangeSaid(part(wall(3), all.slice(0, 3)), part(wall(4), [...wider, { ...all[3], label: 'Rib' }]), null), 'Added: Rib. Changed: hinge, a, Wall thickness. Removed: top lid.');

  const joint = (id, now, max = 90) => ({ id: `${id}_turn`, group: id, axis: 'X', at: [0, 0, 0], min: 0, max, now });
  const standing = (...joints) => part({}, all, joints);
  const shut = standing(joint('top_lid', 0), joint('doors', 0));
  assert.equal(lastChangeSaid(shut, standing(joint('top_lid', 40), joint('doors', 0)), null), 'The top lid has moved.');
  assert.equal(lastChangeSaid(shut, standing(joint('top_lid', 0), joint('doors', 40)), null), 'The doors have moved.');
  assert.equal(lastChangeSaid(shut, standing(joint('top_lid', 40), joint('doors', 40)), null), 'These pieces have moved: top lid, doors.');
  assert.equal(lastChangeSaid(shut, standing(joint('top_lid', 40, 120), joint('doors', 0)), null), 'Changed: top lid turn.');

  assert.equal(lastChangeSaid(three, { ...three, name: 'Phone stand' }, null), 'The part is now called Phone stand.');
  assert.equal(lastChangeSaid(three, { ...three, ties: [{ id: 'mesh' }] }, null), 'The way it moves has changed.');
  assert.equal(lastChangeSaid(three, clone(three), null), null);
});

test('a question about the guesses is told from other sentences', () => {
  const asks = (words) => guessesAsked(plainWords(words));
  for (const words of [
    'Which sizes are guesses?', 'which sizes are still guesses', 'What is still a guess?', 'what’s still a guess', 'What did you guess?', 'which sizes did you guess', 'what have you guessed',
    'Okay, what are you not sure about?', 'which sizes are you still unsure of', 'which ones are guessed', 'what are your guesses',
  ]) assert.equal(asks(words), 'guesses', words);
  for (const words of ['What do you still need to know?', 'what do you need to know', 'what else do you need to know']) assert.equal(asks(words), 'needed', words);
  for (const words of [
    'what is a guess', "what's a guess", 'guess the sizes', 'did you guess', 'what did you guess for the wall', 'the wall is still a guess', 'is the wall a guess', 'which sizes are right', 'what did you change',
    'what are you doing', 'what do you need to know about the hole', 'what did you guess and make it 4 mm', '',
  ]) assert.equal(asks(words), null, words);
});

test('the guesses are told with their values, five at most', () => {
  const told = (count, unit, invented) => {
    const p = withParams(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`p${i}`, { label: `Size ${'ABCDEFGH'[i]}`, value: 25.4 * (i + 1), unit: 'mm', source: i < count ? 'guess' : 'said' }])));
    p.params.stray = { label: 'Stray size', value: 1, unit: 'mm', source: 'guess' };
    p.features = Array.from({ length: 8 }, (_, i) => ({ id: `f${i}`, type: 'cylinder', d: `p${i}`, h: 2 }));
    return guessesSaid(p, unit, invented);
  };
  assert.equal(told(0), 'No size is a guess any more.');
  assert.equal(told(1), 'Still a guess: size a 25.4 mm. Say the right size, or that it is right.');
  assert.equal(told(2, 'in'), 'Still guesses: size a 1 in and size b 2 in. Say the right size, or that it is right.');
  assert.match(told(5, 'in'), /: size a 1 in, size b 2 in, size c 3 in, size d 4 in and size e 5 in\./);
  assert.match(told(8, 'in'), /size e 5 in and 3 more\./);
  assert.equal(told(2, 'mm', true), 'I chose these sizes myself: size a 25.4 mm and size b 50.8 mm.');
  assert.equal(told(1, 'mm', true), 'I chose this size myself: size a 25.4 mm.');
});

test('a question about which sizes there are is told from other sentences', () => {
  for (const words of [
    'What are the sizes?', 'what sizes are there', 'list the sizes', 'list all the sizes', 'list all of the sizes, please', 'Can you tell me the sizes?', 'read me the sizes', 'show me the sizes', 'what sizes can I change', 'which sizes does it have',
  ]) assert.ok(sizesAsked(plainWords(words)), words);
  for (const words of [
    'what are the dimensions', 'show me the size', 'what size is it', 'what are the sizes of the holes', 'show me the sizes in inches', 'which sizes are still guesses', 'change the sizes', 'the sizes are right', 'list the sizes and make it longer', '',
  ]) assert.ok(!sizesAsked(plainWords(words)), words);
});

test('the sizes are listed with their values, those the person gave first, six at most', () => {
  const told = (sources, unit) => {
    const p = withParams(Object.fromEntries(sources.map((source, i) => [`p${i}`, { label: `Size ${'ABCDEFGH'[i]}`, value: 25.4 * (i + 1), unit: 'mm', source }])));
    p.features = sources.map((_, i) => ({ id: `f${i}`, type: 'cylinder', d: `p${i}`, h: 2 }));
    p.params.stray = { label: 'Stray size', value: 1, unit: 'mm', source: 'said' };
    return sizesListed(p, unit);
  };
  assert.equal(told([]), 'This model has no named sizes.');
  assert.equal(told(['guess']), 'The only named size is size a 25.4 mm. It is under Sizes.');
  assert.equal(told(['guess', 'ruler', 'typed', 'said']), 'The sizes are size c 76.2 mm, size d 101.6 mm, size a 25.4 mm and size b 50.8 mm. All of them are under Sizes.');
  assert.match(told(Array(6).fill('said'), 'in'), /size e 5 in and size f 6 in\. /);
  assert.equal(told([...Array(7).fill('guess'), 'said'], 'in'), 'The sizes are size h 8 in, size a 1 in, size b 2 in, size c 3 in, size d 4 in, size e 5 in and 2 more. All of them are under Sizes.');
});

test('a question about the pieces is told from other sentences', () => {
  const asks = (words) => piecesAsked(plainWords(words));
  for (const words of [
    'What are the pieces?', 'which pieces are there', 'What pieces does it have?', 'list the pieces', 'Okay, how many pieces are there?', 'what is it made of', 'What’s it made of?',
    'how many pieces does the model have', 'what are the pieces called', 'list all the pieces, please', 'how many pieces is it made of',
  ]) assert.equal(asks(words), true, words);
  for (const words of [
    'show me the pieces', 'what is it made of wood', 'what is the lid made of', 'how many pieces can move', 'how many pieces do I need to buy', 'how many pieces should it have', 'what are the pieces for',
    'list the pieces and hide the lid', 'print the pieces', 'the pieces', '',
  ]) assert.equal(asks(words), false, words);
});

test('the pieces are named as commands take them, with the bought and the hidden ones apart', () => {
  const step = (group, more) => ({ id: `s_${group}`, type: 'cylinder', d: 5, h: 5, group, ...more });
  const servo = (group) => ({ id: `s_${group}`, type: 'bought', part: 'servo micro', at: [0, 0, 0], group });
  const told = (features, joints = []) => piecesSaid({ ...emptyPart(), features, joints });
  const arm = [step('upper_arm'), step(), step('forearm'), step('gripper')];
  const four = 'It has 4 pieces: the fixed body, the upper arm, the forearm and the gripper.';
  assert.equal(told([step()]), 'It is all one piece.');
  assert.equal(told([step('case')]), 'It is all one piece: the case.');
  assert.equal(told([servo('motor')]), 'It is all one piece, which is bought: the motor.');
  assert.equal(told(arm), four);
  assert.equal(told([...arm, step('lid', { off: true })]), `${four} 1 more is hidden: the lid.`);
  assert.equal(told([...arm, step('gripper', { id: 'tip', off: true })]), four, 'a piece with one hidden step is still there');
  assert.equal(told(arm, [{ id: 'swivel', type: 'hinge', group: 'swivel_helper', at: [0, 0, 0], axis: '+Z', min: 0, max: 90, now: 0 }]), four, 'a helper has no steps');
  assert.equal(told([step(), { id: 'gap', type: 'hole', d: 3, group: 'cutter' }]), 'It is all one piece.', 'a hole alone is no piece');
  assert.equal(told([step(), step('arm'), servo('motor'), servo('wrist_motor')]), 'It has 2 pieces: the fixed body and the arm. 2 more are bought: the motor and the wrist motor.');
  assert.equal(told([servo('motor'), servo('wrist_motor')]), 'It has 2 pieces, all bought: the motor and the wrist motor.');
  assert.equal(told([step('lid', { off: true })]), 'Everything is hidden: the lid.');
  assert.equal(told([{ id: 'gap', type: 'hole', d: 3 }]), 'It has no pieces yet.');
  const many = (count) => Array.from({ length: count }, (_, i) => step(`p${i + 1}`));
  assert.match(told(many(8)), /^It has 8 pieces: .*the p7 and the p8\.$/);
  assert.match(told([...many(10), servo('motor')]), /^It has 10 pieces: .*the p8 and 2 more\. 1 more is bought\.$/);
});

test('a question about a distance finds the spacing, or the distance from an edge', () => {
  const size = (label, unit = 'mm') => ({ label, value: 40, unit, source: 'said' });
  const asks = (words, params) => sizeAsked(plainWords(words), withParams(params));
  const p = {
    s: size('Hole spacing'), e: size('Hole distance from edge'), d: size('Hole diameter'), g: size('Rib gap'), re: size('Rib to left edge distance'),
    l: size('Slot pitch', 'in'), se: size('Edge distance of slots'), t: size('Wall thickness'), n: size('Rib count', ''),
  };
  const cases = {
    s: ['How far apart are the holes?', 'how far apart are the holes center to center', 'how much space is between the holes', 'how much space is there between the holes', 'what is the distance between the holes', "What's the distance between the holes, please?"],
    g: ['how far apart are the ribs', 'how much space is between the ribs', 'what is the gap between the ribs'],
    l: ['how far apart are the slots', 'what is the distance between the slots'],
    e: ['How far is the hole from the edge?', 'how far are the holes from the edge', 'how far from the edge are the holes', 'how far away is the hole from the edge'],
    re: ['how far is the rib from the edge', 'how far from the left edge are the ribs'],
    se: ['how far is the slot from the edge', 'how far from the edge are the slots'],
  };
  for (const [name, said] of Object.entries(cases)) for (const words of said) assert.equal(asks(words, p), name, words);
  for (const words of [
    'how far apart are the pegs', 'how far apart are the walls', 'how far apart are they', 'how far apart should the holes be', 'how far apart are the holes and the slots', 'how far apart are the ribs center to center',
    'how far apart are the holes and make them 50 mm apart', 'how far is the wall from the edge', 'how far is the hole from the slot', 'how far is the hole from the left edge', 'how far is the rib from the right edge',
    'what is the distance between the hole and the slot', 'how far should the hole be from the edge',
  ]) assert.equal(asks(words, p), null, words);

  // A question and an edit are about the same size, also when two may be meant.
  for (const labels of [['Hole spacing'], ['Bottom hole pitch'], ['Distance between holes'], ['Hole row spacing'], ['Hole edge distance'], ['Hole spacing along length', 'Hole spacing along width'], ['Distance between the holes', 'Hole spacing Y']]) {
    const params = Object.fromEntries(labels.map((label, i) => [`p${i}`, size(label)]));
    const edited = quickEdit('move the holes 50 mm apart', withParams(params))?.param ?? null;
    for (const words of ['how far apart are the holes', 'how much space is between the holes', 'what is the distance between the holes']) assert.equal(asks(words, params), edited, `${labels}: ${words}`);
  }
  assert.equal(asks('how far apart are the holes', { a: size('Hole spacing along length'), b: size('Hole spacing along width') }), null);

  const fromEdge = (label) => asks('how far is the hole from the edge', { a: size(label) });
  for (const label of ['Hole edge distance', 'Hole-to-edge distance', 'Distance from hole center to edge', 'Distance from the edge to the hole', 'Distance between hole and edge', 'Mounting hole offset from front edge', 'Hole edge distance X']) assert.equal(fromEdge(label), 'a', label);
  for (const label of ['Edge distance', 'Hole edge radius', 'Hole spacing', 'Distance between hole edges', 'Hole distance from slot edge', 'Slot distance from hole edge', 'Slot to hole edge distance', 'Hole row edge distance', 'Hole edge to edge distance']) assert.equal(fromEdge(label), null, label);
  const both = { a: size('Hole distance from left edge'), b: size('Hole distance from top edge') };
  assert.equal(asks('how far is the hole from the edge', both), null);
  assert.equal(asks('how far is the hole from the top edge', both), 'b');
});

test('a question about the outside size of the whole part is told from one about a piece', () => {
  const step = (id) => ({ id, type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 } });
  const part = { ...withParams({}), name: 'Phone stand', features: [step('body'), { ...step('lid'), label: 'Lid' }] };
  const asks = (words, of = part) => wholeSizeAsked(plainWords(words), of);
  const cases = {
    all: ['How big is it?', 'Okay, how big is the model', 'how big is the phone stand', 'what are the measurements', "What're the dimensions?", 'what are its dimensions', 'What size is it?', 'what are the dimensions of the part', "what's the size of the model"],
    length: ['how long is it', 'so how long is the part'], width: ['how wide is it'], height: ['how tall is it', 'how high is the Phone Stand'], depth: ['how deep is the model'],
  };
  for (const [kind, said] of Object.entries(cases)) for (const words of said) assert.equal(asks(words), kind, words);
  for (const words of [
    'how thick is the wall', 'how many ribs are there', 'how big is the lid', 'how long is this', 'how thick is it', 'how long should it be', 'how big is it going to be', 'how long is it and make it 4 mm longer',
    'how long does it take', 'what are the measurements of the lid', 'what is it', 'make it 10 mm longer', 'it is 10 mm long', '',
  ]) assert.equal(asks(words), null, words);
  assert.equal(asks('how big is the lid', { ...part, name: 'Lid' }), null, 'a step has that name too');

  const all = ['Tell me how big it is.', 'tell me how big the model is', 'what is the overall size', "what's the total size?", 'Give me the dimensions of the phone stand', 'show me its measurements', 'tell me the overall dimensions'];
  for (const ask of ['tell me', 'give me', 'can you show me']) for (const what of ['dimensions', 'measurements', 'size']) all.push(`${ask} the ${what}`);
  for (const which of ['overall', 'outside', 'total']) all.push(`what are the ${which} dimensions`);
  for (const words of all) assert.equal(asks(words), 'all', words);
  for (const [word, kind] of Object.entries({ long: 'length', wide: 'width', tall: 'height' })) {
    for (const words of [`tell me how ${word} it is`, `what is the total ${kind}`, `what's the overall ${kind}?`, `tell me the total ${kind}`]) assert.equal(asks(words), kind, words);
  }
  for (const words of [
    'give me the dimensions of the lid', 'show me the size of the hole', 'tell me how big the lid is', 'tell me how long this is', 'tell me how thick it is', 'tell me how big it is going to be', 'what is the total length of the lid',
    'what is the length', 'what is the total', 'what are the overall dimensions of this', 'show me the sizes', 'show me the lid', 'give me the dimensions and make it longer', 'tell me the hole size', 'the overall length is 50 mm',
  ]) assert.equal(asks(words), null, words);

  const known = withParams({ l: { label: 'Overall length', value: 50, unit: 'mm', source: 'said' } });
  assert.equal(sizeAsked('what is the overall length', known), 'l', 'a size with that very label is found first');
  for (const words of ['what is the overall size', 'what is the overall width', 'tell me the dimensions']) assert.equal(sizeAsked(words, known), null, words);
});

test('"the box" is the whole of a "Tool box", unless a step or piece goes by that name', () => {
  const step = (id, more) => ({ id, type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 }, ...more });
  const named = (name, ...features) => ({ ...withParams({}), name, features: [step('body'), ...features] });
  const asks = (words, of) => wholeSizeAsked(plainWords(words), of);
  for (const name of ['Tool box', 'Storage box', 'Small tool box with a lid']) {
    assert.equal(asks('How long is the box?', named(name)), 'length', name);
    assert.equal(asks('how big is the box', named(name, step('box_lid'))), 'all', name);
  }
  assert.equal(asks('how wide is my tool box', named('Small tool box')), 'width');
  assert.equal(asks('tell me how tall this pin is', named('Hinge pin')), 'height');
  for (const [words, name] of [['how long is the tool', 'Tool box'], ['how long is the boxes', 'Tool box'], ['how big is the top', 'Table top'], ['how big is the bolt', 'Nut and bolt'], ['how big is the box and the lid', 'Tool box'], ['how big is the 2', 'Box 2']]) {
    assert.equal(asks(words, named(name)), null, words);
  }
  for (const other of [step('box'), step('a', { label: 'Inner box' }), step('a', { group: 'box_2' })]) assert.equal(asks('how long is the box', named('Tool box', other)), null);
  const apart = named('Tool box', step('tray', { group: 'box' }));
  assert.deepEqual(pieceSizeAsked('how long is the box', apart), { asked: 'length', name: 'box', group: 'box' });
});

test('a question about a size may end in a unit for the answer and in "right now"', () => {
  const size = (label) => ({ label, value: 50.8, unit: 'mm', source: 'said' });
  const lid = { id: 'lid', group: 'lid', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 } };
  const part = { ...withParams({ t: size('Wall thickness'), w: size('Right slot width'), x: size('Left slot width') }), name: 'Tool box', features: [lid] };
  const ends = { '': null, ' in inches': 'in', ' in millimetres': 'mm', ' in centimeters please': 'cm', ' right now': null, ' at the moment': null, ' currently': null, ' right now in inches': 'in', ' in cm right now': 'cm' };
  for (const [end, unit] of Object.entries(ends)) {
    const said = (words) => plainWords(`${words}${end}?`);
    assert.equal(sizeAsked(said('How thick is the wall'), part), 't', end);
    assert.equal(wholeSizeAsked(said('How tall is it'), part), 'height', end);
    assert.equal(wholeSizeAsked(said('What are the dimensions'), part), 'all', end);
    assert.equal(pieceSizeAsked(said('How wide is the lid'), part)?.asked, 'width', end);
    assert.equal(unitOfAnswer(said('How tall is it')), unit, end);
  }
  assert.equal(sizeAsked('how wide is the slot right', part), null, 'which slot is not said');
  for (const words of ['how thick is the wall in the lid', 'how thick is the wall in inches and make it 4 mm', 'how tall is it in feet']) {
    for (const asked of [sizeAsked, wholeSizeAsked, pieceSizeAsked]) assert.equal(asked(words, part), null, words);
  }
  const box = [[0, 0, 0], [100, 80, 50.8]];
  assert.equal(wholeSizeSaid('height', part, box, 'in'), 'It is 2 in high.');
  assert.equal(wholeSizeSaid('height', part, box, 'cm'), 'It is 5.08 cm high.');
});

test('the outside size is said in the unit on screen, with what is still a guess', () => {
  const size = (label, value, source = 'said', unit = 'mm') => ({ label, value, unit, source });
  const box = (x, y, z) => [[-x / 2, 5, 0], [x / 2, 5 + y, z]];
  const says = (asked, params, sides, unit = 'mm', invented) => wholeSizeSaid(asked, withParams(params), box(...sides), unit, invented);
  const plate = [160, 80, 40];
  assert.equal(says('all', {}, plate), 'It is 160 mm long, 80 mm wide and 40 mm high.');
  assert.equal(says('all', {}, [80, 160, 40]), 'It is 160 mm long, 80 mm wide and 40 mm high.');
  assert.equal(says('all', {}, [50.8, 25.4, 12.7], 'in'), 'It is 2 in long, 1 in wide and 1/2 in high.');
  assert.equal(says('height', {}, [50.8, 25.4, 12.7], 'in'), 'It is 1/2 in high.');
  assert.deepEqual(['length', 'width', 'depth', 'height'].map((kind) => says(kind, {}, plate)), ['It is 160 mm long.', 'It is 80 mm wide.', 'It is 80 mm deep.', 'It is 40 mm high.']);

  // What the overall sizes are called decides, also when the length is not the longest side or stands upright.
  const short = { l: size('Overall length', 8, 'guess', 'cm'), w: size('Total width', 160), slot: size('Slot height', 40, 'guess') };
  assert.equal(says('length', short, plate), 'It is 80 mm long, still a guess.');
  assert.equal(says('width', short, plate), 'It is 160 mm wide.');
  assert.equal(says('all', short, plate), 'It is 80 mm long, 160 mm wide and 40 mm high. The length is still a guess.');
  assert.equal(says('length', { l: size('Overall length', 200) }, [20, 30, 200]), 'It is 200 mm long.');
  assert.equal(says('all', { w: size('Overall width', 60), h: size('Overall height', 35) }, [60, 40, 35]), 'It is 60 mm wide, 40 mm deep and 35 mm high.');
  assert.equal(says('length', { l: size('Overall length', 160, 'guess') }, [80, 165, 160]), 'It is 165 mm long, still a guess.', 'a knob sticks out');

  const guessed = { l: size('Overall length', 160, 'guess'), w: size('Overall width', 80, 'guess') };
  assert.equal(says('all', guessed, plate), 'It is 160 mm long, 80 mm wide and 40 mm high. The length and width are still guesses.');
  assert.match(says('all', { ...guessed, h: size('Overall height', 40, 'guess') }, plate), / All three are still guesses\.$/);
  assert.match(says('all', guessed, plate, 'mm', true), / The length and width were chosen for you\.$/);
  assert.equal(says('width', { d: size('Overall diameter', 80, 'guess') }, [80, 80, 5]), 'It is 80 mm wide, still a guess.');
});

test('a question about the outside size of one piece finds that piece', () => {
  const step = (id, group, more) => ({ id, group, type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 }, ...more });
  const size = (label) => ({ label, value: 3, unit: 'mm', source: 'said' });
  const params = { t: size('Lid thickness'), d: size('Hole diameter'), w: size('Drawer width') };
  const features = [
    step('shell'), step('rib'), step('mount_hole', undefined, { op: 'cut' }), step('plate', 'top_lid'), step('lid_hole', 'top_lid', { op: 'cut' }), step('tray', 'drawer_1'),
    step('left_door', 'left_door'), step('right_door', 'right_door'), step('cover', 'hole_cover'), step('knob', 'knob', { off: true }),
  ];
  const part = { ...withParams(params), name: 'Case', features };
  const asks = (words, of = part) => {
    const found = pieceSizeAsked(plainWords(words), of);
    return found && [found.asked, found.name, found.group];
  };
  for (const words of ['How big is the lid?', 'how large is the lid', 'what size is the lid', "what's the size of the lid", 'what are the measurements of the lid', 'what are the dimensions of the lid', 'what does the lid measure']) {
    assert.deepEqual(asks(words), ['all', 'lid', 'top_lid'], words);
  }
  for (const [word, kind] of Object.entries({ long: 'length', wide: 'width', high: 'height', tall: 'height', deep: 'depth' })) assert.deepEqual(asks(`how ${word} is the lid`), [kind, 'lid', 'top_lid'], word);
  assert.deepEqual(asks('how wide is the body'), ['width', 'body', '']);
  assert.deepEqual(asks('how long is the drawer'), ['length', 'drawer', 'drawer_1']);
  assert.deepEqual(asks('how big is the plate'), ['all', 'plate', 'top_lid'], 'the only step of its piece');
  assert.deepEqual(asks('how big is the left door'), ['all', 'left door', 'left_door']);
  assert.deepEqual(asks('how wide is the body', { ...part, features: [step('a', 'body'), step('b')] }), ['width', 'body', 'body']);
  for (const words of [
    'how thick is the lid', 'what size is the hole', 'how wide is the hole', 'how wide is the drawer', 'how big is the door', 'how big is the knob', 'how big is the rib', 'how big is it', 'how big is the model', 'how big is this',
    'how long should the lid be', 'how big is the lid and make it 4 mm longer', 'how big is the lid hole', 'what is the lid', 'the lid is 10 mm long', '',
  ]) assert.equal(asks(words), null, words);
  assert.equal(sizeAsked('how thick is the lid', part), 't');
  assert.equal(sizeAsked('what size is the hole', part), 'd');
  assert.equal(sizeAsked('how wide is the drawer', part), 'w', 'a size of its own tells whether it is a guess');
});

test('the size of one piece is said with its name, and no overall size turns it on its side', () => {
  const size = (label, value, source = 'guess') => ({ label, value, unit: 'mm', source });
  const says = (asked, params, [x, y, z], name = 'lid', unit = 'mm') => wholeSizeSaid(asked, withParams(params), [[0, 0, 0], [x, y, z]], unit, false, name);
  assert.equal(says('all', {}, [160, 60, 3]), 'The lid is 160 mm long, 60 mm wide and 3 mm high.');
  assert.equal(says('length', {}, [50.8, 25.4, 12.7], 'lid', 'in'), 'The lid is 2 in long.');
  assert.equal(says('all', { t: size('Lid thickness', 3) }, [160, 60, 3]), 'The lid is 160 mm long, 60 mm wide and 3 mm high. The height is still a guess.');
  assert.equal(says('all', { h: size('Overall height', 40) }, [40, 100, 10], 'handle'), 'The handle is 100 mm long, 40 mm wide and 10 mm high.');
  assert.equal(says('all', { l: size('Overall length', 160) }, [150, 60, 3]), 'The lid is 150 mm long, 60 mm wide and 3 mm high.', 'the guess is about another size');
  assert.equal(says('all', { w: size('Overall width', 160, 'said') }, [160, 60, 3]), 'The lid is 160 mm wide, 60 mm deep and 3 mm high.');
});

test('the length of a piece that stands upright is asked by the size that changes it, or else is its longest side', () => {
  const plate = (group, at, len, angle) => ({ id: `${group}_plate`, type: 'extrude', group, axis: '+Y', at, depth: 4, shape: { kind: 'slot', len, w: 20, angle } });
  const size = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
  const arm = {
    ...withParams({ upper_len: size('Shoulder to elbow', 120), base_h: size('Base height', 50) }),
    name: 'Robot arm',
    features: [{ id: 'base', type: 'cylinder', at: [0, 0, 0], d: 100, h: 'base_h' }, plate('upper', [0, 0, 'base_h+upper_len/2'], 'upper_len+20', 90), plate('forearm', [0, 0, 220], 100, 90)],
  };
  const asks = (words) => sizeAsked(plainWords(words), arm);
  for (const words of ['How long is the upper arm?', 'what is the length of the upper arm', "what's the upper arm's length", 'tell me how long the upper arm is', 'how long is the upper arm in inches']) {
    assert.equal(asks(words), 'upper_len', words);
    assert.equal(pieceSizeAsked(plainWords(words), arm), null, words);
  }
  assert.equal(quickEdits('make the upper arm 150 mm long', arm)[0].param, asks('how long is the upper arm'));
  for (const words of ['how wide is the upper arm', 'how tall is the upper arm', 'how long is the robot arm', 'how long is the forearm', 'how long should the upper arm be']) assert.equal(asks(words), null, words);
  for (const words of ['how long is the forearm', 'What is the length of the forearm?', "what is the forearm's length"]) {
    assert.deepEqual(pieceSizeAsked(plainWords(words), arm), { asked: 'length', name: 'forearm', group: 'forearm' }, words);
  }
  for (const words of ['what is the length of the robot arm', 'what is the length of the part', 'what is the length of the handle']) assert.equal(pieceSizeAsked(words, arm), null, words);

  const says = (asked, params, [x, y, z], piece = 'lever') => wholeSizeSaid(asked, withParams(params), [[0, 0, 0], [x, y, z]], 'mm', false, piece);
  assert.equal(says('length', {}, [20, 10, 120]), 'The lever is 120 mm long.');
  assert.equal(says('length', { l: size('Overall length', 21) }, [20, 10, 120]), 'The lever is 120 mm long.', 'that length is of the whole part');
  assert.equal(says('length', { l: size('Lever length', 20) }, [20, 10, 120]), 'The lever is 20 mm long.', 'its own label decides');
  assert.equal(says('height', {}, [20, 10, 120]), 'The lever is 120 mm high.');
  assert.equal(says('width', {}, [20, 10, 120]), 'The lever is 10 mm wide.');
  assert.equal(says('length', {}, [20, 10, 120], null), 'It is 20 mm long.', 'the whole part keeps its height');
});

test('a question about the weight is told from one that says more, and finds the piece', () => {
  const step = (id, group, more) => ({ id, group, type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 }, ...more });
  const motor = { id: 'servo', type: 'bought', part: 'servo micro' };
  const features = [step('base'), step('fore', 'forearm'), { ...motor, group: 'forearm' }, { ...motor, id: 'other', group: 'motor' }, step('left', 'left_door'), step('right', 'right_door')];
  const part = { ...withParams({}), name: 'Robot arm', features };
  const asks = (words) => weightAsked(plainWords(words), part);
  for (const words of ['How heavy is it?', 'how much does it weigh', 'What does it weigh?', 'how heavy is the model', 'how much does the robot arm weigh', 'how much will it weigh', "what's its weight", 'what is the weight of the part', 'tell me how much it weighs', 'tell me how heavy it is', 'how heavy is it right now']) {
    assert.deepEqual(asks(words), { name: null, group: null }, words);
  }
  for (const words of ['How much does the forearm weigh?', 'how heavy is the forearm', 'what does the forearm weigh', 'tell me how heavy the forearm is']) assert.deepEqual(asks(words), { name: 'forearm', group: 'forearm' }, words);
  assert.deepEqual(asks('how heavy is the body'), { name: 'body', group: '' });
  for (const words of ['how heavy is it and make it lighter', 'how heavy is it with the motors', 'how much does it weigh in steel', 'how heavy is this', 'how heavy is the motor', 'how heavy is the door', 'how heavy is the handle', 'how much weight does it hold', 'how heavy should it be', 'it is too heavy', 'make it weigh 100 g', '']) {
    assert.equal(asks(words), null, words);
  }
});

test('a question about the filament is told from one that says more, and finds the piece', () => {
  const step = (id, group) => ({ id, group, type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 } });
  const features = [step('base'), step('top', 'lid'), { id: 'servo', type: 'bought', part: 'servo micro', group: 'motor' }];
  const part = { ...withParams({}), name: 'Tool box', features };
  const asks = (words) => weightAsked(plainWords(words), part);
  for (const words of ['How much filament do I need?', 'how much plastic do we need for it', 'how much material will I need to print it', 'how much filament do I need for the box', 'how much filament does it need', 'how much plastic does it use',
    'how much material will it take', 'how much filament does the tool box use', 'how much filament does it take to print it', 'how much filament do I need right now']) {
    assert.deepEqual(asks(words), { name: null, group: null, filament: true }, words);
  }
  for (const words of ['How much filament does the lid need?', 'how much plastic does the lid use', 'how much material does the lid take', 'how much filament do I need for the lid', 'how much plastic do I need to print the lid', 'how much filament will it take to print the lid']) {
    assert.deepEqual(asks(words), { name: 'lid', group: 'lid', filament: true }, words);
  }
  for (const words of ['how much filament do I need for the motor', 'how much plastic does the motor use', 'how much filament does the handle need', 'how much filament do I need for this', 'how much filament do I have', 'how much filament do I use',
    'how much filament do I need and make it lighter', 'how much filament do I need for ten of them', 'how much material do I need to remove', 'how much space does the lid need', 'use less filament']) {
    assert.equal(asks(words), null, words);
  }
});

test('the filament is given in grams and metres, or in ounces and feet, without the bought parts', () => {
  const solid = (group) => ({ id: `${group}_body`, group, type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 } });
  const servo = { id: 'servo', type: 'bought', part: 'servo micro', group: 'base' };
  const whole = { name: null, group: null, filament: true };
  const lid = { name: 'lid', group: 'lid', filament: true };
  const says = (features, volumes, asked = whole, unit = 'mm') => weightSaid(asked, { ...withParams({}), features }, Object.fromEntries(Object.entries(volumes).map(([group, volume]) => [group, { volume, centre: [0, 0, 0] }])), unit);
  const box = [solid('base'), solid('lid')];
  assert.equal(says(box, { base: 95000, lid: 5000 }), 'About 124 g of PLA, or 42 m of 1.75 mm filament, printed solid. With less infill it takes less.');
  assert.equal(says(box, { base: 95000, lid: 5000 }, whole, 'in'), 'About 4.4 oz of PLA, or 136 ft of 1.75 mm filament, printed solid. With less infill it takes less.');
  assert.equal(says(box, { base: 95000, lid: 5000 }, lid), 'The lid takes about 6.2 g of PLA, or 2.1 m of 1.75 mm filament, printed solid. With less infill it takes less.');
  assert.match(says(box, { base: 10 }), /^Less than 0\.1 g of PLA, or less than 0\.1 m of/);
  assert.equal(says(box, { base: 95000 }, lid), null);
  assert.match(says([...box, servo], { base: 95000, lid: 5000 }), /^About 124 g .* The motors are not counted\.$/);
  assert.doesNotMatch(says([...box, servo], { base: 95000, lid: 5000 }, lid), /motors/);
  assert.equal(says([servo], {}), 'Nothing in it is printed, so it takes no filament.');
});

test('the weight is that of the printed pieces in grams or ounces, and tells what comes on top', () => {
  const solid = (group) => ({ id: `${group}_body`, group, type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 } });
  const buy = (part, group, more) => ({ id: `${part} ${group}`, type: 'bought', part, group, ...more });
  const whole = { name: null, group: null };
  const says = (features, volumes, asked = whole, unit = 'mm') => weightSaid(asked, { ...withParams({}), features }, Object.fromEntries(Object.entries(volumes).map(([group, volume]) => [group, { volume, centre: [0, 0, 0] }])), unit);
  const forearm = { name: 'forearm', group: 'fore' };
  const arm = [solid('base'), solid('fore')];
  assert.equal(says(arm, { base: 100000 }), 'About 124 g, printed solid in PLA.');
  assert.equal(says(arm, { base: 100000 }, whole, 'in'), 'About 4.4 oz, printed solid in PLA.');
  assert.equal(says(arm, { base: 100000, fore: 5000 }), 'About 130 g, printed solid in PLA.');
  assert.equal(says(arm, { base: 100000, fore: 5000 }, forearm), 'The forearm is about 6.2 g, printed solid in PLA.');
  assert.equal(says(arm, { fore: 10 }, forearm), 'The forearm is less than 0.1 g, printed solid in PLA.');
  assert.equal(says(arm, { base: 10 }), 'Less than 0.1 g, printed solid in PLA.');
  assert.equal(says(arm, { base: 100000 }, forearm), null);

  const bought = [...arm, buy('servo micro', 'base'), buy('screw M3', 'fore'), buy('bearing 608', 'fore', { op: 'cut' }), buy('lead screw nut T8', 'fore', { off: true })];
  assert.match(says(bought, { base: 1000, fore: 1000 }), /PLA\. The motors and screws come on top\.$/);
  assert.match(says(bought, { fore: 1000 }, forearm), /PLA\. The screws come on top\.$/);
  const copied = [...bought, { id: 'twin', type: 'copy', group: 'twin', of: 'fore' }];
  assert.match(says(copied, { twin: 1000 }, { name: 'twin', group: 'twin' }), /The screws come on top\.$/);
  const onTop = (...parts) => says([solid('base'), ...parts.map((part) => buy(part, 'base'))], { base: 1000 }).split('PLA. ')[1];
  assert.equal(onTop('coupling 5x8', 'servo standard'), 'The motors and couplings come on top.');
  assert.equal(onTop('heat-set insert M3'), 'The inserts come on top.');
  assert.equal(onTop('horn micro', 'screw M3', 'servo micro', 'stepper nema17'), 'The motors, screws and horns come on top.');
  assert.equal(onTop('lead screw T8', 'lead screw nut T8', 'pulley GT2-20 5mm'), 'The nuts, pulleys and lead screws come on top.');
  assert.equal(onTop('nosuchkind 5x2', 'servo micro'), 'The motors and other bought parts come on top.');
  assert.equal(onTop('nosuchkind 5x2', 'servo micro', 'coupling 5x8', 'othernosuch 10mm'), 'The motors, couplings and other bought parts come on top.');
  assert.equal(onTop('nosuchkind 5x2'), 'The bought parts come on top.');
  assert.equal(says([buy('servo micro', 'motor')], {}), 'Nothing in it is printed, so there is no weight to work out.');
});

test('a question about the volume is told from one about the room inside, and finds the piece', () => {
  const step = (id, group, more) => ({ id, group, type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 }, ...more });
  const features = [step('base'), step('top', 'lid'), { id: 'servo', type: 'bought', part: 'servo micro', group: 'motor' }, step('left', 'left_door'), step('right', 'right_door')];
  const part = { ...withParams({}), name: 'Tool box', features };
  const asks = (words, of = part) => volumeAsked(plainWords(words), of);
  const whole = { name: null, group: null };
  const lid = { name: 'lid', group: 'lid' };
  for (const words of ['What is the volume?', "what's its volume", 'tell me the volume', 'what is the volume of the part', 'what is the volume in inches']) {
    assert.deepEqual(asks(words), whole, words);
  }
  for (const words of ['what is the volume of the lid']) assert.deepEqual(asks(words), lid, words);
  for (const words of ['how much fits in it', 'how much space is inside', 'what is the volume inside', 'what is the inside volume', 'what is the volume of the inside', 'what volume does it hold', 'how much does it hold', 'what is the volume of this', 'what is the volume of the motor',
    'what is the volume of the door', 'what is the volume of the handle', 'how much filament do I need for a phone stand', 'how much filament do I have', 'how much filament does it need and make it lighter', 'what filament does it need', 'how much material is around the hole', '']) {
    assert.equal(asks(words), null, words);
  }

  const size = (label) => ({ ...part, params: { v: { label, value: 5, unit: 'mm', source: 'said' } } });
  assert.equal(asks('what is the volume', size('Tank volume')), null);
  assert.equal(asks('what is the volume', { ...part, features: [...features, step('volume_knob')] }), null);
  assert.equal(weightAsked('how much filament does it need', size('Filament length')), null);
  assert.deepEqual(weightAsked('how much filament does it need', size('Filament diameter')), { ...whole, filament: true });
  assert.deepEqual(weightAsked('how much material does it need', size('Material thickness')), { ...whole, filament: true });
});

test('the volume is that of the printed pieces, and leaves out what is bought', () => {
  const solid = (group) => ({ id: `${group}_body`, group, type: 'extrude', depth: 4, shape: { kind: 'rect', w: 9, h: 9 } });
  const servo = { id: 'servo', type: 'bought', part: 'servo micro', group: 'base' };
  const says = (volumes, { name = null, unit = 'mm', features = [solid('base'), solid('lid')] } = {}) => volumeSaid({ name, group: name }, { ...withParams({}), features }, Object.fromEntries(Object.entries(volumes).map(([group, volume]) => [group, { volume, centre: [0, 0, 0] }])), unit);
  assert.equal(says({ base: 6000, lid: 4000 }), 'About 10 cubic centimetres of material.');
  assert.equal(says({ base: 6000, lid: 4000 }, { unit: 'in' }), 'About 0.6 cubic inches of material.');
  assert.equal(says({ base: 6000, lid: 4000 }, { name: 'lid' }), 'The lid is about 4 cubic centimetres of material.');
  assert.equal(says({ base: 10 }), 'Less than 0.1 cubic centimetres of material.');
  assert.match(says({ base: 6000 }, { features: [solid('base'), servo] }), /\. The motors are not counted\.$/);
  assert.equal(says({ base: 6000 }, { name: 'lid' }), null);
  assert.equal(says({}, { features: [servo] }), 'Nothing in it is printed, so there is no volume to work out.');
});

test('a size is shown in the unit that was picked', () => {
  const wall = { value: 25.4, unit: 'mm' };
  assert.deepEqual(shownSize(wall, 'in'), { value: 1, unit: 'in' });
  assert.deepEqual(shownSize(wall, null), wall);
  for (const unit of ['deg', '']) assert.deepEqual(shownSize({ value: 5, unit }, 'in'), { value: 5, unit });
});

test('a short correction gives the size that was just changed another number', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ t: size('Wall thickness', 3), d: size('Hole diameter', 6), a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, '') });
  const read = (said, name = 't', unit = 'mm') => {
    const line = correctedSize(said, p, unit, name);
    return line && [line.param, line.value, line.unit];
  };
  for (const said of ['no, 4 mm', 'No, 4 mm.', 'no 4', 'no, four millimeters', 'actually 4 mm', 'I mean 4 mm', 'sorry, 4 mm', 'make that 4 mm', 'change it to 4 mm', 'make it 4 mm',
    'no, no, 4 mm', 'no wait, make it 4 mm', 'oh sorry, I meant 4 mm', 'actually, change that to 4 please']) assert.deepEqual(read(said), ['t', 4, 'mm'], said);
  assert.deepEqual(correctedSize('no, 4 mm', p, 'mm', 't'), { param: 't', value: 4, unit: 'mm', source: 'said', label: 'Wall thickness' });
  assert.deepEqual(read('no, half an inch'), ['t', 0.5, 'in']);
  assert.deepEqual(read('no, 0.5', 't', 'in'), ['t', 0.5, 'in']);
  assert.deepEqual(read('no, 45', 'a'), ['a', 45, 'deg']);
  assert.deepEqual(read('no, 45 degrees', 'a'), ['a', 45, 'deg']);
  assert.deepEqual(read('no, 6', 'n'), ['n', 6, '']);

  for (const said of ['no, 4 mm holes', 'no 4 mm on the left side', 'is it 5 mm?', 'is it 5 mm', 'no, 4 mm?', 'no', '4 mm', 'no, 0 mm', 'no, -4 mm', 'no, 4 or 5 mm', 'make it half', 'make it 50 percent',
    'make it 4 mm thicker', 'make it 2 times', 'no, 45 degrees', 'make a 4 mm hole']) assert.equal(read(said), null, said);
  for (const said of ['no, 6 mm', 'no, 6 degrees', 'no, 4.5']) assert.equal(read(said, 'n'), null, said);
  assert.equal(read('no, 45 mm', 'a'), null);
  for (const name of [undefined, null, 'gone']) assert.equal(correctedSize('no, 4 mm', p, 'mm', name), null);

  const after = (said, unit = 'mm') => correctable(said, quickEdits(said, p, unit), unit);
  assert.deepEqual(after('make the wall 4 mm'), { name: 't', unit: 'mm' });
  assert.deepEqual(after('make the wall 4 mm', 'in'), { name: 't', unit: 'mm' }, 'the unit just said');
  assert.deepEqual(after('make the wall a little thicker', 'in'), { name: 't', unit: 'in' });
  assert.deepEqual(after('the wall is too thin'), { name: 't', unit: 'mm' });
  assert.deepEqual(after('the wall is too thin, make it 4 mm'), { name: 't', unit: 'mm' });
  assert.deepEqual(after('there are 5 ribs'), { name: 'n', unit: 'mm' });
  assert.deepEqual(correctable('no, 5 mm', [correctedSize('no, 5 mm', p, 'mm', 't')], 'mm'), { name: 't', unit: 'mm' });
  for (const said of ['make the wall 1 mm thicker', 'make the wall 1.5 mm thinner', 'the hole radius is 4 mm', 'two more ribs', 'the wall is 4 mm and the hole is 8 mm']) assert.equal(after(said), null, said);
});

test('a short sentence goes on with the last change of a size, or part of the way back', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({
    l: size('Overall length', 160), t: size('Wall thickness', 3), d: size('Hole diameter', 6), r: size('Corner radius', 4),
    a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, ''), i: size('Slot width', 0.5, 'in'),
  });
  // The value after each of the sentences, or null from the first that is not understood.
  const run = (first, ...rest) => {
    let part = p;
    let last = null;
    return [first, ...rest].map((said) => {
      const line = part && (last ? steppedSize(said, part, last) : quickEdits(said, part)?.[0]);
      if (!line) return (part = null);
      last = stepMade(said, line, part.params[line.param], last);
      part = { ...part, params: { ...part.params, [line.param]: { ...part.params[line.param], value: line.value, unit: line.unit } } };
      return line.value;
    });
  };
  const thicker = 'make the wall thicker';
  assert.deepEqual(steppedSize('more', p, { name: 't', way: 1, by: 0.5 }), { param: 't', value: 3.5, unit: 'mm', source: 'said', label: 'Wall thickness' });
  for (const said of ['more', 'More.', 'even more', 'even thicker', 'make it even thicker', 'thicker', 'still too thin', "it's still too thin", 'okay, more please', 'even bigger']) assert.deepEqual(run(thicker, said), [3.6, 4.2], said);
  for (const said of ['a bit more', 'A little more, please.', 'a little bit more', 'just a bit more', 'a bit thicker', 'still a bit too thin']) assert.deepEqual(run(thicker, said), [3.6, 4], said);
  for (const said of ['a little less', 'a bit less', 'less', 'not that much', 'not quite that much']) assert.deepEqual(run(thicker, said), [3.6, 3.3], said);

  assert.deepEqual(run('make the wall thinner', 'more', 'not that much'), [2.4, 1.8, 2.1]);
  assert.deepEqual(run('make the wall thinner', 'a bit more', 'even thinner'), [2.4, 2.2, 2]);
  assert.deepEqual(run(thicker, 'a little less', 'a little less', 'a bit more'), [3.6, 3.3, 3.1, 3.3], 'the way stays the same after going back');
  assert.deepEqual(run('make it longer', 'even longer'), [192, 224]);
  assert.deepEqual(run('make the wall 1 mm thicker', 'more'), [4, 5]);
  assert.deepEqual(run('make the wall 4 mm', 'a bit more'), [4, 4.4]);
  assert.deepEqual(run('make the length 161 mm', 'a bit more'), [161, 162], 'no more than the step before');
  assert.deepEqual(run('make the corners rounder', 'even rounder'), [4.8, 5.6]);
  assert.deepEqual(run('make the tilt angle bigger', 'more'), [36, 42]);
  assert.deepEqual(run('make the slot wider', 'even wider'), [0.6, 0.7]);
  assert.deepEqual(run('make the wall 0.25 inch', 'a little less'), [0.25, 0.18], 'the unit changed as well');

  for (const said of ['even longer', 'even thinner', 'still too thick', 'still too short', 'even rounder', 'a bit more?', 'no more', 'much more', 'even less', 'a bit more on the left', 'zoom in a bit more',
    'open it a bit more', 'one more', 'a bit', 'still', 'more holes']) assert.deepEqual(run(thicker, said), [3.6, null], said);
  for (const said of ['more', 'a bit more', 'a little less']) assert.deepEqual(run('make the wall 2 mm', said), [2, null], `${said}: thinner than 2 mm, or thicker?`);
  assert.deepEqual(run('make the wall 2 mm', 'even thinner'), [2, 1]);
  assert.deepEqual(run('make the wall 2 mm', 'not that much'), [2, 2.5]);
  assert.deepEqual(run('make the wall 2 mm thinner', 'even thinner'), [1, null], 'nothing would be left');
  assert.deepEqual(run('there are 5 ribs', 'more'), [5, null], 'never a count');
  assert.equal(steppedSize('more', p, { name: 'gone', way: 1, by: 1 }), null);
  assert.equal(stepMade('make the wall 3 mm', { param: 't', value: 3, unit: 'mm' }, p.params.t, null), null, 'nothing changed');
});

test('a size corrected within the sentence counts as last said', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'guess' });
  const p = withParams({ l: size('Overall length', 160), w: size('Overall width', 60), h: size('Overall height', 30), t: size('Wall thickness', 2), d: size('Hole diameter', 6), a: size('Tilt angle', 30, 'deg'), n: size('Rib count', 4, '') });
  const read = (said, unit = 'mm', asked = []) => quickEdits(said, p, unit, asked)?.map((l) => [l.param, l.value, l.unit]) ?? null;
  assert.deepEqual(quickEdits('make the length 170, no, 180', p), [{ param: 'l', value: 180, unit: 'mm', source: 'said', label: 'Overall length' }]);
  for (const slip of [', no, ', ', no wait, ', ', wait, ', ', sorry, ', ', I mean ', ' actually ', ', or rather ', ' no ', '... no, ', ' — no, no, ', ', oh sorry, um, ']) {
    const said = `make the length 170${slip}180`;
    assert.deepEqual(quickEdits(said, p)?.map((l) => [l.param, l.value, l.source]), [['l', 180, 'said']], said);
  }

  const cases = [
    ['make the wall 3 mm, no, 4 mm', ['t', 4, 'mm']],
    ['make the wall 3, no, 4 mm', ['t', 4, 'mm']],
    ['make the wall 3 mm thick, no, 4', ['t', 4, 'mm']],
    ['make the wall 3, no, 4 mm thick please', ['t', 4, 'mm']],
    ['make the wall 3 mm thick, no, 4 mm thick', ['t', 4, 'mm']],
    ['make the wall three millimeters, sorry, four', ['t', 4, 'mm']],
    ['make the length 170, no, 175, no, 180', ['l', 180, 'mm']],
    ['can you make the length 170, no, 180?', ['l', 180, 'mm']],
    ['length = 170, no, 180', ['l', 180, 'mm']],
    ["let's go with 170 for the length, no, 180", ['l', 180, 'mm']],
    ['give it 3 mm walls, no, 4 mm', ['t', 4, 'mm']],
    ['add 10 mm to the length, no, 20', ['l', 180, 'mm']],
    ['make the length 10 mm longer, actually 20 mm', ['l', 180, 'mm']],
    ['the hole radius is 4 mm, no, 5 mm', ['d', 10, 'mm']],
    ['set the tilt angle to 40 degrees, no, 45', ['a', 45, 'deg']],
    ['there are 5 ribs, no, 6', ['n', 6, '']],
    ['the length is 170, the width is 70, no, 65', ['l', 170, 'mm'], ['w', 65, 'mm']],
    ['the width and height are both 50, no, 40', ['w', 40, 'mm'], ['h', 40, 'mm']],
    ['it is 170 by 65 by 35, no, 32', ['l', 170, 'mm'], ['w', 65, 'mm'], ['h', 32, 'mm']],
    ['the wall is 3 mm, the length is actually 170', ['t', 3, 'mm'], ['l', 170, 'mm']],
  ];
  for (const [said, ...lines] of cases) assert.deepEqual(read(said), lines, said);
  assert.deepEqual(read('make the wall 3 mm, no, 4', 'in'), [['t', 4, 'mm']], 'the unit said once counts for both');
  assert.deepEqual(read('make the wall thickness half an inch, no, a quarter'), [['t', 0.25, 'in']]);
  assert.deepEqual(read('170, no, 165', 'mm', ['l']), [['l', 165, 'mm']]);

  for (const said of ['make the length 170, no holes', 'make the length 170, no, make a new lid', 'make the length 170, no, 40 for the width', 'make the length 170, no, the width 40',
    'make the wall 3 mm, no, 4 mm holes', 'make the wall 3 mm, no, 4 mm thicker', 'make the wall 3 mm, no, half', 'make the wall 3 mm, no, half a', 'make the wall 3 mm, no, 0 mm', 'make the wall 3 mm, no, -4 mm',
    'make the wall 3 mm, no, 45 degrees', 'make the length 170, no, 180 or 190', 'make the length 170, no', 'is the length 170, no, 180?', 'make the length 170. No, 180']) assert.equal(read(said), null, said);
});

test('"put the length back to 150" sets it, as "set the length to 150" does', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = withParams({ l: size('Overall length', 160), t: size('Wall thickness', 4), b: size('Box length', 170) });
  const read = (said, part = p) => quickEdits(said, part)?.map((x) => [x.param, x.value, x.unit]) ?? null;
  for (const [said, ...lines] of [
    ['put the length back to 150', ['l', 150, 'mm']],
    ['set the length back to 150 mm', ['l', 150, 'mm']],
    ['put the box length back to 150', ['b', 150, 'mm']],
    ['Change the box length back to 150', ['b', 150, 'mm']],
    ['can you bring the wall back to 3 mm please?', ['t', 3, 'mm']],
    ['bring the length back down to 150', ['l', 150, 'mm']],
    ['put the length back to 150, no, 155', ['l', 155, 'mm']],
    ['put the length back to 150 and make the wall 3 mm', ['l', 150, 'mm'], ['t', 3, 'mm']],
    ['make the wall 3 mm and put the length back to 150', ['t', 3, 'mm'], ['l', 150, 'mm']],
  ]) assert.deepEqual(read(said), lines, said);
  for (const said of ['move the holes back 5 mm', 'move the wall back to 5 mm', 'put the wall back 5 mm', 'set the back to 5 mm', 'put the lid back', "don't put the length back to 150",
    'put the wall back to 5 mm from the edge']) assert.equal(read(said), null, said);
  const back = withParams({ t: size('Wall thickness', 4), b: size('Back wall thickness', 5) });
  assert.equal(read('put the wall back to 3 mm', back), null, 'either wall may be meant');
});

test('"put the length back to what it was" gives the size from before its last change', () => {
  const size = (label, value, unit = 'mm', source = 'said') => ({ label, value, unit, source });
  const version = (l, t, more = {}) => withParams({ l, t: size('Wall thickness', t), d: size('Hole diameter', 6), ...more });
  const long = (value, unit) => size('Overall length', value, unit);
  const past = [version(long(150), 2), version(long(16, 'cm'), 3), version(long(170), 3)];
  const now = version(long(170), 4);
  const read = (said, part = now, steps = past) => {
    const line = sizeBefore(said, part, steps);
    return line && [line.param, line.value, line.unit];
  };
  for (const said of ['put the length back', 'Put the length back to what it was.', 'make the length what it was before', 'change the length back to how it was', 'set the length back to the old value',
    'bring the overall length back please', 'no, put the length back', 'can you put the length back to what it was?']) assert.deepEqual(read(said), ['l', 16, 'cm'], said);
  assert.deepEqual(read('change the wall back to what it was'), ['t', 3, 'mm']);
  for (const said of ['put the lid back', 'put the wall back', 'set the wall back', 'put the wall back to how it was', 'put it back', 'put the hole diameter back', 'put the width back',
    'put the length and the wall thickness back', 'move the length back', 'put the length back to the wall', 'put the length back?', 'put the length back to 150', "don't put the length back"]) assert.equal(read(said), null, said);

  const said = 'put the length back';
  assert.equal(read(said, now, []), null, 'it never changed');
  assert.equal(read(said, now, [version(long(17, 'cm'), 3)]), null, 'only its unit changed');
  assert.equal(read(said, now, [past[0], { ...past[1], partEnds: true }, past[2]]), null, 'that was another part');
  assert.deepEqual(read(said, now, [{ ...past[0], partEnds: true }, past[1], past[2]]), ['l', 16, 'cm']);
  assert.equal(read(said, now, [version(size('Overall length', 3, ''), 3)]), null, 'it was no length then');
  const two = { x: size('Slot length', 20), y: size('Arm length', 30) };
  assert.equal(read(said, withParams(two), [withParams({ x: size('Slot length', 10), y: size('Arm length', 10) })]), null, 'two lengths fit');

  const guess = (value) => version(size('Overall length', value, 'mm', 'guess'), 4, { w: size('Overall width', 50, 'mm', 'guess') });
  const part = guess(170);
  assert.deepEqual(applySizes(part, [sizeBefore(said, part, [guess(160)])], 170), [], 'the other guesses keep their size');
  assert.equal(part.params.l.value, 160);
});

test('"it" is the main thing of a part whose pieces have sizes of their own', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const made = (name, params, ...features) => ({ ...withParams(params), name, features });
  const body = (id, more = {}) => ({ id, type: 'extrude', ...more });
  const read = (said, p, ...more) => quickEdits(said, p, ...more)?.map((l) => [l.param, l.value]) ?? null;

  const boxSizes = { box_length: size('Box length', 160), box_width: size('Box width', 70), box_height: size('Box height', 40), lid_length: size('Lid length', 162), lid_thickness: size('Lid thickness', 3) };
  const box = made('Storage box', boxSizes, body('box', { label: 'Storage box' }), body('lid', { group: 'lid' }));
  const bracket = made('Shelf bracket with an arm', { bl: size('Base length', 80), bw: size('Base width', 40), al: size('Arm length', 60), aw: size('Arm width', 20), t: size('Base thickness', 5) }, body('plate', { group: 'base' }), body('arm', { group: 'arm' }));
  const bottle = made('Bottle with cap', { bh: size('Bottle height', 200), bd: size('Bottle diameter', 70), ch: size('Cap height', 20), cd: size('Cap diameter', 30), n: size('Neck height', 25) });
  const cases = [
    [box, 'make it 200 long', ['box_length', 200]],
    [box, 'make it 200 long and 80 wide', ['box_length', 200], ['box_width', 80]],
    [box, 'make it 200 mm long and 80 mm wide', ['box_length', 200], ['box_width', 80]],
    [box, 'make it 200 long, 80 wide and 50 high', ['box_length', 200], ['box_width', 80], ['box_height', 50]],
    [box, 'make it longer', ['box_length', 192]],
    [box, 'make it 10 mm longer', ['box_length', 170]],
    [box, 'make it twice as long', ['box_length', 320]],
    [box, "it's 200 long", ['box_length', 200]],
    [box, 'make the part 200 long', ['box_length', 200]],
    [box, 'make the storage box 200 long', ['box_length', 200]],
    [box, 'make the storage box wider', ['box_width', 84]],
    [box, 'the length of the part is 200 mm', ['box_length', 200]],
    [box, 'make it 200 long and the lid 4 mm thick', ['box_length', 200], ['lid_thickness', 4]],
    [box, 'the lid is 4 mm thick and it is 170 long', ['lid_thickness', 4], ['lid_length', 170]],
    [bracket, 'make it 100 long and 50 wide', ['bl', 100], ['bw', 50]],
    [bracket, 'make the whole thing 10 mm wider', ['bw', 50]],
    [bottle, 'make it 220 tall', ['bh', 220]],
    [bottle, 'make it 80 mm in diameter', ['bd', 80]],
    [bottle, 'make it 40 mm in radius', ['bd', 80]],
    [bottle, 'make it taller', ['bh', 240]],
  ];
  for (const [p, said, ...lines] of cases) assert.deepEqual(read(said, p), lines, `${p.name}: ${said}`);
  assert.deepEqual(quickEdits('make it 200 long', box), [{ param: 'box_length', value: 200, unit: 'mm', source: 'said', label: 'Box length' }]);

  const toClaude = [
    [box, 'make it 5 mm thick', 'make it thicker', 'make it bigger', 'make it 200', 'make it shorter', 'make the length 200', 'make this 200 long', 'make it 200 long at the back', "don't make it 200 long", 'make it 200 long and add a handle',
      'is it 200 long', 'make it 200 degrees long', 'make it 30 mm deep', 'make the storage box lid 200 long', "make the storage box's lid 200 long"],
    [bracket, 'make it 6 mm thick', 'make it thicker', 'make it 100 tall', 'make it 100 long and 50 tall'],
    [bottle, 'make it 220 long', 'make it longer'],
  ];
  for (const [p, ...all] of toClaude) for (const said of all) assert.equal(read(said, p), null, `${p.name}: ${said}`);
  assert.equal(read('make it 200 long', box, 'mm', ['lid_length']), null, 'it may be what Claude asked about');

  const lengths = (...labels) => Object.fromEntries(labels.map((label, i) => [`l${i}`, size(label, 160)]));
  const unclear = [
    made('Storage box', lengths('Box length', 'Storage box length')),
    made('Storage box', lengths('Box length', 'Tray length'), body('tray')),
    made('Hinge', lengths('Left leaf length', 'Right leaf length')),
    made('Nut and bolt', lengths('Nut length', 'Bolt length')),
    made('Phone stand', lengths('Phone length', 'Arm length')),
    made('Storage box', lengths('Box inner length', 'Lid length')),
  ];
  for (const p of unclear) for (const said of ['make it 200 long', 'make it longer', 'make the part 200 long']) assert.equal(read(said, p), null, `${p.name}, ${Object.values(p.params).map((x) => x.label)}: ${said}`);
  assert.equal(read('make it longer', made('Storage box', lengths('Length', 'Total length', 'Box length'))), null, 'two overall lengths');
  assert.deepEqual(read('make it 200 long', made('Storage box', lengths('Box length', 'Overall length'))), [['l1', 200]], 'the overall one goes first');
});

test('a short "is" after a name is read as "is" before a size, and stays a possessive before a noun', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const p = { ...withParams({ l: size('Overall length', 160), w: size('Overall width', 60), h: size('Overall height', 40), t: size('Wall thickness', 2), lid: size('Lid thickness', 3), d: size('Hole diameter', 5), a: size('Tilt angle', 30, 'deg') }), name: 'Stapler' };
  const read = (said, part = p, ...more) => quickEdits(said, part, ...more)?.map((x) => [x.param, x.value, x.unit]) ?? null;
  const both = (said) => [said, said.replaceAll("'", '’')];

  const cases = [
    ["the wall's 3 mm", ['t', 3, 'mm']],
    ["The wall's three mil.", ['t', 3, 'mm']],
    ["the width's 58", ['w', 58, 'mm']],
    ["the hole's 6 mm", ['d', 6, 'mm']],
    ["the hole's 6 mm in diameter", ['d', 6, 'mm']],
    ["the lid's 4 mm thick", ['lid', 4, 'mm']],
    ["the height's 45", ['h', 45, 'mm']],
    ["the tilt's 45 degrees", ['a', 45, 'deg']],
    ["yeah, the wall's 3 mm now", ['t', 3, 'mm']],
    ["no, the wall's 3 mm", ['t', 3, 'mm']],
    ["the length's about 165", ['l', 165, 'mm']],
    ["the length's more like 165 or so", ['l', 165, 'mm']],
    ["the part's 158 mm long", ['l', 158, 'mm']],
    ["the stapler's 158 mm long", ['l', 158, 'mm']],
    ["it's 158 long", ['l', 158, 'mm']],
    ["the wall's 1 mm too thick", ['t', 1, 'mm']],
    ["the width's 58, the height's 45 and the wall's 3 mm", ['w', 58, 'mm'], ['h', 45, 'mm'], ['t', 3, 'mm']],
  ];
  for (const [said, ...lines] of cases) for (const text of both(said)) assert.deepEqual(read(text), lines, text);
  for (const end of ['3 mm', '3 mm?', '40 mm', '40 mm?', '3 mm or 4 mm']) for (const said of both(`the wall's ${end}`)) assert.deepEqual(quickEdits(said, p), quickEdits(`the wall is ${end}`, p), said);
  assert.deepEqual(quickEdit("the wall's 3 mm", p), quickEdit('the wall is 3 mm', p));

  const toClaude = ["the wall's thickness is 3 mm", "the lid's 4 mm hole", "the wall's 6 mm hole", "the lid's 4 mm thick wall", "the wall's 3 mm and 6 mm holes", "the lid's 2 holes are 6 mm", "is the wall's 3 mm", "the wall's not 3 mm"];
  for (const said of toClaude) for (const text of both(said)) assert.equal(read(text), null, text);

  const twoWalls = withParams({ side: size('Side wall thickness', 2), back: size('Back wall thickness', 2) });
  for (const said of both("the wall's 3 mm")) assert.equal(read(said, twoWalls), null, 'which wall?');
});

test('a word for open or an angle keeps the pose of a design, unless it clearly says something else', () => {
  for (const text of [
    'show it open', 'Show it half open.', 'a box with a lid, show it half open please', 'half open', 'A case with the lid open',
    'a cabinet with its drawer pulled out 20 mm', 'I want to see it opened up', 'leave the door ajar', 'show the arm at an angle',
    'draw it with the lid at 45 degrees', 'a hinge standing at forty five degrees', 'Open it.', 'a tin with a lid, and open the lid',
    'I want the lid to be open', 'the flap should be open', 'show it in the open position', 'a folding knife, show it unfolded',
    'A box with a hinged lid. I want the lid at 45 degrees.', 'put the lid at 45 degrees', 'set the lid to 45 degrees', 'have the lid at 30 degrees',
    'I want the lid at an angle', 'A laptop opened to 120 degrees', 'make it open at 45 degrees', 'A box with a hinged lid, and the lid is open',
    'A box with a hinged lid, lid open', 'can you show it to me open', 'keep the arm at ninety degrees', 'a case, its doors are open', 'a cabinet, drawer pulled out',
    'show me an open treasure chest', 'make an open laptop', 'make me a laptop that is open', 'a treasure chest that is open', 'a laptop, open',
    'make a laptop and make it open', 'I want to see inside, so open the lid', 'a laptop opened 90 degrees', 'a laptop open at 100 degrees',
    'the lid should be at 45 degrees', 'the lid is at 45 degrees', 'with the lid tilted 30 degrees', 'with the lid raised', 'with the lid at a 45 degree angle',
    'a toolbox with the lid up', 'pull the drawer out', 'can you open the lid', 'I want you to open the lid', 'show how it looks when it is open',
    'a lid that can open to 90 degrees, shown at 30°', 'a lid that opens and is open now', 'a box with an open top and the drawer pulled out',
    "don't show it closed", 'not closed but open', 'not fully open', 'a box with thick walls open at 45 degrees', 'a cabinet with an open front door',
    // These can mean either, so what Claude made of them stands.
    'an open box with a lid', 'a phone stand at 60 degrees', 'the doors open to 90 degrees',
  ]) assert.equal(asksToSeeOpen(text), true, text);
  for (const text of [
    'a box with a hinged lid', 'a lid that opens', 'the lid can open to 90 degrees', 'I want the lid to open 110 degrees',
    'a box with an open top', 'leave the top open', 'a tray with the front left open', 'a cover that swings open', 'a clip with a latch that stays open',
    'the drawer slides out 80 mm', "don't show it open", 'do not leave the lid open', 'show it closed, not half open', 'show me how it opens',
    'a bracket with a hole at 45 degrees', 'keep it closed', 'a bottle opener', 'a crate with both ends open',
    'the lid should open to 90 degrees', 'it can be opened to 120 degrees', 'when the lid is open, the tray slides out',
    'a box, the top is open', 'a crate, one side open', 'a jar that is easy to open', 'a wedge to keep the door at 10 degrees', 'make a hole at 45 degrees',
    'put the holes at 45 degrees', 'I want the lid to go to 110 degrees', 'the lid is not open', 'a tray, open at the top', 'let the lid open',
    'a lid that opens 90 degrees', 'doors that open and close', 'a hinge that turns from 0 to 110 degrees', 'the arm rotates through ninety degrees',
    'you can open it to 90 degrees', 'do not show it with the lid open', "the lid shouldn't be open", 'a box with a 45 degree chamfer', 'a 90 degree bracket',
    'a lid with raised letters', 'a hinge with 110 degrees of travel', 'an open-ended spanner', 'a prop to hold the lid open', 'a cabinet with two doors',
    'a box 80 mm wide with a sliding drawer and a cut-out in the front', 'holes in the lid at 30 degrees', 'the lid can stop at 90 or 110 degrees', 'a lid that opens to 90 or 110 degrees',
  ]) assert.equal(asksToSeeOpen(text), false, text);
});

test('a note in brackets behind the name of a size is not needed to change it or ask for it', () => {
  const size = (label, value, unit = 'mm') => ({ label, value, unit, source: 'said' });
  const say = (params, words) => quickEdits(words, withParams(params), 'mm', [], '')?.map((l) => [l.param, l.value, l.label]) ?? null;
  const ask = (params, words) => sizeAsked(plainWords(words), withParams(params));

  const arm = { h: size('Base height (houses servo)', 50), d: size('Base diameter', 100), len: size('Shoulder to elbow (arm length)', 120), n: size('Rib count (per side)', 3, '') };
  const base = 'Base height (houses servo)';
  assert.deepEqual(say(arm, 'change the base height to 60'), [['h', 60, base]]);
  assert.deepEqual(say(arm, 'make the base taller'), [['h', 60, base]]);
  assert.deepEqual(say(arm, 'make the base 10 mm taller'), [['h', 60, base]]);
  assert.deepEqual(say(arm, 'make the base twice as tall'), [['h', 100, base]]);
  assert.deepEqual(say(arm, 'change the base height (houses servo) to 60'), [['h', 60, base]], 'typed as it is on screen');
  assert.deepEqual(say(arm, 'change the shoulder to elbow to 100'), [['len', 100, 'Shoulder to elbow (arm length)']]);
  assert.deepEqual(say(arm, 'there are 5 ribs'), [['n', 5, 'Rib count (per side)']]);
  for (const words of ['what is the base height', 'how tall is the base']) assert.equal(ask(arm, words), 'h', words);

  const box = { t: size('Wall height (outside)', 40), w: size('Box width (without the lid (2 mm) and fee', 80), k: size('Lid diameter (snug) (M4)', 30) };
  assert.deepEqual(say(box, 'set the wall height to 45'), [['t', 45, 'Wall height (outside)']]);
  assert.deepEqual(say(box, 'make the wall 5 mm shorter'), [['t', 35, 'Wall height (outside)']]);
  assert.deepEqual(say(box, 'change the box width to 90'), [['w', 90, box.w.label]], 'a note that was cut off');
  assert.deepEqual(say(box, 'change the lid diameter to 32'), [['k', 32, 'Lid diameter (snug)']]);
  assert.deepEqual(say(box, 'the lid radius is 20'), [['k', 40, 'Lid diameter (snug)']]);
  assert.equal(ask(box, 'how high is the wall'), 't');

  const bracket = { s: size('Hole spacing (centre to centre)', 45), e: size('Hole distance (from left edge)', 12), t: size('Plate thickness (steel)', 4) };
  const spacing = 'Hole spacing (centre to centre)';
  assert.deepEqual(say(bracket, 'change the hole spacing to 50'), [['s', 50, spacing]]);
  assert.deepEqual(say(bracket, 'increase the hole spacing by 5 mm'), [['s', 50, spacing]]);
  assert.deepEqual(say(bracket, 'the holes are 50 mm apart'), [['s', 50, spacing]]);
  assert.deepEqual(say(bracket, 'put the holes 15 mm from the left edge'), [['e', 15, 'Hole distance (from left edge)']]);
  assert.equal(ask(bracket, 'what is the hole spacing'), 's');
  assert.equal(ask(bracket, 'how far apart are the holes'), 's');
  assert.equal(ask(bracket, 'how thick is the plate'), 't');
});

test('sizes that differ only in their notes are left to Claude, unless the note is said', () => {
  const size = (label, value = 40) => ({ label, value, unit: 'mm', source: 'said' });
  const say = (part, words) => quickEdits(words, part, 'mm', [], '')?.map((l) => [l.param, l.value, l.label]) ?? null;
  const walls = withParams({ i: size('Wall height (inside)'), o: size('Wall height (outside)', 50) });
  for (const words of ['change the wall height to 60', 'make the wall taller', 'make the wall 5 mm taller']) assert.equal(say(walls, words), null, words);
  for (const words of ['what is the wall height', 'how tall is the wall']) assert.equal(sizeAsked(words, walls), null, words);
  assert.deepEqual(say(walls, 'change the inside wall height to 60'), [['i', 60, 'Wall height (inside)']]);
  assert.deepEqual(say(walls, 'change the wall height (outside) to 60'), [['o', 60, 'Wall height (outside)']]);
  assert.deepEqual(say(walls, 'make the outside wall 5 mm taller'), [['o', 55, 'Wall height (outside)']]);
  assert.equal(sizeAsked('what is the inside wall height', walls), 'i');
  assert.equal(sizeAsked('how tall is the outside wall', walls), 'o');

  const measured = withParams({ i: size('Wall height (inside)'), m: size('Wall height (measured)', 50) });
  assert.equal(say(measured, 'change the wall height to 60'), null, 'a note of filler words is a note too');

  const without = withParams({ h: size('Box height (without lid)') });
  assert.equal(say(without, 'change the box lid height to 60'), null, 'half a note is not that note');

  const plain = withParams({ h: size('Wall height'), i: size('Wall height (inside)', 38) });
  assert.deepEqual(say(plain, 'change the wall height to 60'), [['h', 60, 'Wall height']], 'one is called just that');
  assert.equal(say(plain, 'make that wall taller'), null);

  const lid = withParams({ h: size('Overall height'), l: size('Height (lid)', 8) });
  assert.deepEqual(say(lid, 'set the height to 60'), [['h', 60, 'Overall height']], 'never the lid');
  const pieces = { ...withParams({ b: size('Box height'), l: size('Height (lid)', 8) }), features: [{ id: 'lid', type: 'box' }] };
  assert.equal(say(pieces, 'set the height to 60'), null, 'the note says which piece it is');
  assert.deepEqual(say(withParams({ d: size('Hole (diameter)', 5) }), 'make the hole 1 mm wider'), [['d', 6, 'Hole (diameter)']]);
});

const guess = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
const block = (id, at, w, h, depth, more) => ({ id, type: 'extrude', at, depth, shape: { kind: 'rect', w, h }, ...more });
const editsOf = (part) => (said) => quickEdits(said, part)?.map((l) => [l.param, l.value]) ?? null;

test('a size of an arm changes at once by the name of its piece when its label says something else', () => {
  const plate = (id, group, at, len, angle) => ({ id, type: 'extrude', group, axis: '+Y', at, depth: 'plate_t', shape: { kind: 'slot', len, w: 36, angle } });
  const arm = {
    ...emptyPart(),
    name: 'Servo robot arm',
    params: { base_h: guess('Base height (houses servo)', 50), upper_len: guess('Shoulder to elbow', 120), fore_len: guess('Elbow to wrist pivot', 100), plate_t: guess('Arm plate thickness', 4) },
    features: [
      { id: 'base', type: 'cylinder', at: [0, 0, 0], d: 100, h: 'base_h' },
      plate('upper_horn', 'upper', [0, 31, 'base_h+54+upper_len/2'], 'upper_len+36', 90),
      plate('upper_idler', 'upper', [0, -29, 'base_h+54+upper_len/2'], 'upper_len+36', 90),
      plate('fore_horn', 'fore', ['fore_len/2-20', 48, 'base_h+54+upper_len'], 'fore_len-6', 0),
      // Its outline moves along with the forearm and stays as large as it is.
      { id: 'finger', type: 'extrude', group: 'jaw', at: [0, 0, 'base_h+upper_len'], depth: 6, shape: { kind: 'path', start: ['fore_len+44', 17], to: [['fore_len+87', 6], ['fore_len+117', 13]] } },
    ],
  };
  const edit = editsOf(arm);
  for (const said of ['make the upper arm 150 mm long', 'the upper arm is 150 mm long', 'the length of the upper arm is 150 mm']) assert.deepEqual(edit(said), [['upper_len', 150]], said);
  assert.deepEqual(edit('make the upper arm longer'), [['upper_len', 144]]);
  assert.deepEqual(edit('make the upper arm 10 mm shorter'), [['upper_len', 110]]);
  assert.deepEqual(edit('make the forearm 120 mm long'), [['fore_len', 120]]);
  assert.deepEqual(edit('make the upper arm 150 mm long and the forearm 120 mm long'), [['upper_len', 150], ['fore_len', 120]]);
  assert.equal(quickEdits('make the upper arm longer', arm)[0].label, 'Shoulder to elbow');
  for (const said of ['make the forearm as long as the upper arm', 'make the forearm the same length as the upper arm', 'Okay, the forearm should be just as long as the upper arm please.']) {
    assert.deepEqual(quickEdits(said, arm), [{ param: 'fore_len', value: 120, unit: 'mm', source: 'guess', label: 'Elbow to wrist pivot' }], said);
  }
  assert.deepEqual(edit('make the upper arm as long as the forearm'), [['upper_len', 100]]);
  for (const said of ['make the forearm as long as the base', 'make the forearm as wide as the upper arm', 'make the forearm as long as the forearm', 'make the forearm as long as the upper arm?', 'make a forearm as long as the upper arm', 'make the forearm as big as the upper arm']) assert.equal(edit(said), null, said);
  for (const said of ['make the arm longer', 'make the upper arm bigger', 'make the upper arm wider', 'make the upper arm bracket longer', 'make the upper horn longer', 'is the upper arm 150 mm long?', 'make the upper arm 10 mm higher']) assert.equal(edit(said), null, said);

  const follows = { ...arm, features: [...arm.features, block('cover', [0, 80, 0], 20, 5, 'upper_len')] };
  assert.equal(editsOf(follows)('make the upper arm longer'), null, 'the cover would get longer too');
  assert.equal(editsOf(follows)('make the forearm as long as the upper arm'), null, 'that size is not only its own');
  const twoSizes = { ...arm, params: { ...arm.params, end: guess('Elbow margin', 36) }, features: arm.features.map((f) => (f.group === 'upper' ? { ...f, shape: { ...f.shape, len: 'upper_len+end' } } : f)) };
  assert.equal(editsOf(twoSizes)('make the upper arm longer'), null, 'either size makes it longer');
  assert.equal(editsOf(twoSizes)('make the forearm as long as the upper arm'), null, 'which size is its length?');
});

test('a piece gets a length from another one at once by a difference or a share', () => {
  const link = (group, z, len, w) => block(`${group}_link`, [0, 0, z], len, w, 'plate_t', { group });
  const arm = {
    ...emptyPart(),
    name: 'Robot arm',
    params: { upper_len: guess('Shoulder to elbow', 120), fore_len: guess('Elbow to wrist', 90), plate_t: guess('Arm plate thickness', 4) },
    features: [link('upper', 0, 'upper_len+30', 30), link('fore', 50, 'fore_len', 30)],
  };
  const named = withParams({ upper_len: guess('Upper arm length', 120), fore_len: guess('Forearm length', 90) });
  const cases = [
    ['20 mm shorter than', 100], ['2 cm shorter than', 100], ['20 shorter than', 100], ['20 mm longer than', 140], ['an inch longer than', 145.4],
    ['half as long as', 60], ['twice as long as', 240], ['two thirds as long as', 80], ['80 percent as long as', 96],
    ['80 percent of', 96], ['80% of', 96], ['half', 60], ['10 percent longer than', 132], ['10% shorter than', 108], ['a quarter longer than', 150],
  ];
  for (const part of [arm, named]) {
    for (const [said, value] of cases) assert.deepEqual(editsOf(part)(`make the forearm ${said} the upper arm`), [['fore_len', value]], said);
    assert.deepEqual(editsOf(part)('Okay, the forearm should be 20 mm shorter than the upper arm please.'), [['fore_len', 100]]);
    for (const said of ['130 mm shorter than', '120 mm shorter than', '100 percent shorter than', 'shorter than', '20 degrees shorter than', 'two times longer than', 'half longer than', '3 as long as', '20 mm as long as', '20 mm of', '20 mm bigger than', '20 mm higher than', '20 mm wider than', 'twice as big as', 'half as wide as']) {
      assert.equal(editsOf(part)(`make the forearm ${said} the upper arm`), null, said);
    }
    for (const said of ['make the forearm 20 mm shorter than the tail', 'make the tail half as long as the upper arm', 'make the forearm 80 percent of the tail', 'make the forearm 20 mm shorter than the forearm', 'make the forearm 20 mm shorter than it is now', 'make the forearm 20 mm shorter than the upper arm?', 'is the forearm 20 mm shorter than the upper arm', 'make the forearm 20 mm shorter than the upper arm and the base']) {
      assert.equal(editsOf(part)(said), null, said);
    }
  }
  const [line] = quickEdits('make the forearm 1 shorter than the upper arm', arm, 'in');
  assert.deepEqual(line, { param: 'fore_len', value: 94.6, unit: 'mm', source: 'guess', label: 'Elbow to wrist' }, 'a bare number is in the unit on screen');

  const wide = { ...arm, params: { ...arm.params, upper_w: guess('Side to side', 30) }, features: [link('upper', 0, 'upper_len+30', 'upper_w'), arm.features[1]] };
  assert.equal(editsOf(wide)('make the forearm 80 percent of the upper arm'), null, 'its length or its width');
  assert.deepEqual(editsOf(wide)('make the forearm half as long as the upper arm'), [['fore_len', 60]]);

  const box = withParams({ a: guess('Lid width', 40), b: guess('Slot width', 20), t: guess('Lid thickness', 3), u: guess('Wall thickness', 2), h: guess('Post height', 50), i: guess('Base height', 30), l: guess('Base length', 200), k: guess('Rail length', 80) });
  for (const [said, line] of [
    ['make the lid 5 mm wider than the slot', ['a', 25]],
    ['make the slot 5 mm narrower than the lid', ['b', 35]],
    ['make the lid 1 mm thicker than the wall', ['t', 3]],
    ['make the wall half as thick as the lid', ['u', 1.5]],
    ['make the post 20 mm taller than the base', ['h', 50]],
    ['make the post 5 mm shorter than the base', ['h', 25]],
    ['make the rail 5 mm shorter than the base', ['k', 195]],
  ]) assert.deepEqual(editsOf(box)(said), [line], said);
  for (const said of ['make the base 5 mm shorter than the post', 'make the rail 5 mm shorter than the post', 'make the lid 80 percent of the slot']) assert.equal(editsOf(box)(said), null, said);
});

test('increase, reduce, decrease and extend change the one size of a piece at once', () => {
  const link = (group, z, len, more) => block(`${group}_link`, [0, 0, z], len, 30, 'plate_t', { group, ...more });
  const armOf = (upper, fore, features = [], params = {}, more = {}) => ({
    ...emptyPart(),
    name: 'Robot arm',
    params: { upper_len: guess('Shoulder to elbow', upper), fore_len: guess('Elbow to wrist', fore), plate_t: guess('Arm plate thickness', 4), ...params },
    features: [link('upper', 0, 'upper_len+30'), link('fore', 50, 'fore_len'), ...features],
    ...more,
  });
  const edit = editsOf(armOf(100, 100));
  for (const [said, line] of [
    ['increase the forearm by 20 mm', ['fore_len', 120]],
    ['reduce the forearm by 20 mm', ['fore_len', 80]],
    ['extend the forearm by 20 mm', ['fore_len', 120]],
    ['Can you increase the upper arm to 15 cm, please.', ['upper_len', 15]],
  ]) assert.deepEqual(edit(said), [line], said);
  assert.deepEqual(editsOf(armOf(120, 100))('decrease the upper arm to 80 mm'), [['upper_len', 80]]);
  assert.deepEqual(edit('reduce the upper arm to 80 mm and increase the forearm by 20 mm'), [['upper_len', 80], ['fore_len', 120]]);
  assert.equal(quickEdits('increase the forearm by 20 mm', armOf(100, 100))[0].label, 'Elbow to wrist');
  for (const said of ['increase the forearm to 80 mm', 'reduce the forearm by 100 mm', 'increase the forearm by 20 degrees', 'increase the forearm by 20', 'increase the arm by 20 mm', 'increase the forearm diameter by 20 mm', 'reduce the gap of the forearm to 3 mm', 'increase the forearm by 20 mm at the end', 'should I increase the forearm by 20 mm?', "don't increase the forearm by 20 mm"]) assert.equal(edit(said), null, said);

  const wide = armOf(100, 100, [], { fore_w: guess('Side to side', 30) });
  wide.features[1].shape = { kind: 'rect', w: 'fore_len', h: 'fore_w' };
  assert.equal(editsOf(wide)('increase the forearm by 20 mm'), null, 'its length or its width');
  const sliding = armOf(100, 100, [], {}, { joints: [{ id: 'reach', type: 'slide', group: 'fore', axis: '+X', min: 0, max: 50, now: 0 }] });
  assert.equal(editsOf(sliding)('extend the forearm by 20 mm'), null, 'it may slide out');
  assert.deepEqual(editsOf(sliding)('increase the forearm by 20 mm'), [['fore_len', 120]]);

  for (const [high, across] of [['Base height', 'Base diameter'], ['Floor to top', 'Across']]) {
    for (const [h, d] of [[50, 100], [50, 30]]) {
      const based = armOf(100, 100, [{ id: 'base', type: 'cylinder', at: [0, 0, 0], d: 'd', h: 'h' }], { h: guess(high, h), d: guess(across, d) });
      for (const said of ['increase the base by 10 mm', 'reduce the base to 25 mm', 'extend the base by 10 mm']) assert.equal(editsOf(based)(said), null, `${said}: ${high} ${h}, ${across} ${d}`);
    }
  }
  const shelf = { ...emptyPart(), name: 'Rack', params: { t: guess('Board', 18) }, features: [block('shelf', [0, 0, 0], 800, 200, 't')] };
  assert.equal(editsOf(shelf)('increase the shelf by 20 mm'), null, 'it may be about how wide it is');
});

test('a bare number sets the length of a long piece at once, for one piece and for several', () => {
  const link = (group, z, len) => block(`${group}_link`, [0, 0, z], len, 30, 'plate_t', { group });
  const arm = {
    ...emptyPart(),
    name: 'Robot arm',
    params: { upper_len: guess('Shoulder to elbow', 120), fore_len: guess('Elbow to wrist', 100), plate_t: guess('Arm plate thickness', 4), h: guess('Floor to top', 50), d: guess('Across', 100) },
    features: [link('upper', 100, 'upper_len+30'), link('fore', 150, 'fore_len'), { id: 'base', type: 'cylinder', at: [0, 0, 0], d: 'd', h: 'h' }],
  };
  const edit = editsOf(arm);
  for (const said of ['make the upper arm 150 mm', 'make the upper arm 150', 'set the upper arm to 150 mm', 'Okay, change the upper arm to 150 please.', 'the upper arm should be 150 mm', 'make the upper arm about 150 mm']) assert.deepEqual(edit(said), [['upper_len', 150]], said);
  for (const said of ['set the upper arm to 150 and the forearm to 120', 'make the upper arm 150 mm and the forearm 120 mm', 'make the upper arm 150 and the forearm 120', 'make the upper arm 150 mm long and the forearm 120']) assert.deepEqual(edit(said), [['upper_len', 150], ['fore_len', 120]], said);
  assert.deepEqual(edit('make the upper arm and the forearm 150'), [['upper_len', 150], ['fore_len', 150]]);
  assert.deepEqual(quickEdits('make the upper arm 15 cm', arm), [{ param: 'upper_len', value: 15, unit: 'cm', source: 'said', label: 'Shoulder to elbow' }]);
  assert.deepEqual(quickEdits('make the upper arm 6', arm, 'in').map((l) => [l.value, l.unit]), [[6, 'in']]);
  assert.deepEqual(edit('make the upper arm 40'), [['upper_len', 40]]);
  assert.deepEqual(edit('make the upper arm 10 mm long'), [['upper_len', 10]], 'the word for its kind makes it clear');

  for (const said of ['make the upper arm 5 mm', 'make the upper arm 39', 'make the upper arm 361', 'make the upper arm 150 and the forearm 5', 'make the upper arm and the forearm 5', 'make the upper arm 150 and the base 120']) assert.equal(edit(said), null, said);
  for (const said of ['make the base 60', 'set the base to 120 mm', 'make the arm 150', 'make the upper arm 150 degrees', 'make the upper arm half', 'should the upper arm be 150?', "don't make the upper arm 150", 'make the upper arm 150 mm from the base', 'make the upper arm bracket 150', 'make a forearm 150 mm']) assert.equal(edit(said), null, said);
  const wide = { ...arm, params: { ...arm.params, w: guess('Side to side', 30) }, features: arm.features.map((f) => (f.group === 'upper' ? { ...f, shape: { ...f.shape, h: 'w' } } : f)) };
  assert.equal(editsOf(wide)('make the upper arm 60'), null, 'its length or its width');
});

test('a piece gets a size of another piece at once when their labels say something else', () => {
  const rack = {
    ...emptyPart(),
    name: 'Rack',
    params: { a: guess('Left to right below', 800), b: guess('Left to right above', 600), s: { ...guess('Lower board', 25), source: 'said' }, t: guess('Upper board', 18), f: guess('Floor to front', 700), r: guess('Floor to rear', 650), w: guess('Post width', 45) },
    features: [
      block('lower_shelf', [0, 0, 100], 'a', 200, 's'),
      block('upper_shelf', [0, 0, 400], 'b', 200, 't'),
      block('front_leg', [0, -300, 0], 30, 40, 'f'),
      block('rear_leg', [0, 300, 0], 30, 40, 'r'),
      block('post', [500, 0, 0], 'w', 50, 900),
    ],
  };
  const edit = editsOf(rack);
  for (const [said, line] of [
    ['make the lower shelf as thick as the upper shelf', ['s', 18]],
    ['make the upper shelf the same thickness as the lower shelf', ['t', 25]],
    ['make the front leg as tall as the rear leg', ['f', 650]],
    ['make the rear leg as high as the front leg', ['r', 700]],
    ['make the rear leg as long as the front leg', ['r', 700]],
    ['make the front leg the same height as the rear leg', ['f', 650]],
    ['make the front leg as long as the post width', ['f', 45]],
  ]) assert.deepEqual(edit(said), [line], said);
  assert.equal(quickEdits('make the upper shelf as thick as the lower shelf', rack)[0].source, 'said');
  for (const said of ['make the front leg as wide as the rear leg', 'make the front leg as tall as the post', 'make the front leg as deep as the rear leg', 'make the front leg as tall as the leg', 'make the shelf as thick as the upper shelf', 'the front leg is not as tall as the rear leg']) assert.equal(edit(said), null, said);

  const wide = { ...rack, params: { d: guess('Front to back below', 200), e: guess('Front to back above', 150) }, features: [block('lower_shelf', [0, 0, 100], 800, 'd', 20), block('upper_shelf', [0, 0, 400], 800, 'e', 20)] };
  assert.deepEqual(editsOf(wide)('make the lower shelf as wide as the upper shelf'), [['d', 150]]);
});

test('a remark in brackets at the end of a label is not needed to name the size, and stays on screen', () => {
  const p = withParams({ h: guess('Base height (houses servo)', 50), l: guess('Overall length', 200) });
  for (const said of ['make the base 60 mm tall', 'the base height is 60 mm']) assert.deepEqual(quickEdits(said, p), [{ param: 'h', value: 60, unit: 'mm', source: 'said', label: 'Base height (houses servo)' }], said);
  assert.equal(p.params.h.label, 'Base height (houses servo)');

  for (const other of ['Hole diameter (outer)', 'Outer hole diameter']) {
    assert.equal(editsOf(withParams({ i: guess('Hole diameter (inner)', 5), o: guess(other, 9) }))('make the hole diameter 6 mm'), null, other);
  }
});

test('the size of the legs or the top of a table changes at once by the name of the piece', () => {
  const at = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => [`${x}*(span/2-30)`, `${y}*250`, 0]);
  const table = {
    ...emptyPart(),
    name: 'Side table',
    params: { span: guess('Side to side', 1000), floor: guess('Floor to top', 700), stock: guess('Timber', 40), slab: guess('Slab', 20) },
    features: [block('top', [0, 0, 'floor'], 'span', 600, 'slab'), block('legs', at, 'stock', 'stock', 'floor')],
  };
  const apart = { ...table, features: [{ ...table.features[0], group: 'top' }, ...at.map((spot, i) => block(`leg_${i + 1}`, spot, 'stock', 'stock', 'floor', { group: 'legs' }))] };
  for (const edit of [table, apart].map(editsOf)) {
    for (const said of ['make the legs 650 mm long', 'make the table legs 650 mm tall']) assert.deepEqual(edit(said), [['floor', 650]], said);
    assert.deepEqual(edit('make the legs 50 mm thick'), [['stock', 50]]);
    assert.deepEqual(edit('make the table top 1200 mm long'), [['span', 1200]]);
    assert.deepEqual(edit('make the top thicker'), [['slab', 24]]);
    for (const said of ['make the top wider', 'make the top shorter', 'make the table longer', 'make the legs bigger']) assert.equal(edit(said), null, said);
  }
  const railed = { ...table, features: [...table.features, block('rail', [0, 0, 600], 'span-100', 20, 60)] };
  assert.equal(editsOf(railed)('make the top longer'), null, 'the rail would get longer too');
  const unlike = { ...table, params: { ...table.params, low: guess('Floor to shelf', 300) }, features: [table.features[0], ...['floor', 'low'].map((h, i) => block(`leg_${i}`, at[i], 40, 40, h, { group: 'legs' }))] };
  assert.equal(editsOf(unlike)('make the legs longer'), null, 'which leg?');
});

test('the lid of a box changes at once only in a size that is its own', () => {
  const box = {
    ...emptyPart(),
    name: 'Box with a lid',
    params: { across: guess('Left to right', 120), front: guess('Front to back', 80), rise: guess('Floor to rim', 50), cap: guess('Rim to top', 6), side: guess('Wall thickness', 2) },
    features: [
      block('box', [0, 0, 0], 'across', 'front', 'rise', { hollow: { t: 'side', open: ['+Z'] } }),
      block('lid', [0, 0, 'rise'], 'across', 'front', 'cap', { group: 'lid' }),
      { id: 'knob', type: 'cylinder', group: 'knob', at: [0, 0, 'rise+cap'], d: 12, h: 10 },
    ],
  };
  const edit = editsOf(box);
  assert.deepEqual(edit('make the lid 8 mm thick'), [['cap', 8]]);
  assert.deepEqual(edit('make the box lid 8 mm tall'), [['cap', 8]]);
  for (const said of ['make the lid longer', 'make the lid wider', 'make the lid 100 mm wide', 'make the knob taller', 'make the lid 5 mm higher']) assert.equal(edit(said), null, said);
  const walls = { ...box, params: { ...box.params, across: guess('Lid width', 120) }, features: box.features.slice(1) };
  assert.equal(editsOf(walls)('make the lid longer'), null, 'its label calls that the width');
});

test('a thing and a number change its thickness at once only when no other size of it is nearer', () => {
  const stapler = {
    ...emptyPart(),
    name: 'Stapler',
    params: { length: guess('Overall length', 170), base_w: guess('Base width', 42), base_h: guess('Base thickness', 13), support_w: guess('Rear block width', 26) },
    features: [
      { id: 'base', type: 'extrude', axis: '+Y', both: true, depth: 'base_w', at: [0, 0, 0], round: 1.5, shape: { kind: 'path', start: ['-0.5*length', 0], to: [['0.5*length', 0], ['0.5*length', 'base_h*0.7'], ['-0.5*length', 'base_h']] } },
      block('support', [50, 0, 'base_h-1'], 40, 'support_w', '30-base_h'),
    ],
  };
  const shelf = {
    ...emptyPart(),
    name: 'Shelf with a lip',
    params: { long: guess('Left to right', 100), front: guess('Front to back', 60), t: guess('Shelf thickness', 8), lip: guess('Lip', 16) },
    features: [block('shelf', [0, 0, 0], 'long', 'front', 't'), block('lip', [0, 30, 0], 'long', 3, 'lip')],
  };
  const lamp = { // the size of its foot across is a plain number, and the foot has another name than its thickness
    ...emptyPart(),
    name: 'Lamp',
    params: { disc: guess('Foot thickness', 0.4) },
    features: [{ id: 'bottom', type: 'cylinder', at: [0, 0, 0], d: 90, h: 'disc' }, { id: 'pole', type: 'cylinder', at: [0, 0, 'disc'], d: 9, h: 200 }],
  };
  lamp.params.disc.unit = 'in';

  for (const [part, name, thickness, near, far] of [
    [stapler, 'base', 'base_h', [10, 15, 20], [26, 40, 60, 120, 200]],
    [shelf, 'shelf', 't', [6, 10, 16], [30, 55, 70, 100]],
    [lamp, 'foot', 'disc', [8, 12, 20], [40, 80, 100]],
  ]) {
    const edit = editsOf(part);
    const sayings = (mm) => [`make the ${name} ${mm} mm`, `set the ${name} to ${mm} mm`, `change the ${name} to ${mm} mm`, `the ${name} should be ${mm} mm`, `the ${name} is ${mm} mm`];
    for (const mm of near) for (const said of sayings(mm)) assert.deepEqual(edit(said), [[thickness, mm]], said);
    for (const mm of far) for (const said of [...sayings(mm), `increase the ${name} to ${mm} mm`]) assert.equal(edit(said), null, said);
    for (const said of [`make the ${name} 40 mm thick`, `make the ${name} thickness 40 mm`]) assert.deepEqual(edit(said), [[thickness, 40]], said);
  }
  assert.deepEqual(editsOf(stapler)('make the base 60 mm wide'), [['base_w', 60]]);
  assert.deepEqual(quickEdits('the base is 25 mm', stapler, 'mm', ['base_h'])?.map((l) => [l.param, l.value]), [['base_h', 25]], 'Claude asked for the thickness');
});

test('"there should be 6 feet" gives a step that is repeated another count at once', () => {
  const around = (count, more) => ({ circle: { count, axis: 'Z', center: [0, 0, 0], ...more } });
  const inRow = (count, step = [12, 0, 0]) => ({ linear: { count, step, centered: true } });
  const partOf = (features, params = {}) => ({ ...emptyPart(), params, features });
  const read = (part, said, question) => {
    const kept = structuredClone(part);
    const found = stepsCounted(said, part, question);
    assert.deepEqual(part, kept, 'the part itself stays');
    return found && [found.steps.map((f) => [f.id, [f.repeat].flat()[0].linear?.count ?? [f.repeat].flat()[0].circle.count]), countedSaid(found)];
  };

  const feet = { id: 'feet', type: 'cylinder', at: [40, 0, 0], d: 16, h: 8, repeat: around(6, { angle: 360 }) };
  const stool = partOf([{ id: 'seat', type: 'cylinder', at: [0, 0, 8], d: 100, h: 12 }, feet], { long: guess('Overall length', 100) });
  for (const [said, count, answer] of [
    ['There should be 4 feet.', 4, 'Four feet now.'],
    ['make it 8 feet', 8, 'Eight feet now.'],
    ['Make four feet instead of six.', 4, 'Four feet now.'],
    ['no, I want five feet', 5, 'Five feet now.'],
    ['Okay, add two more feet, please.', 8, 'Eight feet now.'],
    ['one more foot', 7, 'Seven feet now.'],
    ['remove five feet', 1, 'One foot now.'],
    ['Add another foot.', 7, 'Seven feet now.'],
    ['another foot', 7, 'Seven feet now.'],
    ['Okay, add an extra foot, please.', 7, 'Seven feet now.'],
    ['add an additional foot', 7, 'Seven feet now.'],
    ['Remove one of the feet.', 5, 'Five feet now.'],
    ['take away two of the feet', 4, 'Four feet now.'],
    ['get rid of one of the feet', 5, 'Five feet now.'],
    ['there should be twenty-four feet', 24, '24 feet now.'],
  ]) assert.deepEqual(read(stool, said), [[['feet', count]], answer], said);
  assert.deepEqual(stepsCounted('there should be 4 feet', stool).steps, [{ ...feet, repeat: around(4, { angle: 360 }) }], 'the circle stays full');
  for (const said of ['make it 6 feet long', 'make it 6 feet wide', 'make it 8 feet 2 inches', '8 feet', 'make four feet instead of five', 'there are 6 feet', 'remove six feet', 'there should be 0 feet', 'there should be 4.5 feet', 'should there be 4 feet?', 'there should be 4 ribs', 'I want 4 rubber feet', 'I want 4 feet of wire']) assert.equal(read(stool, said), null, said);
  for (const said of ['add another foot 10 mm from the edge', 'add another 5 mm foot', 'add another foot on the left', 'add another foot near the edge', 'add another foot here', 'add another seat', 'add another lid', 'should I add another foot?', 'remove the left one of the feet', 'remove one of the left feet', 'remove one of the feet on the left', 'remove this one of the feet', 'remove the other foot', 'remove one of them', 'remove six of the feet']) assert.equal(read(stool, said), null, said);
  assert.equal(read(stool, 'make it 8 feet', 'How long is the seat?'), null, 'an answer in feet');
  assert.deepEqual(quickEdits('make it 6 feet long', stool)?.map((l) => [l.param, l.value, l.unit]), [['long', 72, 'in']]);
  assert.equal(read(partOf([stool.features[0]]), 'make it 6 feet'), null, 'no feet, so it is the unit');

  const ribs = { ...block('rib_1', [0, 0, 5], 3, 20, 10), label: 'Cooling ribs', repeat: [inRow(5)] };
  const plate = partOf([block('plate', [0, 0, 0], 90, 40, 5), ribs]);
  assert.deepEqual(read(plate, 'I want six ribs'), [[['rib_1', 6]], 'Six ribs now.']);
  assert.deepEqual(read(plate, 'take away one of the ribs'), [[['rib_1', 4]], 'Four ribs now.']);
  const holed = partOf([plate.features[0], { id: 'holes', type: 'hole', axis: '-Z', at: [0, 0, 5], d: 4, depth: 'through', repeat: inRow(5) }]);
  assert.deepEqual(read(holed, 'add another hole'), [[['holes', 6]], 'Six holes now.']);
  assert.deepEqual(read(holed, 'remove two of the holes'), [[['holes', 3]], 'Three holes now.']);
  assert.equal(read(holed, 'Add another hole 10 mm from the edge.'), null, 'a place');
  assert.deepEqual(read(plate, 'make it 3 cooling ribs'), [[['rib_1', 3]], 'Three cooling ribs now.']);
  assert.deepEqual(stepsCounted('I want six ribs', plate).steps, [{ ...ribs, repeat: [inRow(6)] }], 'the spacing stays');

  for (const [why, repeat, more] of [
    ['a grid', [inRow(5), inRow(2, [0, 25, 0])]],
    ['a mirrored row', [inRow(5), { mirror: 'Y' }]],
    ['a list of places', undefined, { at: [[0, 0, 5], [12, 0, 5]] }],
    ['a row at several places', inRow(5), { at: [[0, -10, 5], [0, 10, 5]] }],
    ['a named count', inRow('n')],
    ['a part of a circle', around(5, { angle: 90 })],
    ['a hidden step', inRow(5), { off: true }],
  ]) assert.equal(read(partOf([plate.features[0], { ...ribs, repeat, ...more }], { n: { ...guess('Fins', 5), unit: '' } }), 'I want six ribs'), null, why);
  assert.equal(read(partOf([...plate.features, block('side_rib', [40, 0, 5], 3, 9, 10)]), 'I want six ribs'), null, 'two steps are called so');
  assert.equal(read(partOf(plate.features, { n: { ...guess('Rib count', 5), unit: '' } }), 'I want six ribs'), null, 'a size has that count');
});

test('the holes through what is counted get the same count', () => {
  const repeat = (count) => ({ circle: { count, axis: 'Z', angle: 360 } });
  const base = { id: 'base', type: 'cylinder', at: [0, 0, 5], d: 110, h: 30 };
  const feet = { id: 'feet', type: 'cylinder', at: [58, 0, 0], d: 18, h: 5, repeat: repeat(4) };
  const holes = { id: 'foot_holes', type: 'hole', axis: '-Z', at: [58, 0, 5], d: 4.5, depth: 'through', repeat: repeat(4) };
  const above = { id: 'arm_screws', type: 'hole', axis: '-Z', at: [[58, 0, 200], [30, 0, 200]], d: 3, depth: 4 };
  const counted = (features, said = 'there should be 6 feet') => stepsCounted(said, { ...emptyPart(), features });
  const both = counted([base, feet, holes, above]);
  assert.deepEqual(both.steps, [{ ...feet, repeat: repeat(6) }, { ...holes, repeat: repeat(6) }]);
  assert.equal(countedSaid(both), 'Six feet and six foot holes now.');
  assert.equal(countedSaid(counted([base, feet, holes], 'add another foot')), 'Five feet and five foot holes now.');
  assert.equal(countedSaid(counted([base, feet, holes], 'remove one of the feet')), 'Three feet and three foot holes now.');
  assert.equal(counted([base, feet, { ...holes, at: [30, 0, 5] }]).steps.length, 1, 'holes elsewhere stay');
  assert.equal(counted([base, feet, holes], 'there should be 6 foot holes'), null, 'the feet would stay behind');
  assert.equal(counted([base, feet, { ...holes, at: [[58, 0, 5], [0, 58, 5], [-58, 0, 5], [0, -58, 5]], repeat: undefined }]), null, 'holes in a list of places');
  assert.equal(counted([base, feet, { ...feet, id: 'pads', at: [58, 0, -2], h: 2 }]), null, 'pads under the feet');
});

test('the wall of a box is not as wide as the box', () => {
  const wall = { ...guess('Wall thickness', 3) };
  const params = { w: guess('Overall width', 40), h: guess('Overall height', 12), wall };
  const hollow = { ...emptyPart(), name: 'Box', params, features: [block('box', [0, 0, 0], 60, 'w', 'h', { hollow: { t: 'wall', open: ['+Z'] } })] };
  const cut = { ...emptyPart(), name: 'Box', params, features: [block('box', [0, 0, 0], '54+2*wall', 'w', 'h'), block('room', [0, 0, 'wall'], 54, 'w-2*wall', 'h', { op: 'cut' })] };
  for (const part of [hollow, cut]) for (const mm of [2, 4, 7, 10]) assert.deepEqual(editsOf(part)(`make the wall ${mm} mm`), [['wall', mm]], `${mm} mm`);
});

const seat = { id: 'seat', type: 'sheet', at: [5, 0, 40], t: 't', corners: 0.5, rows: [
  [[0, '-l/2', 0], ['w/2', '-l/2', 4], ['w', '-l/2', 0]],
  [[0, 'l/2', 6], ['w/2', 'l/2', 10], ['w', 'l/2', 6]],
] };
const seated = (...features) => ({ ...emptyPart(), params: { w: { ...guess('Overall width', 80), source: 'said' }, l: guess('Overall length', 60), t: guess('Thickness', 2) }, features: [clone(seat), ...features] });

test('a sheet reaches as far as its points, and half its thickness past them on each side', () => {
  const scope = scopeOf(seated());
  assert.deepEqual(spanOf(seat, scope), [82, 62, 12]);
  assert.deepEqual(spanOf(seat, { ...scope, t: 4 }), [84, 64, 14]);
  spanOf({ ...seat, rot: { axis: 'Z', deg: 90 } }, scope).forEach((v, k) => assert.ok(Math.abs(v - [62, 82, 12][k]) < 1e-9));
  assert.deepEqual(standsAt(seat, scope), [{ mid: [45, 0, 45], dir: [0, 0, 1] }]);
  assert.deepEqual(standsAt({ ...seat, repeat: { mirror: 'X' } }, scope).map(({ mid }) => mid), [[45, 0, 45], [-45, 0, 45]]);
});

test('half as big halves the points and the thickness of a sheet, not its corners, and undo and opening bring it back', () => {
  const part = seated({ ...clone(seat), id: 'plain', t: 2, rows: [[[-20, -10, 0], [20, -10, 4]], [[-20, 10, 0], [20, 10, 4]]] });
  const before = clone(part);
  assert.deepEqual(scaleWhole(part, 0.5), ['w', 'l', 't']);
  const [named, plain] = part.features;
  assert.deepEqual([named.t, named.corners, named.at], ['t', 0.5, [2.5, 0, 20]]);
  assert.deepEqual(spanOf(named, scopeOf(part)), [41, 31, 6]);
  assert.deepEqual(named.rows[1], [[0, 'l/2', 3], ['w/2', 'l/2', 5], ['w', 'l/2', 3]]);
  assert.deepEqual([plain.t, plain.corners, plain.rows], [1, 0.5, [[[-10, -5, 0], [10, -5, 2]], [[-10, 5, 0], [10, 5, 2]]]]);
  assert.deepEqual(withoutChange(part, before, part), before);

  const opened = emptyPart();
  for (const [param, size] of Object.entries(before.params)) applyLine(opened, { param, ...size });
  for (const feature of clone(before.features)) assert.equal(applyLine(opened, { feature }).kind, 'feature');
  assert.deepEqual(opened.features, before.features);
});

test('a sheet is moved and centered, and "thicker" never means how deep it curves', () => {
  const plate = { id: 'plate', type: 'extrude', at: [0, 0, 0], depth: 10, shape: { kind: 'rect', w: 200, h: 200 } };
  const part = { ...seated(), features: [plate, clone(seat)] };
  const after = (said) => {
    const steps = stepsMoved(said, part)?.steps;
    return steps && standsAt(steps[0], scopeOf(part))[0].mid;
  };
  assert.deepEqual(after('move the seat 5 mm to the left'), [40, 0, 45]);
  assert.deepEqual(after('center the seat'), [0, 0, 45]);

  const flat = { id: 'shade', type: 'sheet', t: 2, rows: [[[0, 0, 0], [50, 0, 0]], [[0, 50, 'rise'], [50, 50, 'rise']]] };
  assert.equal(quickEdits('make the shade 12 mm thick', { ...emptyPart(), params: { rise: guess('Curve', 10) }, features: [flat] }), null);
});
