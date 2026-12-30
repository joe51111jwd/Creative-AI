// What the build report says of a screw that does not move as its thread does, or is too short for its way.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { screwProblems } from '../src/screw-check.js';
import { applyLine } from '../src/model.js';

const size = (value) => ({ label: 'x', value, unit: 'mm', source: 'guess' });
const thread = (group, more) => ({ id: `${group}_thread`, type: 'thread', group, axis: '+Z', at: [0, 0, 10], d: 20, pitch: 2, h: 20, depth: 1, ...more });
const groove = (group, more) => thread(group, { op: 'cut', gap: 0.3, ...more });
const hinge = (group, more) => ({ id: `${group}_turn`, group, axis: '+Z', at: [0, 0, 0], min: 0, max: 1080, now: 0, ...more });
const slide = (group, more) => ({ id: `${group}_slide`, type: 'slide', group, axis: '+Z', min: -50, max: 50, now: 0, ...more });
const partOf = (features, joints, ties = []) => ({ params: { pitch: size(2) }, features, joints, ties });

const lid = (rise, more, extra = []) => partOf([thread(undefined, { id: 'neck' }), groove('lid', more), ...extra], [hinge('lid', { rise })]);
const clamp = (rise, more, turn) => partOf([thread('screw', more)], [hinge('screw', { rise, ...turn })]);
const press = (ratio, { ridge, cut, turn, go, joints = ['screw_turn', 'nut_slide'] } = {}) => partOf(
  [thread('screw', ridge), groove('nut', cut)], [hinge('screw', turn), slide('nut', go)], [{ id: 'drive', joints, ratio }],
);

const quiet = (part, why) => assert.deepEqual(screwProblems(part), [], why);
function one(part, id, text) {
  const problems = screwProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], [id, 'warning']);
  assert.match(problems[0].text, text);
}

test('a lid and a clamp screw that follow their thread give nothing', () => {
  quiet(lid(2));
  quiet(lid('pitch', { pitch: 'pitch' }));
  quiet(lid('pitch*2', { pitch: '2*pitch' }));
  quiet(clamp(2.015), 'within 1 percent');
  quiet(clamp(2, { axis: '-X', at: [5, 0, 0] }, { axis: '+X' }), 'right-handed whichever way it points');
});

test('a wrong rise tells the right one', () => {
  one(clamp(9), 'screw_turn', /"screw_turn" has a rise of 9 mm .* pitch of 2 mm: send "rise":2$/);
  one(lid(9, { pitch: 'pitch' }), 'lid_turn', /rise of 9 mm .* pitch of 2 mm: send "rise":"pitch"$/);
  one(clamp(2.03), 'screw_turn', /rise of 2\.03 mm/);
  one(clamp(9, {}, { axis: [0, 0, 5] }), 'screw_turn', /send "rise":2$/);
});

test('a negative rise is wrong for a right-handed thread, and right for a left-handed one', () => {
  one(clamp(-2), 'screw_turn', /rise of -2 mm .* without "hand":"left" is right-handed: send "rise":2$/);
  const left = { hand: 'left' };
  quiet(clamp(-2, left));
  quiet(lid('-pitch', { ...left, pitch: 'pitch' }));
  quiet(clamp(2, { hand: 'right' }));
  one(clamp(2, left), 'screw_turn', /rise of 2 mm .* with "hand":"left" is left-handed: send "rise":-2$/);
  one(clamp(-9, { ...left, pitch: 'pitch*1' }), 'screw_turn', /pitch of 2 mm: send "rise":"-\(pitch\*1\)"$/);
});

test('a left-handed screw that turns in place moves its nut the other way', () => {
  const left = { ridge: { hand: 'left' }, cut: { hand: 'left' } };
  quiet(press('2/360', left));
  one(press('-2/360', left), 'screw_turn', /the wrong way for its thread, as .* is left-handed: send "ratio":"2\/360"$/);
  quiet(press('2/360', { ridge: left.ridge }), 'a nut that does not go on the screw');
  const both = clamp(9);
  both.features.push(thread('screw', { ...left.ridge, id: 'other', at: [0, 0, 40] }));
  quiet(both, 'a screw with a left and a right end');
});

test('a nut on a screw that turns in place moves one pitch for each turn', () => {
  quiet(press('-pitch/360'));
  quiet(press('2/360', { turn: { axis: '-Z' } }));
  quiet(press(-180, { joints: ['nut_slide', 'screw_turn'] }));
  one(press(-0.1), 'screw_turn', /"nut_slide" by tie "drive" with a ratio of -0\.1, which is 36 mm for each turn, .* pitch of 2 mm: send "ratio":"-2\/360"$/);
  one(press(0.1, { ridge: { pitch: 'pitch*1' }, turn: { axis: '-Z' } }), 'screw_turn', /send "ratio":"\(pitch\*1\)\/360"$/);
  one(press(-10, { joints: ['nut_slide', 'screw_turn'] }), 'screw_turn', /36 mm for each turn.*send "ratio":"-360\/2"$/);
});

test('a nut that moves the wrong way for its thread tells the right ratio', () => {
  const swapped = ['nut_slide', 'screw_turn'];
  const cases = [
    ['-2/360', '2/360', {}],
    ['-360/2', '360/2', { joints: swapped }],
    ['2/360', '-2/360', { turn: { axis: '-Z' } }],
    ['2/360', '-2/360', { go: { axis: '-Z' } }],
    ['360/2', '-360/2', { joints: swapped, go: { axis: '-Z' } }],
    ['-2/360', '2/360', { turn: { axis: '-Z' }, go: { axis: '-Z' } }],
  ];
  for (const [right, wrong, more] of cases) {
    quiet(press(right, more), right);
    one(press(wrong, more), 'screw_turn', new RegExp(`the wrong way for its thread.*: send "ratio":"${right}"$`));
  }
  quiet(press('2/360', { ridge: { repeat: { mirror: 'Z' } } }), 'a left-handed half');
  quiet(press('2/360', { cut: { op: 'add', gap: undefined } }), 'no groove');
  quiet(press('2/360', { go: { on: 'screw' } }), 'a nut that the screw carries');
});

test('the value to send mends the part', () => {
  for (const part of [clamp(9), clamp(-2), press('2/360'), press(-0.1), press(0.1, { ridge: { pitch: 'pitch*1' } }), press(-10, { joints: ['nut_slide', 'screw_turn'] })]) {
    const [{ text }] = screwProblems(part);
    const sent = JSON.parse(`{${text.split('send ')[1]}}`);
    const line = sent.rise ? { joint: { ...part.joints[0], ...sent } } : { tie: { ...part.ties[0], ...sent } };
    assert.notEqual(applyLine(part, line).kind, 'error');
    quiet(part, text);
  }
});

test('a screw of which the thread does not tell the travel gives nothing', () => {
  quiet(clamp(undefined), 'it may be held in place');
  quiet(lid(9, {}, [groove('lid', { id: 'other', pitch: 3 })]), 'two pitches');
  quiet(clamp(9, { pitch: 'gone' }), 'a pitch that is missing');
  quiet(clamp('gone'), 'a rise that is missing');
  quiet(clamp(9, { off: true }), 'a hidden thread');
  quiet(clamp(9, { at: [15, 0, 0] }), 'a thread beside the axis');
  quiet(clamp(9, { axis: '+X' }), 'a thread across the axis');
  quiet(clamp(9, { repeat: { mirror: 'Z' } }), 'a left-handed half');
  quiet({ params: {}, features: [] });
});

test('a tie that is no nut on a screw gives nothing', () => {
  quiet(press(-0.1, { cut: { op: 'add', gap: undefined } }), 'no groove');
  quiet(press(-0.1, { cut: { pitch: 3 } }), 'two pitches');
  quiet(press(-0.1, { go: { axis: '+X' } }), 'a slide across the axis');
  quiet(press(-0.1, { go: { on: 'screw' } }), 'a nut that the screw carries');
  quiet(press('gone'), 'a ratio that is missing');
});

test('a mistake in one joint does not hide that of another', () => {
  const part = clamp(9);
  part.features.push(thread('knob'));
  part.joints.push(hinge('knob', { rise: 'gone' }));
  one(part, 'screw_turn', /send "rise":2$/);
});

// A thread or lead screw from 0 to `long` and a nut of 10 mm, or a bought one of 15 mm, that go 60 mm along each other.
const turns = (more) => hinge('screw', { max: 60 * 180, ...more });
const nutAt = (z, more) => groove('nut', { at: [0, 0, z], h: 10, ...more });
const ridge = (long, more) => thread('screw', { at: [0, 0, 0], h: long, ...more });
const drive = (ratio) => [{ id: 'drive', joints: ['screw_turn', 'nut_slide'], ratio }];
const bought = (group, name, more) => ({ id: `${group}_bought`, type: 'bought', group, part: name, axis: '+Z', at: [0, 0, 0], ...more });

const movingNut = (long, turn, go) => partOf([ridge(long), nutAt(0)], [turns({ axis: '-Z', ...turn }), slide('nut', { min: 0, max: 100, ...go })], drive('pitch/360'));
// The screw goes up through a nut in the fixed body, so the nut gets to its lower end.
const movingScrew = (long, turn) => partOf([ridge(long, { at: [0, 0, 70 - long] }), nutAt(60, { group: undefined, id: 'nut_thread' })], [turns({ rise: 'pitch', ...turn })]);
const boughtPair = (long, turn) => partOf(
  [bought('screw', 'lead screw T8', { len: long }), bought('nut', 'lead screw nut T8', { at: [0, 0, 5] })],
  [turns({ axis: '-Z', max: 60 * 45, ...turn }), slide('nut', { min: 0, max: 100 })], drive('8/360'),
);

test('a screw that is long enough for the way of its nut gives nothing', () => {
  quiet(movingNut(65));
  quiet(movingScrew(65));
  quiet(boughtPair(67.5));
});

test('a nut that runs off a screw that is 15 mm too short tells what is missing', () => {
  one(movingNut(50), 'screw_turn', /the nut "nut_thread" off the \+Z end of the thread of "screw_thread": at 10800 degrees, the upper end of its way, 15 mm of thread are missing .*"h":65 in all, or send "max":8100 for the joint$/);
  one(movingScrew(50), 'screw_turn', /off the -Z end of .*at 10800 degrees.* 15 mm .*"h":65 in all, or send "max":8100 for the joint$/);
  one(boughtPair(52.5), 'screw_turn', /the nut "nut_bought" off the \+Z end of .*"screw_bought": at 2700 degrees.* 15 mm .*"len":67\.5 in all, or send "max":2025 for the joint$/);
});

test('a screw that takes the limit from the report is long enough', () => {
  quiet(movingNut(50, { max: 8100 }));
  quiet(movingScrew(50, { max: 8100 }));
  quiet(boughtPair(52.5, { max: 2025 }));
});

test('the lower end of the way counts too, and only as far as the joints really go', () => {
  one(movingNut(65, { min: -1800 }, { min: -20 }), 'screw_turn', /off the -Z end of .*at -1800 degrees, the lower end of its way, 5 mm .*"h":70 in all, or send "min":-900 for the joint$/);
  quiet(movingNut(50, {}, { max: 45 }), 'the slide stops it');
  assert.equal(screwProblems(movingNut(50, { min: -1800 }, { min: -20 })).length, 2);
});

test('a tied screw that slides through its nut is too short in the same way', () => {
  const carried = (long) => partOf(
    [ridge(long, { at: [0, 0, 70 - long] }), nutAt(60, { group: undefined, id: 'fixed_nut' })],
    [turns({ on: 'plate' }), slide('plate', { min: 0, max: 100 })], [{ id: 'drive', joints: ['screw_turn', 'plate_slide'], ratio: 'pitch/360' }],
  );
  const turningNut = (long) => partOf(
    [ridge(long, { at: [0, 0, 70 - long] }), nutAt(60)],
    [slide('screw', { min: 0, max: 100 }), hinge('nut', { max: 10800 })], [{ id: 'drive', joints: ['nut_turn', 'screw_slide'], ratio: 'pitch/360' }],
  );
  for (const [made, id] of [[carried, 'screw_turn'], [turningNut, 'nut_turn']]) {
    quiet(made(65), id);
    one(made(50), id, /off the -Z end .* 15 mm .*"max":8100/);
  }
});

test('a bought nut that is fastened to its carriage is found', () => {
  const part = boughtPair(52.5);
  part.joints[1] = slide('carriage', { id: 'nut_slide', min: 0, max: 100 });
  part.joints.push({ id: 'nut_fixed', type: 'fixed', group: 'nut', on: 'carriage' });
  one(part, 'screw_turn', / 15 mm /);
});

test('a nut or screw of which the length cannot be told gives nothing', () => {
  const broken = (part, i, more) => ({ ...part, features: part.features.map((f, k) => (k === i ? { ...f, ...more } : f)) });
  quiet(broken(movingNut(50), 0, { h: 'gone' }));
  quiet(broken(movingNut(50), 1, { h: 'gone' }));
  quiet(broken(boughtPair(50), 0, { len: undefined }));
  quiet(broken(boughtPair(50), 1, { type: 'cylinder', d: 20, h: 15 }));
  quiet(lid(2, {}, []), 'on its jar');
  const off = lid(2);
  off.joints[0].max = 7200;
  quiet(off, 'a lid is meant to come off');
});
