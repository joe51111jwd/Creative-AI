// What the build report says of a screw that does not move as its thread does.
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

test('a negative rise is wrong, as a thread is right-handed', () => {
  one(clamp(-2), 'screw_turn', /rise of -2 mm .* always right-handed: send "rise":2$/);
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
