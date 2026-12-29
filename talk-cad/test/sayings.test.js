// Every example in the list of what you can say does something, whenever it is listed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE } from '../src/example.js';
import * as model from '../src/model.js';
import { ALL_RIGHT, SAYINGS, STARTS, sayingsFor } from '../src/sayings.js';
import * as sides from '../src/sides.js';
import { appWith } from './commands.js';

const commandsWith = (state) => appWith(state).runs;

const body = { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 20, h: 20 } };
const lid = { ...body, id: 'cover', group: 'lid' };
const joint = { id: 'lid_joint', group: 'lid', at: [0, 0, 0], axis: '+X', min: 0, max: 90, now: 0 };
const partWith = (features, joints = []) => ({ ...model.emptyPart(), params: { wall: { value: 2, unit: 'mm', label: 'Wall thickness', source: 'said' } }, features, joints });
const STATES = [
  { part: partWith([body]), pieces: 1, earlier: [{ name: 'Phone stand' }] },
  { part: partWith([body]), pieces: 1, recording: true, mode: 'live' },
  { part: partWith([body, lid]), pieces: 2, units: 'in', faults: [{ overlap: { groups: ['', 'lid'], deep: 10 } }] },
  { part: partWith([body, lid], [{ ...joint, type: 'hinge' }]), pieces: 2, recording: true, mode: 'live', lit: true, retry: true, micOn: true, past: [{}, {}] },
  { part: partWith([body, lid], [{ ...joint, type: 'slide' }]), pieces: 2, mode: 'live', waiting: [{ who: 'person', text: 'add a hole', fresh: true }] },
  { part: model.emptyPart(), pieces: 0 },
  { part: model.emptyPart(), pieces: 0, example: true },
  { part: partWith([{ ...body, group: 'case' }, { ...lid, group: 'top_lid' }, { ...body, id: 'knob', group: 'knob', off: true }]), pieces: 2 },
  { part: partWith([body, lid], [{ ...joint, type: 'hinge' }]), pieces: 2, player: {} },
  { part: partWith([body, { ...lid, off: true }]), pieces: 1, inside: true },
  { part: partWith([body, { ...lid, group: 'top_lid' }]), pieces: 2, out: ['top_lid'] },
  { part: { ...partWith([body]), params: { wall: { value: 2, unit: 'mm', label: 'Wall thickness', source: 'said', conflict: { value: 3, unit: 'mm', source: 'ruler' } } } }, pieces: 1 },
  { part: partWith([body, { ...body, id: 'tray', group: 'drawer' }, { ...lid, group: 'top_lid' }], [{ ...joint, group: 'top_lid', type: 'hinge' }, { ...joint, id: 'drawer_joint', type: 'slide', group: 'drawer' }]), pieces: 3 },
  { part: { ...partWith([{ ...body, depth: 'wall' }]), params: { wall: { value: 2, unit: 'mm', label: 'Wall thickness', source: 'guess' } } }, pieces: 1 },
  { part: { ...partWith([body]), params: { ...partWith([]).params, length: { value: 120, unit: 'mm', label: 'Overall length', source: 'said' } } }, pieces: 1 },
  { part: partWith([body, { ...lid, group: 'shoulder' }], [{ ...joint, id: 'shoulder_joint', group: 'shoulder', type: 'hinge', min: -45, max: 60 }]), pieces: 2 },
  { part: { ...partWith([body, { ...body, id: 'upper', group: 'upper_arm' }, { ...body, id: 'fore', group: 'forearm' }], [{ ...joint, id: 'shoulder', group: 'upper_arm', type: 'hinge', min: -90 }, { ...joint, id: 'elbow', group: 'forearm', type: 'hinge', min: -60, max: 60, now: 30 }]), name: 'Desk lamp' }, pieces: 3 },
];
const wheels = ['small', 'big'].map((group) => ({ ...joint, id: `${group}_turn`, group, type: 'hinge', axis: '+Z', min: -360, max: 360 }));
const GEARED = { part: { ...partWith([body, ...wheels.map(({ group }) => ({ ...body, id: `${group}_gear`, group }))], wheels), ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: -0.5 }] }, pieces: 3 };

const ARM = { part: partWith([body, { ...lid, group: 'upper_arm' }, { ...body, id: 'fore', group: 'forearm' }], [{ ...joint, id: 'shoulder', group: 'upper_arm', type: 'hinge' }, { ...joint, id: 'elbow', group: 'forearm', on: 'upper_arm', type: 'hinge' }]), pieces: 3 };

const BUYS = { part: partWith([body, { id: 'servo', type: 'bought', group: 'motor', part: 'servo micro', at: [0, 0, 0] }]), pieces: 2 };
const LIFTS = { part: partWith([body, { ...body, id: 'link', group: 'arm' }, { id: 'servo', type: 'bought', group: 'motor', part: 'servo micro', axis: '-Y', at: [0, 14, 0] }], [{ ...joint, id: 'arm_turn', group: 'arm', type: 'hinge', axis: '-Y' }]), pieces: 3 };
const ASKING = { part: model.emptyPart(), pieces: 0, asks: 'How wide is it?' };
const UNDONE = { part: partWith([body]), pieces: 1, future: [partWith([body, lid])] };

const slot = { ...body, id: 'cable_slot', op: 'cut', shape: { kind: 'rect', w: 4, h: 4 }, at: [5, 0, 0] };
const SLOTTED = { part: partWith([body, slot, lid], [{ ...joint, type: 'hinge' }]), pieces: 2 };

const LETTERS = ['put JAMES 24 on the front in raised letters', 'give it a screw lid']; // Claude makes these

test('every listed example is a command or a change of size', () => {
  const seen = new Set();
  for (const state of [...STATES, ARM, GEARED, BUYS, LIFTS, UNDONE, SLOTTED, ASKING]) {
    const { runs, listed, now } = appWith(state);
    for (const example of SAYINGS.flatMap(({ examples }) => examples)) {
      const words = example.words ?? example;
      if (listed.some(({ examples }) => examples.includes(typeof words === 'function' ? words(now) : words))) seen.add(example);
    }
    assert.ok(!runs('open sesame'));
    for (const { group, examples } of listed) {
      for (const words of examples) {
        if (STARTS.includes(words)) { // Claude makes these
          assert.equal(runs(words), false, words);
          continue;
        }
        assert.ok(runs(words) || model.quickEdits(words, state.part) || model.guessesConfirmed(words, state.part) || model.stepsMoved(words, state.part) || (state.mode === 'live' && sides.movementWords(words)) || model.wholeFactor(words, state.part) || model.wholeToSize(words, state.part, state.units) || LETTERS.includes(words), `${group}: "${words}"`);
      }
    }
  }
  for (const example of SAYINGS.flatMap(({ examples }) => examples)) assert.ok(seen.has(example), `never listed: ${example.words ?? example}`);
});

test('a command after "yeah" or "great" is followed at once, unless "yeah" answers Claude', () => {
  const state = STATES[3];
  const { runs, splits } = appWith(state);
  const answering = appWith({ ...state, asks: 'Is the lid flat?' });
  const telling = appWith({ ...state, asks: 'How high is it?' });
  for (const [rest, called] of [['undo that', 'undo'], ['show me the back', 'turn back'], ['hide the lid', 'hideSteps'], ['open it', 'swing'], ['save it as an STL', 'saveAloud']]) {
    for (const start of ['yeah,', 'then', 'great, now', 'right,']) assert.ok(String(runs(`${start} ${rest}`)).includes(called), `${start} ${rest}`);
    assert.equal(answering.runs(`yeah, ${rest}`), false, rest);
    assert.ok(answering.runs(`great, ${rest}`), rest);
    assert.ok(telling.runs(`yeah, ${rest}`), rest);
  }
  assert.deepEqual(splits('yeah, undo that and make the wall 3 mm'), ['undo that', 'make the wall 3 mm']);
  assert.equal(answering.splits('yeah, undo that and make the wall 3 mm'), null);
  for (const words of ['yeah', 'right', 'right side']) assert.equal(runs(words), false, words);
});

test('an undo after an "oops", a wish or a verdict is one undo, and a plain "sorry" or a wish for the design is none', () => {
  const state = STATES[3];
  const { splits, runs } = appWith(state);
  const answering = appWith({ ...state, asks: 'Is the lid flat?' });
  for (const words of ['oops, undo that', 'sorry, undo that', 'I want to undo that', 'just undo that', 'let me undo that', "that's wrong, undo that", 'That was wrong. Undo that.', 'no, that is wrong, undo that', "that's not what I meant, undo that", "that's wrong, undo that, it was better before"]) {
    assert.deepEqual(splits(words), ['undo that', null], words);
    assert.deepEqual(answering.splits(words), ['undo that', null], words);
  }
  assert.deepEqual(splits("that's wrong, undo that and make the wall 3 mm"), ['undo that', 'make the wall 3 mm']);
  assert.equal(runs('I want to hide the lid'), 'hideSteps');
  for (const words of ['sorry', 'oops', "that's wrong", "that's wrong, open the lid", 'I want to make the lid open', 'just the lid', 'let me open the lid']) assert.equal(splits(words), null, words);
  assert.equal(answering.splits("yeah, that's wrong, undo it"), null);
});

test('what an arm can lift is told by one command, and listed only when a servo carries it', () => {
  const listed = (state) => listedIn(state).includes('how much can it lift');
  for (const said of ['How much can it lift?', 'how much weight can it lift', 'how much can the arm carry', 'How strong is it?', 'is the servo strong enough']) {
    assert.equal(commandsWith(LIFTS)(said), 'sayLift', said);
    assert.equal(commandsWith(ARM)(said), false, `${said}, without a servo`);
  }
  for (const said of ['how much can it lift and make it stronger', 'how strong is the motor', 'how much can the body carry']) assert.equal(commandsWith(LIFTS)(said), false, said);
  assert.ok(listed(LIFTS));
  assert.ok(!listed(ARM));
});

test('a group is listed only when it has something to say', () => {
  const groups = (i) => appWith(STATES[i]).listed.map(({ group }) => group);
  assert.deepEqual(groups(0), ['Sizes', 'All of it', 'Units', 'View', 'Steps', 'Letters and threads', 'Checking', 'Reading aloud', 'Name', 'Saving', 'Opening', 'Start again']);
  assert.deepEqual(groups(1), ['Sizes', 'All of it', 'Units', 'View', 'Steps', 'Letters and threads', 'Showing a movement', 'Looking', 'Measuring', 'Checking', 'Reading aloud', 'Light', 'Name', 'Saving', 'Opening', 'Start again', 'Recording']);
  assert.deepEqual(groups(2), ['Sizes', 'All of it', 'Units', 'View', 'Pieces', 'Steps', 'Letters and threads', 'Checking', 'Reading aloud', 'Name', 'Saving', 'Opening', 'Start again']);
  assert.deepEqual(groups(3), SAYINGS.map(({ group }) => group).filter((group) => !['Start with', 'Hiding', 'Playing', 'Buying', 'Question'].includes(group)));
  assert.deepEqual(groups(5), ['Start with', 'Units', 'Reading aloud', 'Opening']);
  assert.deepEqual(groups(7), ['Sizes', 'All of it', 'Units', 'View', 'Pieces', 'Hiding', 'Steps', 'Letters and threads', 'Checking', 'Reading aloud', 'Name', 'Saving', 'Opening', 'Start again']);
});

test('without a model the list has ways to begin, and nothing about sizes, undo or the view', () => {
  const groups = sayingsFor({ building: true, metric: true, listening: true });
  assert.deepEqual(groups[0], { group: 'Start with', examples: STARTS.slice(0, 3) });
  assert.deepEqual(groups.slice(1).map(({ group }) => group), ['Units', 'Reading aloud', 'Mic', 'Opening']);
  assert.ok(!sayingsFor({ metric: true }).some(({ group }) => group === 'Start with'), 'only recording');
});

test('the example has sizes and views, and undo only after a change', () => {
  const undoing = (more) => appWith({ ...STATES[0], example: true, ...more }).listed.find(({ group }) => group === 'Undo')?.examples;
  const { listed } = appWith({ ...STATES[0], example: true });
  assert.ok(['Sizes', 'View'].every((name) => listed.some(({ group }) => group === name)));
  assert.ok(!listed.some(({ group }) => group === 'Start with'));
  assert.equal(undoing(), undefined);
  assert.deepEqual(undoing({ past: [{}] }), ['undo that', 'what did you change']);
  assert.deepEqual(undoing({ past: [{}, {}] }), ['undo the last two changes', 'what did you change']);
  const waiting = [{ who: 'person', text: 'add a hole', fresh: true }];
  assert.deepEqual(undoing({ waiting }), ['undo that', 'never mind']);
  assert.deepEqual(undoing({ waiting, past: [{}] }), ['undo the last two changes', 'what did you change', 'never mind']);
});

test('"mute" and the like turn the mic off, only as the whole sentence', () => {
  const { runs, splits } = appWith(STATES[3]);
  for (const words of ['stop listening', 'mic off', 'Mute.', 'mute the mic', 'Okay, mute the microphone please', 'mute yourself', 'don’t listen', 'do not listen']) assert.equal(runs(words), 'turnMicOff', words);
  for (const words of ['mute button on the left side', 'a mute switch', 'mute the mic hole', "don't listen to that", 'mute and volume buttons on the side', 'mute, volume and power buttons']) {
    assert.equal(runs(words), false, words);
    assert.equal(splits(words), null, words);
  }
});

test('"unmute" and the like turn the mic on, only as the whole sentence and when nothing on the part has such a name', () => {
  const ways = ['unmute', 'Unmute the mic', 'mic on', 'turn on the mic', 'turn the microphone on', 'Okay, turn the mic back on please', 'start listening', 'start listening again', 'listen to me'];
  for (const state of STATES) for (const words of ways) assert.equal(appWith(state).runs(words), 'turnMicOn', words);
  const { runs, splits } = appWith(STATES[0]);
  for (const words of ['unmute button on the left side', 'put the mic on the lid', 'listen to me, the lid is too thin']) {
    assert.equal(runs(words), false, words);
    assert.equal(splits(words), null, words);
  }

  const named = [{ ...body, id: 'mic' }, { ...body, label: 'Mic hole' }, { ...body, group: 'microphone' }, { ...body, id: 'mics' }].map((step) => partWith([body, step]));
  const sized = { ...partWith([body]), params: { mic_d: { value: 9, unit: 'mm', label: 'Mic diameter', source: 'said' } } };
  for (const part of [...named, sized]) {
    assert.equal(appWith({ part, pieces: 1 }).runs('turn on the mic'), false);
    assert.equal(appWith({ part, pieces: 1 }).runs('unmute'), 'turnMicOn');
  }
  assert.equal(appWith({ part: partWith([{ ...body, id: 'mute_button' }]), pieces: 1 }).runs('unmute'), false);

  const asked = (asks) => appWith({ part: partWith([body]), pieces: 1, asks }).runs('mic on');
  assert.equal(asked('What should the label say?'), false);
  assert.equal(asked('How thick is the wall?'), 'turnMicOn');
});

const having = (words) => STATES.flatMap((state, i) => (appWith(state).listed.some(({ examples }) => examples.includes(words)) ? [i] : []));

const sizesOf = (all) => Object.fromEntries(Object.entries(all).map(([name, [label, value, unit = 'mm']]) => [name, { label, value, unit, source: 'said' }]));
const partOf = (all, features = [body]) => ({ ...partWith(features), params: sizesOf(all) });
const sizeExamples = (state) => {
  const { now } = appWith(state);
  return [now.size, now.askSize].map((words) => words || null);
};

test('the size examples name a size of this very part, and change or tell exactly that one', () => {
  const arm = { joints: ['Joint count', 3, ''], bend: ['Elbow bend', 30, 'deg'], base: ['Base diameter', 80], fore: ['Forearm length', 120] };
  const box = { inner: ['Height (inside)', 28], hole: ['Cable hole from back edge', 14], wall: ['Wall thickness', 2] };
  const cases = [
    [arm, 'base', 'mm', 'make the base diameter 100 mm', 'what is the base diameter'],
    [arm, 'base', 'in', 'make the base diameter 3 1/2 in', 'what is the base diameter'],
    [box, 'wall', 'mm', 'make the wall thickness 2.5 mm', 'what is the wall thickness'],
    [box, 'wall', 'in', 'make the wall thickness 3/32 in', 'what is the wall thickness'],
  ];
  for (const [sizes, name, units, change, ask] of cases) {
    const state = { part: partOf(sizes), pieces: 1, units };
    assert.deepEqual(sizeExamples(state), [change, ask]);
    assert.ok([change, ask].every((words) => listedIn(state).includes(words)));
    const lines = model.quickEdits(change, state.part, units);
    assert.deepEqual(lines.map((l) => [l.param, model.formatSize(l.value, l.unit)]), [[name, change.replace(/^\D+/, '')]]);
    assert.equal(commandsWith(state)(change), false, 'no command takes it first');
    assert.equal(model.sizeAsked(ask, state.part), name);
    assert.equal(commandsWith(state)(ask), 'sayKnownSize');
  }
});

test('without a length that the commands take, no size example is listed', () => {
  for (const sizes of [{}, { holes: ['Number of holes', 4, ''] }, { tilt: ['Tilt', 20, 'deg'] }, { drop: ['Drop', 0] }]) {
    for (const units of ['mm', 'in']) assert.deepEqual(sizeExamples({ part: partOf(sizes), pieces: 1, units }), [null, null], JSON.stringify(sizes));
  }
  const twice = partOf({ a: ['Rib height', 5], b: ['Rib height', 8], c: ['Rib spacing on top', 20] });
  assert.deepEqual(sizeExamples({ part: twice, pieces: 1 }), ['make the rib spacing on top 25 mm', 'what is the rib spacing on top'], 'two sizes with one name are passed over');
});

test('the value of a size example is always another one, and round', () => {
  for (const value of [0.4, 1, 3, 4.9, 7.25, 12, 35, 99, 250, 1800]) {
    for (const [units, round] of [['mm', /^\d{1,2}0*$|^\d\.\d{1,2}$/], ['in', /^\d+$|^(?:\d+ )?\d+\/\d+$/]]) {
      const part = partOf({ w: ['Width', value] });
      const [words] = sizeExamples({ part, pieces: 1, units });
      const [line] = model.quickEdits(words, part, units);
      const ratio = model.toBase(line.value, line.unit) / value;
      assert.ok(ratio > 1.05 && ratio < 2.1, `${value} mm: ${words}`);
      assert.match(words.replace(/^make the width | (?:mm|in)$/g, ''), round);
    }
  }
});

test('the example bracket has a size sentence that works, once it has played', () => {
  const part = model.emptyPart();
  for (const line of EXAMPLE.flatMap(({ lines }) => lines)) model.applyLine(part, line);
  const state = { part, pieces: 1, example: true };
  assert.deepEqual(sizeExamples(state), ['make the overall width 70 mm', null], 'questions are about their own part');
  assert.deepEqual(model.quickEdits('make the overall width 70 mm', part).map((l) => [l.param, l.value]), [['width', 70]]);
  assert.deepEqual(sizeExamples({ ...state, mode: 'playing' }), [null, null]);
});

test('the light, the units, a sliding piece and "never mind" are listed only when they do something', () => {
  assert.deepEqual(having('light on'), [1, 4]);
  assert.deepEqual(having('light off'), [3]);
  assert.deepEqual(having('stop listening'), [3]);
  assert.deepEqual(having('show it in inches'), [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  assert.deepEqual(having('use millimetres'), [2]);
  assert.deepEqual(having('pull it out 10 mm'), [4, 12]);
  assert.deepEqual(having('never mind'), [4]);
  assert.deepEqual(having('new part'), [0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
});

test('the words that cancel a film count only while one is made, and not when a step or piece has that name', () => {
  const state = { ...STATES[3], recording: false };
  const making = appWith({ ...state, filmInMaking: true });
  for (const words of ['cancel the film', 'Stop the film.', 'okay, cancel the animation please']) {
    assert.equal(making.runs(words), 'cancelFilm', words);
    assert.notEqual(appWith(state).runs(words), 'cancelFilm', words);
  }
  assert.deepEqual(making.splits('cancel the film and make the wall 3 mm'), ['cancel the film', 'make the wall 3 mm']);
  for (const words of ['stop', 'stop it', 'never mind', 'cancel', 'stop the animation']) {
    assert.equal(making.runs(words), appWith(state).runs(words), words);
    assert.equal(appWith({ ...state, filmInMaking: true, player: {} }).runs(words), appWith({ ...state, player: {} }).runs(words), words);
  }
  const named = appWith({ ...state, filmInMaking: true, part: partWith([body, { ...lid, group: 'film' }], [{ ...joint, group: 'film', type: 'hinge' }]) });
  assert.notEqual(named.runs('stop the film'), 'cancelFilm');
  assert.equal(named.runs('cancel the animation'), 'cancelFilm');
});

test('confirming the guesses, "redo" and saving a film are listed only when they do something', () => {
  const lists = (words, state) => appWith(state).listed.some(({ examples }) => examples.includes(words));
  const guessing = STATES[13];
  assert.deepEqual(having(ALL_RIGHT), [13]);
  assert.equal(model.guessesConfirmed(ALL_RIGHT, guessing.part).length, 1);
  assert.equal(lists(ALL_RIGHT, { ...guessing, example: true }), false, 'the example is not theirs');
  assert.equal(lists(ALL_RIGHT, { ...guessing, invented: true }), false, 'a design has no guesses to confirm');
  const sameName = { ...guessing.part, params: { wall: { ...guessing.part.params.wall, label: 'All the sizes' }, other: { value: 5, unit: 'mm', label: 'Other', source: 'said' } } };
  assert.equal(lists(ALL_RIGHT, { ...guessing, part: sameName }), model.guessesConfirmed(ALL_RIGHT, sameName) !== null);

  assert.deepEqual(having('redo'), []);
  assert.ok(lists('redo', UNDONE));
  assert.equal(appWith(UNDONE).runs('redo'), 'redo');

  const film = 'save a film of it moving';
  assert.deepEqual(having(film), STATES.flatMap(({ part }, i) => (model.placedJoints(part).some((j) => j.max > j.min) ? [i] : [])));
  assert.equal(appWith(STATES[3]).runs(film), 'saveAloud');
  assert.equal(lists(film, { ...STATES[3], filmInMaking: true }), false);
  const hidden = { ...STATES[3].part, features: STATES[3].part.features.map((f) => ({ ...f, off: true })) };
  assert.equal(lists(film, { ...STATES[3], part: hidden }), false, 'nothing is on screen');
});

test('a hinge goes up or down by an angle with one command, and what goes neither way is left to Claude', () => {
  const runs = (axis) => commandsWith({ part: partWith([body, lid], [{ ...joint, type: 'hinge', axis }]), pieces: 2 });
  for (const said of ['Raise the lid 20 degrees', 'Tilt the lid down 20 degrees']) {
    assert.equal(runs('+Y')(said), 'stopPlay,swingPartly', said);
    assert.equal(runs('+Z')(said), false, `${said}, on a turntable`);
  }
});

test('several pieces are moved by one command, and that is listed only when two can move', () => {
  assert.deepEqual(having('open everything'), [12, 16]);
  const { runs, splits } = appWith(STATES[12]);
  for (const words of ['open the lid and the drawer', 'close the lid and drawer', 'Shut the lid, the drawer', 'open both', 'close both', 'open everything', 'shut everything', 'Close everything, please.', 'open both halfway']) assert.match(String(runs(words)), /swing/, words);
  for (const words of ['open the lid and the handle', 'open the lid and handle', 'open both and handle', 'open the lid, handle and drawer']) {
    assert.equal(runs(words), false, words);
    assert.equal(splits(words), null, words);
  }
  assert.deepEqual(splits('Open the lid and drawer and show me the back'), null, 'Claude gets what cannot be told apart');
  assert.deepEqual(splits('Open the lid and the drawer and show me the back'), ['open the lid and the drawer', 'show me the back']);
  assert.deepEqual(splits('Open the lid and make the wall 3 mm'), ['open the lid', 'make the wall 3 mm']);
});

test('an arm is straightened by one command, and words about straightening go to Claude when no joint goes both ways', () => {
  assert.deepEqual(having('straighten it'), [15, 16]);
  const { runs, splits } = appWith(STATES[16]);
  const said = ['Straighten it.', 'straighten it out', 'Can you straighten the arm, please?', 'straighten the robot arm', 'straighten the lamp', 'right, straighten the arm'];
  for (const words of said) {
    assert.equal(runs(words), 'straighten', words);
    for (const i of [0, 3, 12]) assert.equal(appWith(STATES[i]).runs(words), false, words);
  }
  for (const words of ['straighten the edge', 'straighten the body', 'straighten the arm by 5 mm']) assert.equal(runs(words), false, words);
  assert.deepEqual(splits('Straighten the arm and make the wall 3 mm'), ['straighten the arm', 'make the wall 3 mm']);
});

test('every joint goes back to its start by one command, on an arm and on a box with a lid and a drawer', () => {
  assert.deepEqual(having('go back to the start position'), STATES.flatMap(({ part }, i) => (model.workingJoints(part).length ? [i] : [])));
  const [arm, box] = [STATES[16], STATES[12]];
  const said = ['Reset the joints.', 'reset all the joints', 'reset the pose', 'reset position', 'reset the arm', 'Can you reset the arm, please?', 'go back to the start position', 'Back to the start position', 'move it back to the start',
    'Put it back to the start position', 'home position', 'the home position', 'go to the home position', 'put the arm back', 'move the arm back to its home position'];
  for (const words of said) {
    for (const state of [arm, box]) assert.equal(commandsWith(state)(words), 'resetJoints', words);
    for (const i of [0, 2, 5]) assert.equal(commandsWith(STATES[i])(words), false, `${words}, without joints`);
  }
  const groups = (words, { part }) => model.resetAsked(words, part)?.joints.map((j) => j.group).join();
  assert.equal(groups('reset the joints', arm), 'upper_arm,forearm');
  assert.equal(groups('reset the lamp', arm), 'upper_arm,forearm');
  assert.equal(groups('reset the elbow', arm), 'forearm');
  assert.equal(groups('reset the joints', box), 'top_lid,drawer');
  assert.equal(groups('reset the box', { part: { ...box.part, name: 'Box' } }), 'top_lid,drawer');
  assert.equal(groups('reset the lid', { part: { ...box.part, name: 'Lid box' } }), 'top_lid');
  const tied = { ...arm.part, ties: [{ id: 'gears', joints: ['shoulder', 'elbow'], ratio: 1 }] };
  assert.equal(groups('reset the arm', { part: tied }), 'upper_arm', 'the tie takes the forearm along');

  for (const words of ['reset the body', 'reset the hole', 'reset it', 'reset everything', 'put the hole back to the start position', 'put it back to the left', 'move the start position 5 mm']) assert.equal(commandsWith(arm)(words), false, words);
  const { splits } = appWith(arm);
  assert.deepEqual(splits('Reset the arm and make the wall 3 mm'), ['reset the arm', 'make the wall 3 mm']);
  assert.equal(splits('Home position, 45 degrees'), null);
  assert.equal(commandsWith({ ...arm, asks: 'Which position is this?' })('home position'), false, 'an answer');
});

test('joints go to zero by one command, all of them or those of one piece', () => {
  const hinge = (id, group, more) => ({ ...joint, id, group, type: 'hinge', min: -60, max: 60, now: 20, ...more });
  const armWith = (joints, more = {}) => ({ ...partWith([body, ...joints.map(({ group }) => ({ ...lid, id: `${group}_body`, group }))], joints), name: 'Robot arm', ...more });
  const joints = [
    hinge('base_turn', 'turn'), hinge('shoulder', 'upper', { min: -90, max: 0, now: -30 }), hinge('elbow', 'fore', { min: 15, max: 120, now: 40 }), hinge('knee', 'shin', { min: -80, max: -10, now: -40 }),
    hinge('wrist_tilt', 'wrist'), hinge('wrist_twist', 'roll'), hinge('tray_slide', 'tray', { type: 'slide', min: 0, max: 40 }),
  ];
  const arm = armWith(joints);
  const zeroed = (said, part = arm) => {
    const to = model.resetAsked(model.plainWords(said), part);
    return to && Object.fromEntries(to.joints.map((j, i) => [j.id, to.places[i]]));
  };
  const all = { base_turn: 0, shoulder: 0, elbow: 15, knee: -10, wrist_tilt: 0, wrist_twist: 0, tray_slide: 0 };
  for (const said of ['Set all joints to zero.', 'zero all the joints', 'set every joint back to zero', 'Can you move all of the joints to zero, please?', 'put everything to zero', 'zero everything', 'set all joints to 0', 'zero the robot arm']) assert.deepEqual(zeroed(said), all, said);
  for (const [said, want] of [
    ['move the shoulder back to zero', { shoulder: 0 }], ['set the elbow to zero', { elbow: 15 }], ['Zero the elbow.', { elbow: 15 }], ['turn the knee to zero', { knee: -10 }], ['set the base to zero', { base_turn: 0 }],
    ['zero the wrist', { wrist_tilt: 0, wrist_twist: 0 }], ['turn the wrist to zero', { wrist_twist: 0 }], ['zero the shoulder and the elbow', { shoulder: 0, elbow: 15 }], ['set the tray to zero', { tray_slide: 0 }],
  ]) assert.deepEqual(zeroed(said), want, said);

  const tied = armWith(joints.slice(0, 3), { ties: [{ id: 'gears', joints: ['shoulder', 'elbow'], ratio: 1 }] });
  assert.deepEqual(zeroed('set all joints to zero', tied), { base_turn: 0, shoulder: 0 }, 'the tie takes the elbow along');

  const params = { ...arm.params, gap: { label: 'Gap', value: 2, unit: 'mm', source: 'said' }, bend: { label: 'Elbow angle', value: 20, unit: 'deg', source: 'said' } };
  const sized = armWith(joints, { params });
  for (const said of ['set the gap to zero', 'set the wall to zero', 'zero the gap', 'set the elbow to zero']) assert.equal(zeroed(said, sized), null, said);
  for (const said of ['set the wall to zero', 'set it to zero', 'turn the tray to zero', 'set all joints to zero degrees', 'set the tray to 0 degrees', 'set the elbow to 30', 'set the elbow to zero and make it red', 'zero']) assert.equal(zeroed(said), null, said);
  assert.deepEqual(zeroed('set all joints to zero degrees', armWith(joints.slice(0, 2))), { base_turn: 0, shoulder: 0 });

  const { runs, splits } = appWith({ part: arm, pieces: 8 });
  for (const said of ['Set all joints to zero.', 'move the shoulder back to zero', 'set the elbow to zero', 'zero all the joints']) {
    assert.equal(runs(said), 'resetJoints', said);
    assert.equal(commandsWith(STATES[0])(said), false, `${said}, without joints`);
  }
  assert.deepEqual(splits('Zero the elbow and make the wall 3 mm'), ['zero the elbow', 'make the wall 3 mm']);
});

test('going back to how it was, starting over and putting a lid back are no reset of the joints', () => {
  const box = STATES[12];
  const { runs } = appWith(box);
  assert.equal(runs('go back to how it was'), 'undo');
  assert.equal(runs('go back'), 'undo');
  assert.equal(runs('start over'), 'nextPart');
  assert.equal(runs('put the lid back'), false);
  assert.equal(commandsWith({ ...box, part: { ...box.part, name: 'Lid box' } })('put the lid back'), false);
  assert.equal(commandsWith({ ...box, out: ['top_lid'] })('put the lid back'), 'putPiecesBack');
  const hidden = { ...box, part: { ...box.part, features: box.part.features.map((f) => (f.group === 'top_lid' ? { ...f, off: true } : f)) } };
  assert.equal(commandsWith(hidden)('put the lid back'), false, 'Claude brings it back');
  assert.equal(commandsWith(hidden)('bring back the lid'), 'returnPieces');
});

test('turning by an angle is listed for a hinge that goes both ways, and halfway only when a joint does not', () => {
  const hinge = (group, more) => ({ ...joint, id: `${group}_joint`, group, type: 'hinge', ...more });
  const armOf = (...joints) => ({ part: partWith([body, ...joints.map(({ group }) => ({ ...lid, id: `${group}_body`, group }))], joints), pieces: joints.length + 1 });
  const moving = (state) => listedIn(state).filter((words) => /^turn the |halfway$|^close it$/.test(words));
  const shoulder = (more) => hinge('shoulder', { min: -45, max: 60, ...more });

  const arm = armOf(shoulder());
  assert.deepEqual(moving(arm), ['turn the shoulder 30 degrees', 'close it']);
  assert.equal(appWith(arm).runs('turn the shoulder 30 degrees'), 'stopPlay,swingPartly');
  const { joints, places } = model.turnedTo('turn the shoulder 30 degrees', arm.part);
  assert.deepEqual([joints[0].id, ...places], ['shoulder_joint', 30]);

  assert.deepEqual(moving(armOf(shoulder({ max: 25 }))), ['turn the shoulder 20 degrees', 'close it']);
  assert.deepEqual(moving(armOf(shoulder({ now: 45 }))), ['turn the shoulder 10 degrees', 'close it'], 'from where it stands');
  assert.deepEqual(moving(armOf(shoulder({ now: 60 }))), ['turn the shoulder back 30 degrees', 'close it'], 'it is at its end');
  assert.deepEqual(moving(armOf(hinge('lid', { max: 110 }))), ['open it halfway', 'close it']);
  assert.deepEqual(moving(armOf(hinge('lid', { max: 110 }), hinge('upper_arm', { min: -90 }))), ['turn the upper arm 30 degrees', 'open it halfway', 'close it']);
  assert.deepEqual(moving(armOf({ ...hinge('slider', { min: -20 }), type: 'slide' })), ['close it'], 'a slide does not turn');

  const twice = armOf(shoulder());
  twice.part.joints.push(shoulder({ id: 'shoulder_twist', axis: '+Z' }));
  assert.equal(moving(twice)[0], 'turn the shoulder joint 30 degrees', 'the name of the piece means both joints');
});

test('how far a piece can go is set only by the whole sentence, and moving it stays what it was', () => {
  const { runs, splits } = appWith(STATES[12]);
  for (const words of ['The lid only opens 80 degrees.', 'The lid only opens about 80 degrees.', 'the lid opens to like 80 degrees at most', 'the lid only opens to 80', 'No, the lid opens to 120 degrees at most', 'Can you limit the lid to 80 degrees?', 'the drawer slides out 60 mm at most', 'the lid should be able to open to 180 degrees', 'Make the lid open to 180 degrees.', 'let the drawer slide out 300 mm']) assert.equal(runs(words), 'limitJoint', words);
  for (const words of ['open the lid to 45 degrees', 'open the lid to 80', 'half open the lid', 'Yeah, fully open the lid', 'completely close the lid', 'open the lid just a crack', 'open the lid less']) assert.match(runs(words), /swingPartly/, words);
  assert.equal(runs('open the lid to 300'), false);
  assert.deepEqual(splits('Half open the lid and show me the back'), ['half open the lid', 'show me the back']);
  for (const words of ['Half open the lid and make it red', 'Half open the lid and handle']) assert.equal(splits(words), null, words);
  for (const words of ['The lid only opens 80 degrees?', 'the handle only opens 80 degrees']) assert.equal(runs(words), false, words);
  assert.equal(splits('The drawer slides out 60 mm and it is 40 mm wide'), null);
});

test('both ends of a joint are set only by the whole sentence, and turning it stays what it was', () => {
  const arm = { part: partWith([body, { ...lid, id: 'column', group: 'turret' }], [{ ...joint, id: 'base_turn', group: 'turret', type: 'hinge', min: -45, max: 45 }]), pieces: 2 };
  const { runs, splits } = appWith(arm);
  for (const words of ['Let the base turn 180 degrees each way.', 'Okay, the base should go from -90 to 90 degrees', 'the base can turn 90 degrees in both directions', 'the base should turn from minus 90 to 90 degrees', 'Let the base turn 360 degrees.', 'let the base turn all the way around', 'the base should be able to spin freely']) assert.equal(runs(words), 'limitJoint', words);
  for (const words of ['turn the base 90 degrees', 'turn the base 360 degrees']) assert.match(runs(words), /swingPartly/, words);
  assert.equal(runs('The base can turn all the way round?'), false);
  assert.equal(runs('The base can turn 180 degrees each way?'), false);
  assert.equal(splits('The base can turn 90 degrees each way and it is 40 mm wide'), null);
});

test('closing the cut, putting back and playing are listed only when they do something', () => {
  for (const words of ['slower', 'stop']) assert.deepEqual(having(words), [8], words);
  assert.deepEqual(having('show me how it works'), [3, 4, 12, 15, 16]);
  assert.deepEqual(having('close the cut'), [9]);
  assert.deepEqual(having('put it back'), [10]);
  assert.equal(commandsWith(STATES[10])('put it back'), 'putPiecesBack');
  assert.ok(!appWith({ ...STATES[3], round: null }).listed.some(({ examples }) => examples.includes('show me how it works')));
});

test('asking what the pieces are is answered at once, but not while Claude asks about them, and "show me the pieces" takes the model apart', () => {
  const state = STATES[12];
  const listed = (now) => appWith(now).listed.some(({ examples }) => examples.includes('what are the pieces'));
  assert.ok(listed(state));
  assert.ok(!listed(STATES[0]), 'with one piece');
  for (const words of ['What are the pieces?', 'how many pieces are there', 'list the pieces', 'what is it made of']) {
    for (const now of [state, STATES[0], { ...state, example: true }, { ...state, asks: 'How long is the drawer?' }]) assert.equal(commandsWith(now)(words), 'sayPieces', words);
    for (const asks of ['Which pieces do you want to print?', 'What is it made of?']) assert.equal(commandsWith({ ...state, asks })(words), false, words);
    assert.equal(commandsWith(STATES[5])(words), false, 'there is no model yet');
  }
  assert.equal(commandsWith(state)('show me the pieces'), 'showApart');
});

test('asking for the guesses is listed only while a size is one, and what Claude still needs goes to Claude after a question', () => {
  assert.deepEqual(having('which sizes are still guesses'), [13]);
  const state = STATES[13];
  for (const words of ['which sizes are still guesses', 'what do you still need to know']) for (const now of [state, STATES[5], { ...state, example: true }]) assert.equal(commandsWith(now)(words), 'sayGuesses', words);
  const asked = commandsWith({ ...state, asks: 'How wide is the slot?' });
  assert.equal(asked('what do you still need to know'), false);
  assert.equal(asked('what did you guess'), 'sayGuesses');
});

test('asking what changed is answered at once, but not while Claude asks something, and listed only when there is something to undo', () => {
  const past = [{}];
  for (const words of ['What did you change?', 'what did you just change', 'what just changed', 'What did you do?', 'what changed', 'okay, what did you change']) {
    for (const now of [{ ...STATES[0], past }, STATES[0], STATES[5], { ...STATES[0], past, example: true }]) assert.equal(commandsWith(now)(words), 'sayLastChange', words);
    assert.ok(appWith(STATES[0]).commandIn(words).viewOnly, words);
    assert.equal(commandsWith({ ...STATES[0], past, asks: 'How wide is the slot?' })(words), false, words);
  }
  assert.ok(listedIn({ ...STATES[0], past }).includes('what did you change'));
  assert.ok(!listedIn(STATES[0]).includes('what did you change'));
  assert.ok(!listedIn({ ...STATES[0], past: [{}, { partEnds: true }] }).includes('what did you change'), 'that was another part');
});

test('asking which sizes there are is answered at once, unless Claude asks about sizes or something is called that', () => {
  const state = STATES[13];
  for (const words of ['What are the sizes?', 'list the sizes', 'tell me the sizes', 'show me the sizes', 'what sizes can I change']) {
    for (const now of [state, STATES[5], { ...state, example: true }, { ...state, asks: 'How wide is the slot?' }]) assert.equal(commandsWith(now)(words), 'saySizes', words);
    assert.equal(commandsWith({ ...state, asks: 'Which sizes should change?' })(words), false, words);
    for (const name of [{ label: 'Size plate' }, { group: 'sizes' }]) {
      const [first, ...others] = state.part.features;
      assert.equal(commandsWith({ ...state, part: { ...state.part, features: [{ ...first, ...name }, ...others] } })(words), name.group && words === 'show me the sizes' ? 'lookCloser' : false, words);
    }
  }
  assert.equal(commandsWith(state)('what are the dimensions'), 'sayWholeSize');
  assert.equal(commandsWith(state)('show me the sizes in inches'), 'units');
});

const listedIn = (state) => appWith(state).listed.flatMap(({ examples }) => examples);

test('saving is listed once the part has steps, and saves', () => {
  for (const words of ['save it as an STL', 'save the project']) {
    for (const state of STATES) assert.equal(listedIn(state).includes(words), state.part.features.length > 0, words);
    assert.equal(commandsWith(STATES[0])(words), 'saveAloud', words);
  }
});

test('opening a project is answered with where to press, unless a piece has that name', () => {
  const { runs, splits } = appWith(STATES[0]);
  for (const words of ['Open a project.', 'open the project', 'Can you open my project, please?', 'open a file', 'load my saved project']) assert.equal(runs(words), 'say', words);
  for (const words of ['open the project box', 'open a hole', 'open a file holder']) assert.equal(runs(words), false, words);
  assert.equal(splits('open a project box and make it 5 mm longer'), null);
  const named = (group) => commandsWith({ part: partWith([body, { ...lid, group }]), pieces: 2 });
  assert.equal(named('project')('open the project'), false);
  assert.equal(named('file')('open the file'), false);
  assert.equal(named('file')('open the project'), 'say');
  const recording = appWith({ ...STATES[1], building: false });
  assert.equal(recording.runs('open a project'), false, 'there is no such button while only recording');
  assert.ok(!recording.listed.some(({ group }) => group === 'Opening'));
});

test('an earlier part is opened by the whole sentence, and that is listed only when there is one', () => {
  assert.deepEqual(having('open my last part'), [0]);
  const { runs, splits } = appWith(STATES[0]);
  for (const words of ['Open my last part.', 'Can you open the previous part again, please?', 'go back to my last part', 'Open the Phone Stand again.', 'No, go back to the phone stand']) assert.equal(runs(words), 'openEarlier', words);
  for (const words of ['open the lamp', 'open the phone stand holder']) assert.equal(runs(words), false, words);
  assert.equal(splits('Open the phone stand and make it 5 mm longer'), null);
  const none = commandsWith({ ...STATES[0], earlier: [] });
  assert.equal(none('open my last part'), 'say');
  assert.equal(none('open the phone stand'), false);
  assert.equal(commandsWith({ ...STATES[3], earlier: [{ name: 'Lid' }] })('open the lid'), 'swing');
  assert.equal(commandsWith({ ...STATES[0], building: false })('open my last part'), false);
});

test('going on with the last one opens an earlier part, unless it may be a hole or an answer', () => {
  const { runs, splits, commandAfter } = appWith(STATES[0]);
  for (const words of ['Go on with the last one.', 'Yeah, I want to carry on with my last part', 'open the last one', 'Continue where I left off, please']) assert.equal(runs(words), 'openEarlier', words);
  for (const words of ['go on with the last hole', 'continue', 'make it like the last one']) assert.equal(runs(words), false, words);
  assert.equal(splits('zoom in and go on with the last one'), null);
  assert.equal(commandAfter('make the first hole 4 mm and go on with the last one'), null);
  assert.deepEqual(commandAfter('make the first hole 4 mm and open my last part'), ['make the first hole 4 mm', 'open my last part']);
  assert.equal(commandsWith({ ...STATES[0], earlier: [] })('go on with the last one'), 'say');
  assert.equal(commandsWith({ ...STATES[0], asks: 'Which hole do you mean?' })('go on with the last one'), false);
  assert.equal(commandsWith({ ...STATES[0], asks: 'How deep is the slot?' })('go on with the last one'), 'openEarlier');
});

test('the list of earlier parts opens in words, and with none kept the page says so', () => {
  for (const words of ['Show my earlier parts.', 'Can you show me my old parts, please?', 'list my parts', 'list my earlier parts', 'open my earlier parts', 'What did I make before?']) {
    assert.equal(appWith(STATES[0]).runs(words), 'showEarlier,sayAloud', words);
    assert.equal(appWith({ ...STATES[0], earlier: [] }).answers(words), 'There is no earlier part in this browser yet.', words);
    assert.equal(commandsWith({ ...STATES[0], building: false })(words), false, words);
  }
  assert.equal(appWith(STATES[0]).answers('list my parts'), 'There is 1 earlier part in this browser. Say “open the” and a name to open one.');
  assert.equal(commandsWith({ ...STATES[0], part: partWith([{ ...body, id: 'old_part' }]) })('show me my old parts'), false);
  assert.match(appWith({ part: model.emptyPart(), pieces: 0, lastOne: { part: partWith([body]) } }).answers('show my earlier parts'), /^Only your last part /);
});

test('on the empty page the part it offers is the last one, also when no other is listed', () => {
  const empty = { part: model.emptyPart(), pieces: 0, lastOne: { part: { ...partWith([body]), name: 'Wall-bracket' } } };
  for (const earlier of [[], [{ name: 'Phone stand' }]]) {
    const { runs, listed } = appWith({ ...empty, earlier });
    for (const words of ['Go on with the last one.', 'open my last part', 'Carry on where I left off', 'open the wall bracket', 'Go back to the wall bracket, please']) assert.equal(runs(words), 'goOnWithLast', words);
    assert.equal(runs('open the phone stand'), earlier.length ? 'openEarlier' : false);
    assert.ok(listed.some(({ examples }) => examples.includes('open my last part')));
  }
});

test('naming the part is listed once it has steps, and counts only as the whole sentence', () => {
  for (const state of STATES) assert.equal(listedIn(state).includes('rename it to phone stand'), state.part.features.length > 0);
  const runs = commandsWith(STATES[0]);
  assert.equal(runs('Okay, rename it to Phone Stand.'), 'nameAloud');
  assert.equal(commandsWith(STATES[3])('Rename it to phone stand'), 'nameAloud', 'also with a lid on it');
  for (const words of ['call it phone stand', 'rename the lid to cover', 'name it bracket and make it 5 mm thicker']) assert.equal(runs(words), false, words);
});

test('one piece gets another name only by the whole sentence, and not while Claude answers', () => {
  const runs = commandsWith(STATES[3]);
  for (const words of ['Okay, rename the lid to cover.', 'call the lid the cover']) {
    assert.equal(runs(words), 'renamePiece', words);
    assert.equal(commandsWith({ ...STATES[3], inFlight: [{}] })(words), false, words);
  }
  for (const words of ['rename the lid to cover and make it 5 mm thicker', 'rename the handle to grip', 'call the lid done']) assert.equal(runs(words), false, words);
});

test('saving under a name counts only as the whole sentence, and a kind of file is no name', () => {
  const runs = commandsWith(STATES[0]);
  assert.equal(runs('Okay, save it as Phone Stand.'), 'saveNamed');
  assert.equal(runs('save it as an STL'), 'saveAloud');
  assert.equal(runs('save it as a 3MF'), 'saveAloud');
  assert.equal(runs('save it as an OBJ'), 'refuseFile');
  for (const words of ['save it as something smaller', 'save it as phone stand and make it wider']) assert.equal(runs(words), false, words);
});

test('checking is listed, and asks Claude, only with a model of their own', () => {
  const example = { ...STATES[0], example: true };
  for (const state of [...STATES, example]) {
    const own = !state.example && state.part.features.length > 0;
    const { runs, listed } = appWith(state);
    assert.equal(listed.some(({ group }) => group === 'Checking'), own);
    for (const words of ['check it', 'Check the model.', 'compare it', 'does it match']) assert.equal(runs(words), own ? 'ask' : 'say', words);
  }
});

test('letters and a screw lid are listed, and go to Claude, only with a model of their own while the page is building', () => {
  for (const state of STATES) {
    const own = !state.example && state.part.features.length > 0;
    const { runs, splits } = appWith(state);
    for (const words of LETTERS) {
      assert.equal(listedIn(state).includes(words), own, words);
      assert.ok(!listedIn({ ...state, building: false }).includes(words), words);
      assert.equal(runs(words), false, words);
      assert.equal(splits(words), null, words);
      assert.equal(model.quickEdits(words, state.part), null, words);
    }
  }
});

test('resizing all of it is listed with a model of their own, and the length only when the part has one to change', () => {
  const resizing = (state) => appWith(state).listed.find(({ group }) => group === 'All of it')?.examples;
  const long = (value, unit = 'mm') => ({ part: { ...partWith([body]), params: { length: { value, unit, label: 'Overall length', source: 'said' } } }, pieces: 1 });
  const mm = 'make it 200 mm long and keep the proportions';
  const inches = 'make it 8 inches long and keep the proportions';
  assert.deepEqual(resizing(long(120)), ['make it a bit bigger', mm]);
  assert.deepEqual(resizing({ ...long(5, 'in'), units: 'in' }), ['make it a bit bigger', inches]);
  assert.equal(model.wholeToSize(mm, long(120).part).line.value, 200);
  assert.equal(model.wholeToSize(inches, long(5, 'in').part, 'in').factor, 1.6);
  assert.deepEqual(resizing(STATES[0]), ['make it a bit bigger']);
  assert.deepEqual(resizing(long(200)), ['make it a bit bigger']); // it is that long already
  assert.equal(resizing({ ...long(120), example: true }), undefined);
  assert.equal(resizing({ part: model.emptyPart(), pieces: 0 }), undefined);
});

test('hiding is listed with a piece of this very part, while two named ones are to be seen', () => {
  const hides = (...features) => listedIn({ part: partWith(features), pieces: 2 }).filter((words) => /^hide/.test(words));
  const named = (group, more) => ({ ...body, id: `${group}_step`, group, ...more });
  assert.deepEqual(hides(named('case'), named('top_lid')), ['hide the top lid']);
  assert.deepEqual(hides(body, named('lid')), []);
  assert.deepEqual(hides(named('case'), named('lid', { off: true })), []);
  assert.deepEqual(hides(named('case'), named('slot', { op: 'cut' })), []);
  assert.deepEqual(hides(named('case'), named('lid'), named('Lid')), ['hide the case'], 'one name for two pieces hides both');
  assert.equal(commandsWith(STATES[7])('hide the top lid'), 'hideSteps');
  assert.deepEqual(model.stepsNamed('top lid', STATES[7].part).map((f) => f.id), ['cover']);
});

test('several pieces are hidden, shown or removed in one sentence, or none when one is not known', () => {
  const named = (group, more) => ({ ...body, id: `${group}_step`, group, ...more });
  const { runs, splits } = appWith({ part: partWith([named('case'), named('lid', { off: true }), named('spring')]), pieces: 3 });
  assert.equal(runs('Hide the lid, the spring and case.'), 'hideSteps');
  assert.equal(runs('Show the lid and the spring'), 'hideSteps', 'one of them is hidden');
  assert.equal(runs('Show the case and the spring'), false, 'neither is hidden');
  assert.equal(runs('Remove the lid and the spring'), 'removeNamed');
  for (const words of ['hide the lid and the handle', 'remove the lid and the handle']) assert.equal(runs(words), false, words);

  for (const words of ['hide the lid and handle', 'hide the lid, spring and handle', 'hide the lid and the big red handle', 'hide the lid and the handle and show me the back']) assert.equal(splits(words), null, words);
  assert.deepEqual(splits('Hide the lid and show me the back'), ['hide the lid', 'show me the back']);
  for (const remark of ['thanks.', 'thank you.', 'Perfect.', 'okay?', 'thanks, zoom in']) {
    for (const start of ['Hide the lid', 'Show the lid', 'Unhide the lid', 'Hide the lid and the spring', 'Hide the lid, the spring and the case']) {
      assert.deepEqual(splits(`${start}, ${remark}`), [model.plainWords(start), remark], `${start}, ${remark}`);
    }
  }
  assert.deepEqual(splits('Hide the lid. Perfect.'), ['hide the lid', 'Perfect.']);
  for (const rest of ['thicken it', 'remove that', 'round them']) assert.deepEqual(splits(`Hide the lid and ${rest}`), ['hide the lid', rest]);
  assert.equal(splits('Hide the lid and the handle, thanks'), null);
  assert.deepEqual(splits('Hide the lid and zoom in'), ['hide the lid', 'zoom in']);
  assert.deepEqual(splits('Hide the lid and make it wider'), ['hide the lid', 'make it wider']);
  assert.deepEqual(splits('Hide the lid and the spring and show me the back'), ['hide the lid and the spring', 'show me the back']);
});

test('a piece is found by its name without "the", or after "my", "this" or "that"', () => {
  const named = (group, more) => ({ ...body, id: `${group}_step`, group, ...more });
  const hinge = { ...joint, type: 'hinge' };
  const box = { part: partWith([named('case'), named('lid'), named('spring', { off: true })], [hinge]), pieces: 3 };
  const { runs, splits, commandIn } = appWith(box);
  const same = { 'open lid': 'swing', 'close lid': 'swing', 'shut lid': 'swing', 'hide lid': 'hideSteps', 'show spring': 'hideSteps', 'unhide spring': 'hideSteps', 'remove lid': 'removeNamed', 'delete lid': 'removeNamed', 'get rid of lid': 'removeNamed' };
  for (const [words, called] of Object.entries(same)) {
    const [, verb, name] = /^(.+) (\w+)$/.exec(words);
    for (const said of [words, `Okay, ${words} please.`, ...['my', 'this', 'that'].map((own) => `${verb} ${own} ${name}`)]) {
      assert.equal(runs(said), called, said);
    }
  }
  assert.equal(commandIn('open lid').words, 'open the lid');
  assert.equal(commandIn('Hide lid, my spring and case').words, 'hide the lid and the spring and the case');
  assert.equal(runs('remove lid and spring'), 'removeNamed');
  for (const words of ['open drawer', 'open case', 'hide handle', 'hide lid and handle', 'show lid', 'open lid hole', 'remove this', 'hide it', 'open']) assert.equal(runs(words), false, words);

  assert.deepEqual(splits('Hide lid and show back'), ['hide the lid', 'show back']);
  assert.deepEqual(splits('open my lid, zoom in'), ['open the lid', 'zoom in']);
  assert.deepEqual(splits('hide lid and spring and zoom in'), splits('hide the lid and spring and zoom in'));
  for (const words of ['hide lid and handle', 'hide lid, spring and handle', 'open lid and move its hinge', 'open lid and make it wider']) assert.equal(splits(words), null, words);
});

test('views and commands go before a piece without "the", and a name that fits several things goes to Claude', () => {
  const named = (group, more) => ({ ...body, id: `${group}_step`, group, ...more });
  const hinge = { ...joint, type: 'hinge' };
  const sides = { part: partWith([body, named('back', { off: true }), named('inside', { off: true })]), pieces: 1 };
  assert.equal(commandsWith(sides)('show back'), 'turn back');
  assert.equal(commandsWith(sides)('show the back'), 'hideSteps');
  assert.equal(commandsWith(STATES[3])('show back'), 'turn back');
  assert.equal(commandsWith(sides)('show inside'), 'showInside');
  assert.equal(commandsWith(sides)('open project'), false);
  assert.equal(commandsWith({ ...sides, clicked: 'body' })('remove this'), commandsWith({ ...sides, clicked: 'body' })('delete this'));

  const doors = commandsWith({ part: partWith([body, named('left_door'), named('right_door')], [{ ...hinge, group: 'left_door' }, { ...hinge, id: 'right', group: 'right_door' }]), pieces: 3 });
  for (const words of ['open door', 'hide door', 'remove door', 'open door and left door']) assert.equal(doors(words), false, words);
  for (const words of ['open left door', 'open doors', 'close left door and right door']) assert.equal(doors(words), 'swing', words);

  const slots = { part: partWith([body, { ...body, id: 'slot', op: 'cut' }, { ...body, id: 'cable_slot', op: 'cut' }]), pieces: 1 };
  assert.equal(commandsWith(slots)('hide that slot'), 'hideSteps');
  for (const more of [{ mode: 'live', live: true }, { clicked: 'cable_slot' }]) assert.equal(commandsWith({ ...slots, ...more })('hide that slot'), false, 'they may point at the other one');
});

test('"zoom to fit" and its like show the whole model, and "center it" only right after the view was turned or zoomed', () => {
  const state = STATES[0];
  const { runs, commandIn } = appWith(state);
  for (const words of ['Zoom to fit.', 'fit it on the screen', 'Fit the screen', 'fit the model on the screen', 'zoom all the way out', 'okay, zoom out all the way please', 'center the view', 'centre the view', 'center the model on the screen',
    'Fit to screen.', 'fit to the screen', 'fit it to the screen', 'fit the whole model to the screen', 'reset the zoom', 'reset zoom', 'recenter', 'Re-center.', 'recentre', 'recenter the view', 're-center the model', 'recenter it on the screen',
    "I can't see the model", 'I can’t see the whole model.', 'I cannot see the model anymore', 'Where did the model go?', 'okay, where did the whole model go']) {
    assert.equal(runs(words), 'fit', words);
    assert.ok(commandIn(words).viewOnly, words);
  }
  for (const words of ['center it', 'center the hole', 'fit the lid', 'make it fit the screen', 'zoom to fit the hole',
    'recenter it', 're-center it', 'recenter the hole', 'recenter the lid', 'fit the lid to the screen', 'fit to the hole', 'reset the hole', "I can't see the hole", "I can't see the model number", 'I can see the model', 'where did the hole go', 'where did the model go wrong']) assert.equal(runs(words), false, words);
  const phone = { ...state, part: partWith([body, { ...body, id: 'screen' }]) };
  const asked = { ...state, asks: 'What should the screen do?' };
  for (const words of ['fit the screen', 'fit to screen', 'fit it to the screen']) {
    assert.equal(commandsWith(phone)(words), false, `the part has a screen: ${words}`);
    assert.equal(commandsWith(asked)(words), false, `an answer: ${words}`);
  }
  for (const words of ['reset the zoom', 'recenter', "I can't see the model"]) {
    for (const other of [phone, asked]) assert.equal(commandsWith(other)(words), 'fit', words);
  }

  const after = { ...state, viewMoved: Date.now() };
  for (const words of ['Center it.', 'Recenter it.', 're-center it']) assert.equal(commandsWith(after)(words), 'fit', words);
  for (const more of [{ viewMoved: Date.now() - 60000 }, { clicked: 'body' }, { asks: 'Where should the hole go?' }, { mode: 'live', live: true }]) {
    for (const words of ['center it', 'recenter it']) assert.equal(commandsWith({ ...after, ...more })(words), false, `${words} ${JSON.stringify(more)}`);
  }
  for (const words of ['zoom in', 'show me the back', 'turn it a bit to the right', 'zoom to fit']) assert.ok(commandIn(words).movesView, words);
  assert.ok(!commandIn('show me the inside').movesView);
});

test('"let me look inside" and its like cut the model open, and "what\'s inside" only when no real part or question can be meant', () => {
  const state = STATES[0];
  const others = [{ mode: 'live', live: true }, { asks: 'What goes in the box?' }];
  for (const words of ['Let me look inside.', 'Can we look inside?', 'What does the inside look like?', 'X-ray view', 'Show me a cut through', 'cutaway view']) {
    for (const more of [{}, ...others]) assert.equal(commandsWith({ ...state, ...more })(words), 'showInside', words);
    assert.ok(appWith(state).commandIn(words).viewOnly, words);
  }
  for (const words of ["What's inside?", 'What’s inside it?', 'Okay, what is inside?']) {
    assert.equal(commandsWith(state)(words), 'showInside', words);
    for (const more of others) assert.equal(commandsWith({ ...state, ...more })(words), false, `${words} ${JSON.stringify(more)}`);
  }
  for (const words of ['let me look inside the drawer', "what's inside the lid"]) assert.equal(commandsWith(state)(words), false, words);
});

test('one piece is shown alone by its name, or as the one named last', () => {
  const cut = { ...body, id: 'slot', group: 'slot', op: 'cut' };
  const state = { part: partWith([body, lid, cut]), pieces: 2 };
  const runs = commandsWith(state);
  for (const words of ['Show only the lid.', 'show me only the lid', 'show just the lid', 'okay, show me just the lid please', 'show the lid only', 'show me the lid alone', 'show the lid on its own', 'hide everything except the lid', 'hide everything, except for the lid', 'hide everything but the lid']) assert.equal(runs(words), 'showAlone', words);
  for (const words of ['show only the back', 'show only the slot', 'show only the lid and the body', 'hide everything except the handle', 'hide everything else']) assert.equal(runs(words), false, words);
  assert.equal(runs('show the back'), 'turn back');
  assert.ok(listedIn(STATES[7]).includes('show only the top lid'));
});

test('moving, removing, limiting and turning round are listed with a name from the part, only while they work', () => {
  const NEW = /^(?:move|remove) the |only (?:opens|turns|slides)|the wrong way$/;
  const shows = (state) => listedIn(state).filter((words) => NEW.test(words));
  const box = { ...body, id: 'box' };
  const holes = { ...body, id: 'screw_holes', op: 'cut' };
  const hinge = { ...joint, type: 'hinge', max: 100 };
  const hinged = { part: partWith([box, lid], [hinge]), pieces: 2 };
  assert.deepEqual(shows(hinged), ['the lid only opens 90 degrees', 'the lid opens the wrong way', 'move the box 5 mm to the left', 'remove the lid']);
  const { runs } = appWith(hinged);
  assert.equal(runs('the lid only opens 90 degrees'), 'limitJoint');
  assert.equal(runs('the lid opens the wrong way'), 'turnRound');
  assert.equal(runs('remove the lid'), 'removeNamed');

  assert.deepEqual(shows({ part: partWith([box, holes]), pieces: 1 }), ['move the screw holes 5 mm to the left', 'remove the screw holes']);
  assert.deepEqual(shows({ part: partWith([box, { ...holes, label: 'Back hole' }]), pieces: 1 }), ['move the back hole 5 mm to the left', 'remove the back hole']);
  assert.deepEqual(shows({ part: partWith([box, { ...lid, off: true }], [hinge]), pieces: 1 }), ['move the box 5 mm to the left', 'remove the box'], 'a hidden piece is not named');

  const limits = (more) => shows({ part: partWith([box, lid], [{ ...hinge, ...more }]), pieces: 2 }).filter((words) => /only/.test(words));
  assert.deepEqual(limits({ max: 90 }), ['the lid only opens 45 degrees'], 'it stops at 90 already');
  assert.deepEqual(limits({ type: 'slide', max: 60 }), ['the lid only slides out 50 mm']);
  assert.deepEqual(limits({ min: -90 }), ['the lid only turns 90 degrees'], 'both ends');
  assert.deepEqual(limits({ min: -90, type: 'slide' }), [], 'out is only one of its ways');
  const tied = partWith([box, lid, { ...lid, id: 'flap', group: 'flap' }], [hinge, { ...hinge, id: 'flap_joint', group: 'flap' }]);
  tied.ties = [{ id: 'link', joints: ['lid_joint', 'flap_joint'], ratio: 1 }];
  assert.ok(shows({ part: tied, pieces: 3 }).includes('the flap opens the wrong way'), 'the lid takes the flap along');
});

test('asking how far a piece goes and centering a step are listed with a name from the part, only while they work', () => {
  const shows = (state) => listedIn(state).filter((words) => /^center |^how far does /.test(words));
  assert.deepEqual(shows(SLOTTED), ['how far does the lid open', 'center the cable slot']);
  const { runs } = appWith(SLOTTED);
  assert.equal(runs('how far does the lid open'), 'sayHowFar');
  assert.equal(runs('center the cable slot'), false, 'no command takes it first');
  assert.deepEqual(model.stepsMoved('center the cable slot', SLOTTED.part).steps.map((f) => f.at), [[0, 0, 0]]);

  const goes = (...joints) => shows({ part: partWith([body, ...joints.map(({ group }) => ({ ...lid, id: `${group}_body`, group }))], joints), pieces: 2 });
  assert.deepEqual(goes({ ...joint, group: 'drawer', type: 'slide' }), ['how far does the drawer slide out']);
  assert.deepEqual(goes({ ...joint, group: 'upper_arm', type: 'hinge', min: -45 }), ['how far does the upper arm turn']);
  assert.deepEqual(goes({ ...joint, type: 'hinge' }, { ...joint, id: 'drawer_joint', group: 'drawer', type: 'slide' }), ['how far does the lid open'], 'only one of them');
  const twice = ['pan', 'tilt'].map((id) => ({ ...joint, id: `head_${id}`, group: 'head', type: 'hinge', min: -45 }));
  assert.deepEqual(goes(...twice), ['how far does the head tilt turn'], 'the name of the piece means both joints');

  const plain = (...features) => shows({ part: partWith([body, ...features]), pieces: 1 });
  assert.deepEqual(plain(), []);
  assert.deepEqual(plain(slot), ['center the cable slot']);
  for (const at of [[0, 0, 0], ['wall - 2', 0, 0]]) assert.deepEqual(plain({ ...slot, at }), [], 'it is there already');
  assert.deepEqual(plain({ ...slot, at: [5, 0, 'gone'] }), ['center the cable slot'], 'a height that cannot be read does not matter');
  assert.deepEqual(plain({ ...slot, off: true }), [], 'a hidden step is not named');
  assert.deepEqual(plain(slot, { ...slot, id: 'notch', at: [0, 0, 0] }), ['center the cable slot'], 'the notch would not move');
  assert.deepEqual(shows({ ...SLOTTED, example: true }), ['how far does the lid open', 'center the cable slot']);
});

test('on the example moving a step is listed and removing or limiting is not, as those would start a new part', () => {
  const example = { part: partWith([body, lid], [{ ...joint, type: 'hinge' }]), pieces: 2, example: true };
  const shows = (state) => listedIn(state).filter((words) => /^(?:move|remove) the |only opens|the wrong way$/.test(words));
  assert.deepEqual(shows(example), ['move the body 5 mm to the left']);
  assert.deepEqual(shows({ ...example, mode: 'playing' }), []);
});

test('"show everything" is listed only while a step is hidden', () => {
  assert.deepEqual(STATES.map((state) => listedIn(state).includes('show everything')), STATES.map(({ part }) => part.features.some((f) => f.off)));
  assert.equal(commandsWith(STATES[7])('show everything'), 'hideSteps');
});

test('all that is hidden comes back by "show me everything" and its like, which mean something else while nothing is hidden', () => {
  const [hidden, whole] = [commandsWith(STATES[7]), commandsWith(STATES[2])];
  for (const words of ['Show me everything', 'show all', 'show all the pieces', 'show all pieces', 'Okay, show me all the pieces please', 'unhide all', 'unhide all the pieces', 'show the hidden pieces', 'show me all the hidden pieces']) {
    assert.equal(hidden(words), 'hideSteps', words);
    assert.notEqual(whole(words), 'hideSteps', `${words}, with nothing hidden`);
  }
  for (const words of ['show me the pieces', 'show all the holes', 'unhide the pieces']) assert.notEqual(hidden(words), 'hideSteps', words);
  assert.equal(hidden('show me the pieces'), 'showApart');
});

test('showing a movement is listed only while the camera is live and the page is building', () => {
  const words = 'it goes like this';
  for (const state of STATES) {
    assert.equal(listedIn(state).includes(words), state.mode === 'live');
    assert.ok(!listedIn({ ...state, building: false }).includes(words));
  }
  assert.equal(sides.movementWords(words), words);
  assert.equal(commandsWith(STATES[1])(words), false, 'it goes to Claude with the movement');
});

const START = ['show me how it works', 'show how it works', 'how does it work', 'play it', 'play the animation', 'animate it', 'make it move', 'let it run',
  'show me how it moves', 'show how it moves', 'how does it move', 'show me it moving', 'play the movement', 'start the animation', 'start the movement', 'show me the animation', 'animate the model',
  'show me the motion', 'show the motion', 'show me the movement', 'show the movement', 'play the motion', 'start the motion', 'show me it in motion', 'show it in motion'];
const STOP = ['stop', 'stop it', 'stop the animation', 'pause', 'hold it there', 'stop playing', 'stop moving', 'pause it', 'pause the animation', 'pause the movement', 'stop the movement', 'stop the motion', 'pause the motion'];
const PACE = ['slower', 'play it slower', 'slow down', 'faster', 'speed up', 'half speed', 'play it at half speed', 'double speed', 'play it at double speed'];

test('playing is started, stopped and paced by voice only when there is something to play', () => {
  const still = commandsWith(STATES[3]);
  const plays = commandsWith({ ...STATES[3], player: {} });
  const nothing = commandsWith({ ...STATES[3], round: null });
  for (const words of START) {
    assert.equal(still(words), 'startPlay', words);
    assert.equal(plays(words), false, `${words}: it goes on as it was`);
    assert.equal(nothing(words), false, words);
  }
  assert.equal(still('Okay, can you play it again please?'), 'startPlay');
  for (const words of STOP) assert.equal(plays(words), 'stopPlay', words);
  for (const words of PACE) assert.equal(plays(words), 'changePace', words);
  assert.equal(still('Okay, how does it move now?'), 'startPlay');
  const unrecorded = commandsWith({ ...STATES[3], recording: false });
  for (const words of [...STOP, ...PACE]) assert.equal(unrecorded(words), false, words);
});

test('with a step, piece or size called motion or movement, asking for it does not play the model', () => {
  const { part } = STATES[3];
  const [first, ...others] = part.features;
  const named = (more, params = part.params) => commandsWith({ ...STATES[3], part: { ...part, params, features: [...part.features, ...more] } });
  const clock = named([{ ...first, id: 'clock', label: 'Clock movement' }]);
  for (const words of ['show me the movement', 'show the movement', 'start the movement']) assert.equal(clock(words), false, words);
  for (const words of ['show me the motion', 'play the motion', 'show me how it moves', 'show it in motion', 'play it']) assert.equal(clock(words), 'startPlay', words);
  assert.equal(named([], { ...part.params, travel: { label: 'Motion range', value: 5 } })('show me the motion'), false, 'a size');
  assert.equal(commandsWith({ ...STATES[3], part: { ...part, features: [{ ...first, group: 'motion_plate' }, ...others] } })('show me the motion'), 'lookCloser', 'a piece, as with "show me the lid"');
  assert.equal(commandsWith({ ...STATES[3], player: {}, part: { ...part, features: [...part.features, { ...first, id: 'clock', label: 'Clock movement' }] } })('stop the movement'), 'stopPlay', 'while it plays');
});

test('one piece plays alone by its name, and a name that fits no moving piece goes to Claude', () => {
  const box = STATES[12];
  const { runs, listed } = appWith(box);
  const asks = ['Show me how the lid opens.', 'show how the drawer slides out', 'show me how the lid opens and closes', 'play the lid', 'Play only the lid, please.', 'play just the drawer', 'play the drawer alone', 'show me how the lid and the drawer move', 'play both'];
  for (const words of asks) {
    assert.equal(runs(words), 'playAlone', words);
    assert.equal(commandsWith({ ...box, player: {} })(words), 'playAlone', `${words}, while all of it plays`);
    assert.equal(commandsWith({ ...box, round: null })(words), false, `${words}, with nothing to play`);
  }
  for (const words of ['show me how the handle opens', 'play the handle', 'play only the body', 'play the lid and the handle', 'show me how the lid is made', 'play a sound when the lid opens', 'show me how to open the lid']) assert.equal(runs(words), false, words);
  assert.equal(commandsWith({ ...box, player: { groups: ['top_lid'] } })('play it'), 'startPlay', 'then everything plays again');
  assert.ok(listed.some(({ examples }) => examples.includes('show me how the top lid moves')));
  assert.deepEqual(having('show me how the lid moves'), [], 'not when only one piece moves');
});

test('words for repeating play one piece, and without them it moves once', () => {
  const arm = appWith(ARM);
  const box = appWith(STATES[12]);
  const wheels = appWith(GEARED);
  const plays = [
    [arm, 'Swing the shoulder back and forth.'], [arm, 'move the elbow back and forth'], [arm, 'bend the elbow up and down over and over'],
    [box, 'open and close the lid over and over'], [box, 'open the lid again and again'], [box, 'lift the lid up and down'], [box, 'slide the drawer in and out'], [box, 'move the drawer back and forth'],
    [wheels, 'keep turning the small gear'], [wheels, 'keep the big gear spinning'], [wheels, 'turn the small gear round and round'],
  ];
  for (const [{ runs, splits }, words] of plays) {
    assert.equal(runs(words), 'playAlone', words);
    assert.equal(splits(words)[1], null, `${words}: all of it is the command`);
  }
  for (const words of ['open the lid', 'open the lid again']) assert.equal(box.runs(words), 'swing', words);
  for (const words of ['move the handle back and forth', 'move the holes up and down a bit', 'keep the lid closed']) assert.equal(box.runs(words), false, words);
});

test('what ends the recording and what describes the part is no command for the playing', () => {
  const plays = commandsWith({ ...STATES[3], player: {} });
  for (const words of ['stop and save', 'stop recording']) assert.equal(plays(words), 'stopCamera', words);
  for (const words of ['it plays a sound when you press it', 'the slower gear is bigger', 'make it move up and down', 'stop at the edge',
    'show me how it moves when the lid is open', 'how does it move past the pin', 'the motor runs at half speed', 'double speed gear', 'stop moving the lid', 'it should stop moving at the edge', 'start the movement at the edge']) assert.equal(plays(words), false, words);
  const starts = commandsWith({ ...STATES[3], recording: false, player: {}, alone: false }); // those for a recording count only alone
  for (const words of ['stop', 'slower', 'half speed', 'double speed', 'make it move']) assert.equal(starts(words), false, `${words}, at the start of a longer sentence`);
  assert.equal(starts('stop it'), 'stopPlay');
});

test('showing a movement to the camera is no command for the playing', () => {
  for (const player of [null, {}]) {
    const runs = commandsWith({ ...STATES[3], player });
    for (const words of ['Watch how it moves.', 'this is how it moves', 'see how it moves']) {
      assert.equal(runs(words), false, words);
      assert.equal(sides.movementWords(words), words);
    }
  }
  for (const words of [...START, ...STOP, ...PACE]) assert.equal(sides.movementWords(words), '', words);
});

test('asking for the list is a command of its own', () => {
  const { runs, splits } = appWith(STATES[0]);
  const asks = ['What can I say?', 'okay, what can you do', 'show me the commands please', 'Help!', 'help me', 'Can you help me, please?', 'what else can I say', 'What can I say here?', 'what can I say now', 'what can I do', 'what can I do here', 'show me what I can say', 'show the commands', 'list the commands'];
  for (const words of asks) assert.equal(runs(words), 'showSayings', words);
  for (const words of ['help me make a phone stand', 'what can I do to make it stronger', 'help me and make the wall 3 mm', 'show the commands on the lid']) {
    assert.equal(runs(words), false, words);
    assert.equal(splits(words), null, words);
  }
});

test('the questions of someone new open the list, and those that may be about a question of Claude\'s go to Claude then', () => {
  const either = ['What now?', 'okay, what now', 'How do I start?'];
  const asks = ['How does this work?', 'how does this app work', 'So how do I use this?', 'how do I use the app', 'What do I do now?', 'I need help.', 'show me what I can do'];
  for (const state of [STATES[0], STATES[3], STATES[5], STATES[6]]) {
    const { runs } = appWith(state);
    const answering = commandsWith({ ...state, asks: 'Which side is the hinge on?' });
    for (const words of [...asks, ...either]) assert.equal(runs(words), 'showSayings', words);
    for (const words of asks) assert.equal(answering(words), 'showSayings', `${words}, after a question`);
    for (const words of either) assert.equal(answering(words), false, `${words}, after a question`);
  }
  const { runs, splits } = appWith(STATES[3]);
  for (const words of ['What?', 'how does the lid work', 'how does this hinge work', 'how do I use the lid', 'how do I start the motor', 'I need help with the lid', 'what do I do with the lid', 'how do I use this and make the wall 3 mm']) {
    assert.equal(runs(words), false, words);
    assert.equal(splits(words), null, words);
  }
  for (const words of ['How does it work?', 'show me how it works']) assert.equal(runs(words), 'startPlay', words);
});

test('the model is compared with the part or the pictures only by the whole sentence', () => {
  const { runs } = appWith(STATES[0]);
  const seen = ['part', 'picture', 'pictures', 'photo', 'photos', 'camera', 'cameras'];
  const asks = seen.flatMap((it) => [`compare it with the ${it}`, `compare it to the ${it}`, `check it against the ${it}`, `does it match the ${it}`, `does the model match the ${it}`]);
  for (const words of [...asks, 'Check it.', 'check the model', 'compare', 'compare with the photos', 'Okay, compare the model with the pictures please.', 'does it match?', 'is it right']) assert.equal(runs(words), 'ask', words);
  for (const words of ['check the hole', 'compare the two sides', 'check the hole against the pictures', 'does the lid match the part', 'does it match the lid', 'compare it with the pictures and add a hole']) assert.equal(runs(words), false, words);
});

test('the words on the Fix it button have the model checked while the button shows', () => {
  const state = STATES[2];
  const { runs, splits, commandAfter } = appWith(state);
  const hidden = { part: partWith([body, { ...lid, off: true }]) };
  for (const words of ['Fix it.', 'fix that', 'fix this', 'repair it', 'fix the problem', 'fix the problems', 'fix the collision', 'fix the overlap', 'Okay, can you fix it please?', 'yeah, fix it']) {
    assert.equal(runs(words), 'ask', words);
    for (const other of [{ faults: [] }, hidden, { example: true }, { building: false }, { clicked: 'body' }, { asks: 'How wide is the slot?' }]) assert.equal(commandsWith({ ...state, ...other })(words), false, `${words}, with ${Object.keys(other)}`);
  }
  for (const faults of [[{ loose: { group: 'lid', pieces: 2 } }], [{ floating: { groups: ['lid'], nearest: '', gap: 5 } }]]) {
    assert.equal(commandsWith({ ...state, faults })('fix it'), 'ask');
    assert.equal(commandsWith({ ...state, ...hidden, faults })('fix it'), false);
  }
  for (const words of ['fix the hole at 5 mm', 'fix the hole', 'fix the lid', 'fix it to the wall', 'repair the hinge', 'fix it at 5 mm']) {
    assert.equal(runs(words), false, words);
    assert.equal(splits(words), null, words);
  }
  assert.equal(splits('zoom in on the lid and fix it'), null, 'only the lid is meant');
  assert.equal(commandAfter('make the wall 3 mm and fix it'), null);
});

const FAULTS = ["it's missing a lot of the details", "it's missing details", 'there are parts missing', "we're missing some parts", 'you missed something', "it doesn't look right", "that's not correct"];

test('a sentence that finds the model incomplete or wrong without naming anything compares it with the pictures, when there are any', () => {
  const state = { ...STATES[0], views: [{}] };
  const { runs, splits, commandAfter } = appWith(state);
  const more = ['Something is missing.', "It’s still missing some of the smaller details", 'that is wrong', "it doesn't match the pictures", "It's not right, it's missing a lot of details.", 'the model is incomplete'];
  for (const words of [...FAULTS, ...more].flatMap((it) => [it, `And ${it}`, `but ${it}`, `I think ${it}`, `And I think ${it}`])) {
    assert.equal(runs(words), 'ask', words);
    for (const other of [{ views: [] }, { example: true }, { building: false }, { clicked: 'body' }, { part: model.emptyPart() }]) assert.equal(commandsWith({ ...state, ...other })(words), false, `${words}, with ${Object.keys(other)}`);
    for (const asks of ['Does it look right?', 'Is the lid flat?', 'Hold it close and point at a missing detail.', 'I see two holes. Is that all?']) assert.equal(commandsWith({ ...state, asks })(words), false, `${words}, after "${asks}"`);
    for (const asks of ['Lay a ruler along the bottom of the base, end to end.', 'How wide is the slot?', 'Turn it over so I can see the underside.']) assert.equal(commandsWith({ ...state, asks })(words), 'ask', `${words}, after "${asks}"`);
  }
  for (const words of ["it's missing the slot", 'the spring is missing', "the lid doesn't look right on the left side", "the lid doesn't look right", "it's missing a hole", "it's missing details on the lid", 'you missed the two holes', 'there are two parts missing on the left', "it doesn't look right on the left side", "that's not the right side", "it's missing details and the wall is 3 mm", 'is something missing?']) {
    assert.equal(runs(words), false, words);
    assert.equal(splits(words), null, words);
  }
  assert.equal(splits("zoom in on the body, it doesn't look right"), null, 'only the body is meant');
  assert.equal(commandAfter("make the wall 3 mm, that's not correct"), null);
  assert.equal(commandsWith({ ...state, recording: true })("that's not right"), 'mark,ask');
});

const STOPS = ['stop and save', 'Stop the recording and save.', 'stop recording and save it', 'stop and save it', 'okay, save the recording', 'save and stop the recording', 'end this recording'];
const MARKS = ['mark that', 'mark a problem', 'Mark the problem.', 'mark this problem', 'mark that problem', 'mark this as wrong'];

test('a recording is stopped or marked only while it runs, and only by the whole sentence', () => {
  const [idle, live] = STATES.map(commandsWith);
  for (const words of STOPS) assert.equal(live(words, 'voice'), 'stopCamera', words);
  for (const words of MARKS) assert.equal(live(words, 'voice'), 'mark', words);
  for (const words of [...STOPS, ...MARKS]) assert.equal(idle(words), false, words);
  for (const words of ['save the recording button on the lid', 'mark the problem on the left side', 'the slide has a stop and save some room']) assert.equal(live(words), false, words);
  for (const words of ['save the project', 'save it']) assert.equal(live(words), 'saveAloud', words);
});

test('one piece is saved by its name, and other sentences about saving keep their meaning', () => {
  const [one, two] = [0, 7].map((i) => appWith(STATES[i]));
  for (const words of ['Save the lid as an STL.', 'save the lid as a 3MF', 'export only the top lid', 'print the lid', 'I want to 3D print only the top lid', 'save the project', 'save the pieces side by side', 'save the animation']) assert.equal(two.runs(words), 'saveAloud', words);
  for (const words of ['save the handle as an STL', 'save the lid to my computer', 'save the lid from breaking', 'print the handle', 'print the name on the lid', 'print the lid in red', 'can I print the lid?']) assert.equal(two.runs(words), false, words);
  assert.equal(one.runs('save the lid as an STL'), false);
  assert.deepEqual(two.commandAfter('make the wall 4 mm and save the lid as an STL'), ['make the wall 4 mm', 'save the lid as an STL']);
  assert.deepEqual(two.commandAfter('make the wall 4 mm and print the lid'), ['make the wall 4 mm', 'print the lid']);
  for (const words of ['print the case and the lid', 'save the case, the lid and the knob as an STL', 'save the case and the lid']) assert.equal(two.runs(words), 'saveAloud', words);
  assert.deepEqual(two.commandAfter('make the wall 4 mm and print the case and the lid'), ['make the wall 4 mm', 'print the case and the lid']);
  for (const words of ['print the lid and the handle', 'print the lid and handle', 'I want to print the lid and handle', 'save the lid, the handle and the case as an STL']) assert.equal(two.splits(words), null, words);
  for (const words of ['print everything except the lid', 'save everything except the lid as an STL', 'print all but the lid', 'export everything except the lid and the case as a STEP']) assert.equal(two.runs(words), 'saveAloud', words);
  assert.deepEqual(two.commandAfter('make the wall 4 mm and print everything except the lid'), ['make the wall 4 mm', 'print everything except the lid']);
  assert.equal(two.runs('print everything except the handle'), false);
  for (const words of ['print everything except the lid and the handle', 'print everything except the lid and handle', 'save everything except the lid, the handle and the case as an STL']) assert.equal(two.splits(words), null, words);
  assert.deepEqual(having('save the top lid as an STL'), having('show only the top lid'));
});

test('saving to the computer is asked for by the whole sentence', () => {
  const { runs } = appWith(STATES[0]);
  for (const words of ['Save it to my computer.', 'save the file to my computer', 'Can you download the model to this laptop, please?', 'save to the computer']) assert.equal(runs(words), 'saveAloud', words);
  for (const words of ['save the lid to my computer', 'save it to my computer stand', 'save it to the left']) assert.equal(runs(words), false, words);
});

const HALTS = ['Stop.', 'okay, stop', 'pause', 'pause recording', 'Pause the recording.'];
const DONE = ["I'm done.", 'I’m done', 'I am done', "we're done", 'okay, we are done now'];

test('"stop" and "I\'m done" only say that the recording goes on, and end nothing', () => {
  const [idle, live] = STATES.map(commandsWith);
  for (const words of [...HALTS, ...DONE]) {
    assert.equal(live(words, 'voice'), 'say', words);
    assert.equal(idle(words), false, words);
    assert.equal(commandsWith({ ...STATES[1], mode: 'measure' })(words), false, `${words}, while measuring`);
    assert.equal(commandsWith({ ...STATES[1], finishing: true })(words), false, `${words}, after pressing Stop`);
  }
  const plays = commandsWith({ ...STATES[3], player: {} });
  for (const words of ['stop', 'pause']) assert.equal(plays(words), 'stopPlay', words);
  const asked = commandsWith({ ...STATES[1], asks: 'Are there more holes?' });
  for (const words of HALTS) assert.equal(asked(words), 'say', words);
  for (const words of DONE) assert.equal(asked(words), false, `${words}, as an answer`);
  for (const words of ['stop and pin are one piece', 'the stop', "I'm done with the lid", 'pause the recording light on the lid']) assert.equal(live(words), false, words);
});

test('a kind of file that cannot be made is answered on the page, also at the end of a longer sentence', () => {
  const { runs, commandAfter } = appWith(STATES[0]);
  for (const words of ['save it as a DXF', 'Export it as an OBJ.', 'save a picture of it']) {
    assert.equal(runs(words), 'refuseFile', words);
    assert.deepEqual(commandAfter(`Make the wall 4 mm and ${words}`), ['Make the wall 4 mm', words]);
  }
  for (const words of ['add a picture frame', 'save the drawing area for later']) assert.equal(runs(words), false, words);
});

test('a kind of file alone is a command only while the page asks which one to save', () => {
  const [open, late, closed] = [Date.now() + 9000, Date.now() - 1, 0].map((whichFile) => commandsWith({ ...STATES[0], whichFile }));
  for (const words of ['STL', 'as STEP', 'the project']) {
    assert.equal(open(words), 'saveAloud', words);
    for (const runs of [late, closed]) assert.equal(runs(words), false, words);
  }
  assert.equal(open('the step is 3 mm high'), false);
});

test('a stop said just before pressing Stop is no second press', () => {
  const runs = commandsWith({ ...STATES[1], finishing: true });
  for (const words of STOPS) {
    assert.equal(runs(words, 'voice'), false, words);
    assert.equal(runs(words, 'typed'), 'stopCamera', words);
  }
});

test('the picture is frozen by a whole sentence, while there is one on screen that is not being measured on', () => {
  const inMode = (mode) => commandsWith({ ...STATES[0], mode });
  const asks = ['freeze', 'Freeze it.', 'okay, freeze the picture', 'freeze that', 'let me measure it', 'measure this', 'measure on the picture'];
  for (const words of asks) {
    for (const mode of ['live', 'photo']) assert.ok(inMode(mode)(words), `${mode}: ${words}`);
    for (const mode of ['idle', 'playing', 'measure']) assert.ok(!inMode(mode)(words), `${mode}: ${words}`);
  }
  for (const words of ['the slot measures 8 mm', 'measure the slot', 'measure this 8 mm slot', 'freeze the lid']) assert.ok(!inMode('live')(words), words);
});

test('the view is modelled by a whole sentence, while there is a picture and Claude can build from it', () => {
  const inState = (more) => commandsWith({ ...STATES[0], mode: 'live', ...more });
  const asks = ['model this view', 'Model this side.', 'okay, study this view please', 'study this side'];
  for (const words of asks) {
    for (const mode of ['live', 'photo']) assert.equal(inState({ mode })(words), '$,ask', `${mode}: ${words}`);
    for (const mode of ['idle', 'talk', 'playing', 'measure']) assert.equal(inState({ mode })(words), false, `${mode}: ${words}`);
    assert.equal(inState({ building: false })(words), false, `only recording: ${words}`);
  }
  for (const words of ['look at this', 'look at this side', 'model this', 'model this side with a slot', 'this side']) assert.equal(inState()(words), false, words);
});

test('a piece is removed by a whole sentence, when its name leaves no doubt', () => {
  const runs = commandsWith(STATES[3]);
  for (const words of ['Remove the lid.', 'okay, delete the lid', 'get rid of the lid please']) assert.ok(runs(words), words);
  for (const words of ['remove the handle', 'remove it', 'remove the lid and make the wall 3 mm', 'remove the lid from the picture', 'remove the edge of the lid']) assert.equal(runs(words), false, words);
});

test('a piece that is not wanted is removed by a whole sentence, unless that may answer Claude', () => {
  const spring = { ...body, id: 'coil', group: 'spring' };
  const state = { part: partWith([body, { ...body, id: 'rib' }, lid, spring], [{ ...joint, type: 'hinge' }]), pieces: 3 };
  const [runs, asked] = [state, { ...state, asks: 'Does it need a lid?' }].map(commandsWith);
  const starts = ["I don't want", 'I don’t want', "we don't need", "I don't need", 'We do not need'];
  const removes = [
    ...starts.flatMap((start) => ['the lid', 'the lid any more.', 'the lid anymore, please', 'the lid and the spring', 'the lid, the spring and the lid any more'].map((rest) => `${start} ${rest}`)),
    'Lose the lid.', 'Can you lose the lid?', 'lose the lid and the spring', "okay, we don't need the lid", "Right, we don't need the lid", 'right, lose the lid',
  ];
  for (const words of removes) {
    assert.equal(runs(words), 'removeNamed', words);
    assert.equal(asked(words), false, `${words}, as an answer`);
  }
  assert.equal(asked('remove the lid'), 'removeNamed');
  for (const words of ["I don't want the lid to open so far", "I don't want the lid that thick", "we don't need the lid any more than 3 mm thick", "I don't want the lid and the spring to touch", "we don't need the lid and the handle", "we don't need the body", "we don't need the lid?", "I don't want it", 'lose the edge of the lid', "I don't want the lid any more, make the wall 3 mm"]) assert.equal(runs(words), false, words);
});

test('"take out the" and "remove all the" remove a piece too, but what may mean opening or sliding it goes to Claude', () => {
  const hole = (id) => ({ id, label: 'Hole', type: 'hole' });
  const one = commandsWith({ part: partWith([body, { ...hole('holes'), label: 'Holes' }]), pieces: 1 });
  const two = commandsWith({ part: partWith([body, hole('hole_1'), hole('hole_2')]), pieces: 1 });
  assert.equal(one('Take out the holes.'), 'removeNamed');
  assert.equal(two('take out the hole'), false, 'which of the two?');
  for (const words of ['Remove all the holes', 'okay, remove all of the holes please', 'delete all the holes', 'delete all of the holes', 'get rid of all the holes', 'take out all the holes']) {
    for (const runs of [one, two]) assert.equal(runs(words), 'removeNamed', words);
  }
  for (const words of ['remove all the ribs', 'remove all the holes on the left', 'remove all the holes and make it wider']) assert.equal(two(words), false, words);

  const [hinged, sliding] = [STATES[3], STATES[4]].map(commandsWith);
  assert.equal(hinged('take out the lid'), 'removeNamed');
  assert.equal(sliding('take out the lid'), false);
  for (const words of ['take the lid off', 'take off the lid', 'take the lid out']) for (const runs of [hinged, sliding]) assert.equal(runs(words), false, words);
});

test('a piece is removed in other words too, and "that" in front of the camera needs a name that only one thing has', () => {
  const slot = { id: 'slot', label: 'Slot', type: 'cut' };
  const hole = (id, label = 'Hole') => ({ id, label, type: 'hole' });
  const features = [body, slot, { ...body, id: 'rib' }, hole('holes', 'Holes')];
  const [runs, live] = [false, true].map((on) => commandsWith({ part: partWith(features), pieces: 1, live: on }));
  const verbs = ['remove', 'delete', 'get rid of', 'erase', 'take away', 'scrap', 'ditch', 'take out', 'lose'];
  const removes = [
    ...verbs.flatMap((verb) => ['the slot', 'that slot.', 'those holes, please', 'that slot and the rib', 'the slot, the rib'].map((rest) => `${verb} ${rest}`)),
    'Take the slot away.', 'okay, take that slot away please', 'take those holes away', 'Take the slot, the rib away', 'right, erase the slot', 'Right, scrap the rib', 'right, ditch those holes', 'erase all the holes', 'take away all of the holes',
  ];
  for (const words of removes) for (const [where, run] of Object.entries({ runs, live })) assert.equal(run(words), 'removeNamed', `${where}: ${words}`);
  for (const words of ['take off the rib', 'take the rib off', 'cut out the slot', 'cut the slot out', 'erase that', 'scrap it', 'take that away', 'delete that handle', 'erase the edge of the slot', 'take the slot away from the edge', 'take away the slot and make it wider']) {
    for (const run of [runs, live]) assert.equal(run(words), false, words);
  }

  for (const more of [{ ...slot, id: 'side_slot', label: 'Side slot' }, { ...slot, id: 'opening', label: 'Opening', type: 'slot' }]) {
    const [still, shown] = [false, true].map((on) => commandsWith({ part: partWith([...features, more]), pieces: 1, live: on }));
    assert.equal(still('delete that slot'), 'removeNamed');
    for (const words of ['delete that slot', 'take that slot away', 'lose that slot', 'take out that slot']) assert.equal(shown(words), false, words);
    for (const words of ['delete the slot', 'delete that rib']) assert.equal(shown(words), 'removeNamed', words);
  }
  for (const on of [false, true]) assert.equal(commandsWith({ part: partWith([body, hole('hole_1'), hole('hole_2')]), pieces: 1, live: on })('delete that hole'), false, 'which of the two?');
  assert.equal(commandsWith(STATES[4])('take out that lid'), false, 'it may mean sliding it');
});

test('"remove this" takes out the step that was clicked on, unless something that stays needs it', () => {
  const part = partWith([body, { ...body, id: 'rib' }]);
  const [rib, plate, none] = ['rib', 'body', null].map((clicked) => commandsWith({ part, pieces: 1, clicked }));
  for (const words of ['Remove this.', 'okay, delete this please', 'get rid of this']) {
    assert.equal(rib(words), 'removeClicked', words);
    for (const runs of [plate, none]) assert.equal(runs(words), false, words);
  }
  for (const words of ['remove this edge', 'remove it', 'remove this and add a hole']) assert.equal(rib(words), false, words);
});

test('"hide this" and "show only this" are about the piece that was clicked on, and go to Claude without a click', () => {
  const part = partWith([body, { ...body, id: 'hole', op: 'cut' }, lid]);
  const [plate, hole, top, none] = ['body', 'hole', lid.id, null].map((clicked) => commandsWith({ part, pieces: 2, clicked }));
  for (const words of ['Hide this.', 'okay, hide this piece please', 'hide this part']) {
    for (const runs of [plate, hole, top]) assert.equal(runs(words), 'hideClicked', words);
    assert.equal(none(words), false, words);
  }
  for (const words of ['Show only this.', 'show me only this', 'show only this piece']) {
    for (const runs of [plate, top]) assert.equal(runs(words), 'showClickedAlone', words);
    for (const runs of [hole, none]) assert.equal(runs(words), false, words);
  }
  for (const words of ['hide this edge', 'hide it', 'hide this and add a hole', 'show this']) assert.equal(top(words), false, words);
});

const BUTTONS = { Front: 'front', Top: 'top', Side: 'right', Back: 'back', Left: 'left', Bottom: 'bottom', '3D': 'iso' };

test('a new part is started by a whole sentence about everything, also when a piece has a similar name', () => {
  const named = ['whole_thing', 'whole_model', 'whole_part'].map((id, i) => ({ ...body, id, group: id, at: [i * 30, 0, 0] }));
  for (const features of [[body], [body, ...named]]) {
    const { runs, splits } = appWith({ part: partWith(features), pieces: features.length });
    for (const words of ['start over', 'Clear everything.', 'clear it all', 'Delete everything', 'okay, remove everything please', 'Delete the whole thing.', 'delete the whole model', 'No, delete the whole part', 'throw it all away', "Let's start from zero"]) {
      assert.equal(runs(words), 'nextPart', words);
    }
    for (const words of ['delete everything on the left', 'remove everything except the lid', 'clear everything inside', 'delete it', 'remove that', 'delete the whole thing on the left']) {
      assert.equal(runs(words), false, words);
      assert.equal(splits(words), null, words);
    }
  }
});

test('"new project" and "new model" start a new part, only as the whole sentence and unless a step or piece has that name', () => {
  const ways = (word) => [`New ${word}.`, `Start a new ${word}`, `Okay, begin a new ${word}`, `Can you make a new ${word}, please?`];
  const { runs, splits } = appWith({ ...STATES[0], part: { ...STATES[0].part, name: 'Model project' } });
  for (const words of [...ways('project'), ...ways('model')]) assert.equal(runs(words), 'nextPart', words);
  for (const words of ['start a new one', 'make a new model for the lid', 'new project box', 'new model and make it 40 mm wide']) {
    assert.equal(runs(words), false, words);
    assert.equal(splits(words), null, words);
  }
  assert.equal(runs('open a project'), 'say');
  assert.equal(runs('save the project'), 'saveAloud');
  for (const [word, other] of [['project', 'model'], ['model', 'project']]) {
    for (const more of [{ group: `${word}_box` }, { id: `${word}_stand` }, { label: `Small ${word}` }]) {
      const named = commandsWith({ part: partWith([body, { ...body, id: 'extra', ...more }]), pieces: 2 });
      for (const words of ways(word)) assert.equal(named(words), false, words);
      for (const words of ways(other)) assert.equal(named(words), 'nextPart', words);
      assert.equal(named('new part'), 'nextPart');
    }
  }
});

test('the name on a view button does what the button does, only as the whole sentence', () => {
  const runs = commandsWith(STATES[0]);
  for (const [name, view] of Object.entries(BUTTONS)) {
    assert.equal(runs(name), `turn ${view}`, name);
    assert.equal(runs(`Okay, ${name}.`, 'voice'), `turn ${view}`, name);
  }
  for (const words of ['Inside', 'the inside']) assert.equal(runs(words), 'showInside', words);
  for (const words of ['right', 'top hinge', 'the hole on top', 'inside the lid', 'front and back']) assert.equal(runs(words), false, words);
});

test('the name on a view button is an answer while Claude asks, and names the side shown to the camera', () => {
  for (const state of [{ ...STATES[0], asks: 'Which side is the hole on?' }, { ...STATES[1], live: true }]) {
    const runs = commandsWith(state);
    for (const words of [...Object.keys(BUTTONS), 'inside', 'the inside']) assert.equal(runs(words), false, words);
    assert.equal(runs('show me the top'), 'turn top');
  }
});

test('"take apart" and "put together" work without "it", on a part with several pieces', () => {
  const [one, , two] = STATES.map(commandsWith);
  for (const words of ['Take apart', 'pull apart', 'take it apart', 'Put together', 'put it together', 'put it back together']) {
    assert.equal(two(words), 'showApart', words);
    assert.equal(one(words), false, words);
  }
});

const APART = ['Exploded view', 'Show me an exploded view.', 'show the exploded view', 'Explode it', 'explode the model', 'Okay, take the model apart please', 'take the whole thing apart', 'Take everything apart', 'pull the part apart', 'Spread the pieces out', 'spread out the pieces', 'disassemble it'];
const TOGETHER = ['Assemble it', 'reassemble the model', 'Put it all together', 'put it all back together', 'Put everything back together.', 'put the pieces back together', 'put all the pieces back together', 'put the model back together'];

test('an exploded view and the way back only change the view, on a part with several pieces', () => {
  const two = appWith(STATES[2]);
  const one = appWith(STATES[0]);
  const lifted = appWith({ ...STATES[10], pieces: 2 });
  for (const words of [...APART, ...TOGETHER]) {
    assert.equal(two.runs(words), 'showApart', words);
    assert.equal(two.commandIn(words).viewOnly, true, words);
    assert.equal(lifted.runs(words), 'showApart', `${words}, with a piece lifted out`);
    assert.equal(one.runs(words), false, words);
    assert.equal(two.splits(`${words.replace('.', '')} and make the wall 3 mm`)?.[1], 'make the wall 3 mm', words);
  }
  assert.equal(two.runs('put it back'), 'redo');
  assert.equal(lifted.runs('put the pieces back'), 'putPiecesBack');
  for (const words of ['take the lid apart', 'explode the lid', 'put the pieces together', 'put the lid and the box back together', 'assemble it with screws', 'spread the holes out', 'make an exploded view']) assert.equal(two.runs(words), false, words);
});

test('an exploded view goes to Claude when the part or a step is called something like it', () => {
  const runsWith = (step, name = '') => commandsWith({ part: { ...partWith([body, { ...lid, ...step }]), name }, pieces: 2 });
  for (const [runs, words] of [
    [runsWith({ label: 'Exploded view' }), 'show me an exploded view'],
    [runsWith({ id: 'exploded_view_plate' }), 'exploded view'],
    [runsWith({ group: 'chess_pieces' }), 'spread the pieces out'],
    [runsWith({}, 'Chess pieces'), 'put the pieces back together'],
    [runsWith({ label: 'Model' }), 'take the model apart'],
    [runsWith({}, 'Explode it'), 'explode it'],
  ]) {
    assert.equal(runs(words), false, words);
    assert.equal(runs('take everything apart'), 'showApart', `${words}: the other ways still work`);
  }
});

test('measuring is left by a whole sentence, and outside measuring the same words keep their meaning', () => {
  const inMode = (mode, more) => commandsWith({ ...STATES[0], mode, waiting: [{}], ...more });
  const meanings = {
    'Cancel that.': 'undo', 'no, cancel it': 'undo', 'go back': 'undo', 'never mind': 'cancel', 'okay, nevermind': 'cancel',
    cancel: false, 'back to the camera': false, 'stop measuring': false, 'cancel measuring please': false, unfreeze: false,
  };
  for (const [words, meaning] of Object.entries(meanings)) {
    assert.equal(inMode('measure')(words), 'closeMeasure', words);
    assert.equal(inMode('measure', { alone: false })(words), meaning, `${words}, at the start of a longer sentence`);
    for (const mode of ['live', 'photo', 'idle']) assert.equal(inMode(mode)(words), meaning, `${mode}: ${words}`);
  }
  for (const words of ['undo that', 'go back two steps', 'take that back']) assert.equal(inMode('measure')(words), 'undo', words);
});

test('the ruler is settled by a whole sentence, only while a size is open', () => {
  const words = ['use the ruler', 'Use the ruler size.', 'the ruler is right', 'take the ruler size', 'keep mine', 'No, keep my size please', 'my size is right', 'ignore the ruler', 'use the ruler for the wall', 'keep my wall'];
  for (const said of words) {
    assert.equal(commandsWith(STATES[11])(said), 'settleRuler', said);
    assert.equal(commandsWith({ ...STATES[11], alone: false })(said), 'settleRuler', said);
    assert.equal(commandsWith(STATES[0])(said), false, said);
  }
  for (const said of ['use the ruler to see how long it is', 'keep mine and add a hole', 'keep my lid']) assert.equal(commandsWith(STATES[11])(said), false, said);
  assert.deepEqual(having('use the ruler'), [11]);
});

test('"try again" is listed and counts only while the button is on offer, and only as the whole sentence', () => {
  assert.deepEqual(having('try again'), [3]);
  const offered = commandsWith({ ...STATES[0], retry: true });
  for (const words of ['try again', 'Try that again.', 'please try again', 'Okay, try again please.', 'Retry']) {
    assert.equal(offered(words), 'tryAgain', words);
    assert.equal(commandsWith(STATES[0])(words), false, words);
  }
  for (const words of ['try', 'try that', 'try a bigger hole again', 'try again with a bigger hole', 'try again and add a hole']) assert.equal(offered(words), false, words);
});

test('a question about a known size is answered on the page, also right after Claude asked something', () => {
  const [state] = STATES;
  for (const asks of ['', 'How wide is the slot?']) {
    const runs = commandsWith({ ...state, asks });
    for (const words of ['How thick is the wall?', "Okay, what's the wall thickness?", 'how thick is the wall in inches', 'how thick is the wall right now']) assert.equal(runs(words), 'sayKnownSize', words);
    for (const words of ['how thick is the lid', 'how thick is the wall and make it 4 mm']) assert.equal(runs(words), false, words);
  }
  assert.equal(commandsWith({ ...state, example: true })('how thick is the wall'), false, 'the example is not their part');
  assert.equal(commandsWith({ ...state, part: { ...state.part, features: [] } })('how thick is the wall'), false, 'there is no model yet');
});

test('a question about a plain number of a step is answered on the page, and an unclear one goes to Claude', () => {
  const [state] = STATES;
  const feet = { id: 'feet', type: 'cylinder', at: [8, 0, 0], d: 18, h: 5 };
  const hole = { id: 'table_holes', type: 'hole', at: [8, 0, 5], d: 4.5, depth: 'through' };
  const now = { ...state, part: partWith([body, feet, hole, { ...hole, id: 'side_holes', d: 3 }]) };
  for (const words of ['How tall are the feet?', 'how big are the table holes', 'what is the diameter of the feet in inches']) assert.equal(commandsWith(now)(words), 'sayPlainSize', words);
  for (const words of ['how big are the holes', 'how big are the feet', 'how tall are the feet and make them 8 mm']) assert.equal(commandsWith(now)(words), false, words);
  assert.equal(commandsWith(now)('how thick is the wall'), 'sayKnownSize');
  assert.equal(commandsWith({ ...now, example: true })('how tall are the feet'), false, 'the example is not their part');
});

test('asking for units switches them, or says which there are, unless the words may be an answer or belong to a size', () => {
  const [state] = STATES;
  const { runs, commandAfter } = appWith(state);
  for (const words of ['in inches please', 'in inches', 'can I see it in inches', 'use inches', 'show inches', 'I want inches', 'work in inches', 'Inches, please.', 'put it in inches', 'convert it to inches']) assert.equal(runs(words), 'units', words);
  assert.equal(commandsWith({ ...state, units: 'in' })('in millimetres'), 'units');
  for (const words of ['use cm', 'show it in centimetres', 'in centimetres please', 'switch to feet', 'I want centimetres', 'cm please']) assert.equal(runs(words), 'sayAloud', words);
  for (const words of ['make it 5 cm', 'make it 5 inches', 'use 5 cm', 'I want 5 inches', '5 inches please', 'inches', 'I want feet', 'feet please']) assert.equal(runs(words), false, words);

  for (const other of [{ asks: 'What is the 5 in?' }, { waiting: [{ who: 'person', text: 'a box 5 by 3', fresh: true }] }]) {
    const unsure = commandsWith({ ...state, ...other });
    for (const words of ['in inches please', 'in centimetres', 'use feet', 'inches please', 'I want inches', 'I want it in inches', 'cm please', 'I want cm', 'go to feet']) assert.equal(unsure(words), false, words);
    for (const words of ['show it in inches', 'work in inches', 'I want to see it in inches']) assert.equal(unsure(words), 'units', words);
    assert.equal(unsure('show it in centimetres'), 'sayAloud');
  }

  for (const words of ['make it 5 by 3, in inches', 'make it 5 by 3, inches please', 'make it 5 by 3, I want inches', 'make it 5 wide and use cm', 'make it 5 wide, cm please']) assert.equal(commandAfter(words), null, words);
  assert.deepEqual(commandAfter('make the wall 4 mm and show it in inches'), ['make the wall 4 mm', 'show it in inches']);
});

test('a question about the size of the whole model is answered on the page, also for the example and before there is a model', () => {
  const [state] = STATES;
  for (const now of [state, { ...state, example: true }, { ...state, part: model.emptyPart() }, { ...state, asks: 'How wide is the slot?' }]) {
    for (const words of ['How big is it?', 'how long is it', 'what are the measurements', 'tell me the dimensions', 'show me the size', 'what is the total length', 'how tall is it in inches', 'how tall is it right now']) assert.equal(commandsWith(now)(words), 'sayWholeSize', words);
    assert.equal(commandsWith(now)('how big is the lid'), false);
  }
});

test('a question about the size of one piece is answered on the page, also when that piece has a thickness', () => {
  const params = { t: { value: 3, unit: 'mm', label: 'Lid thickness', source: 'said' } };
  const state = { part: { ...partWith([body, { ...lid, depth: 't' }], [{ ...joint, type: 'hinge' }]), params }, pieces: 2 };
  for (const now of [state, { ...state, example: true }]) {
    for (const words of ['How big is the lid?', 'what size is the lid', 'how long is the lid', 'how wide is the body']) assert.equal(commandsWith(now)(words), 'sayPieceSize', words);
  }
  assert.equal(commandsWith(state)('how thick is the lid'), 'sayKnownSize');
  assert.equal(commandsWith(state)('how big is the lid and make it longer'), false);
});

test('a question about the weight is answered on the page, unless it is about a bought piece or says more', () => {
  const state = STATES[3];
  for (const now of [state, { ...state, example: true }, { ...state, asks: 'How wide is the slot?' }]) {
    for (const words of ['How heavy is it?', 'how much does it weigh', 'Okay, what does it weigh?', 'how heavy is the lid', 'how much does the lid weigh', 'what does the lid weigh', 'How much filament do I need?', 'how much plastic does it use', 'how much filament does the lid need']) assert.equal(commandsWith(now)(words), 'sayWeight', words);
  }
  assert.equal(commandsWith({ ...state, part: model.emptyPart() })('how heavy is it'), 'sayWeight');
  for (const words of ['how heavy is it and make it lighter', 'how heavy is the handle', 'how heavy is this', 'it is too heavy']) assert.equal(appWith(state).splits(words), null, words);
  assert.equal(commandsWith(BUYS)('how heavy is the motor'), false);
  assert.equal(commandsWith(BUYS)('how much plastic does the motor need'), false);
});

test('a question about whether the model stands is answered on the page, and a wish for it to stand better is not', () => {
  const state = STATES[3];
  for (const now of [state, { ...state, example: true }, { ...state, part: model.emptyPart() }]) {
    for (const words of ['Will it tip over?', 'does it tip over', 'will it fall over', 'does it stand on its own', 'does it stand by itself', 'is it stable']) assert.equal(commandsWith(now)(words), 'sayStanding', words);
  }
  for (const words of ['make it more stable', 'will it tip over and make the base wider']) assert.equal(appWith(state).splits(words), null, words);
});


test('a question whether it fits on a printer or in a box is answered on the page, unless it is about something else', () => {
  const state = STATES[3];
  for (const now of [state, { ...state, example: true }, { ...state, units: 'in' }, { ...state, asks: 'How wide is the slot?' }]) {
    for (const words of ['Will it fit on my printer?', 'is it too big for my printer', 'Okay, does the lid fit on a 220 by 220 bed?', 'does it fit on a 256 mm bed', 'can I print it on a bed of 180 by 180', 'can I print the lid on my printer', 'does it fit in a 200 mm cube', 'will it fit in a box of 300 by 200 by 100']) assert.equal(commandsWith(now)(words), 'sayFits', words);
  }
  for (const words of ['does the lid fit in the body', 'does the handle fit on my printer', 'will it fit on my printer and make it smaller', 'make it fit on a 220 by 220 bed']) assert.equal(commandsWith(state)(words), false, words);
  assert.equal(commandsWith(BUYS)('does the motor fit on my printer'), false);
});

test('a question about the volume is answered on the page, unless it is about the room inside', () => {
  const state = STATES[3];
  for (const now of [state, { ...state, example: true }, { ...state, part: model.emptyPart() }]) {
    for (const words of ['What is the volume?', 'Okay, what is its volume?']) assert.equal(commandsWith(now)(words), 'sayVolume', words);
  }
  assert.equal(commandsWith(state)('what is the volume of the lid'), 'sayVolume');
  for (const words of ['how much fits in it', 'how much space is inside', 'what is the volume of the handle']) assert.equal(commandsWith(state)(words), false, words);
  assert.equal(commandsWith(BUYS)('what is the volume of the motor'), false);
});

test('a question about how far a piece goes is answered on the page, also on the example', () => {
  const state = STATES[12];
  for (const now of [state, { ...state, example: true }, { ...state, asks: 'How far should it open?' }]) {
    for (const words of ['How far does the lid open?', 'how far does the drawer slide out']) assert.equal(commandsWith(now)(words), 'sayHowFar', words);
  }
  assert.equal(commandsWith(state)('how far does the lid open and make it 90 degrees'), false);
  assert.equal(commandsWith(STATES[0])('how far does the lid open'), false, 'nothing moves');
});

test('a question about how many copies a step makes is answered on the page', () => {
  const feet = { id: 'feet', type: 'cylinder', at: [58, 0, 0], d: 18, h: 5, repeat: { circle: { count: 4, axis: 'Z' } } };
  const state = { ...ARM, part: { ...ARM.part, features: [...ARM.part.features, feet] } };
  for (const said of ['How many feet are there?', 'how many feet does it have']) assert.equal(commandsWith(state)(said), 'sayCopies', said);
  assert.equal(commandsWith(state)('how many feet does it have and add one more'), false);
  assert.equal(commandsWith(ARM)('how many feet are there'), false, 'no such step');
});

test('a question about two joints is answered on the page, and listed only when one hinge carries another', () => {
  const words = 'how far is it from the shoulder to the elbow';
  const listed = (state) => listedIn(state).filter((said) => said.startsWith('how far is it from'));
  for (const now of [ARM, { ...ARM, example: true }]) for (const said of [words, 'What is the distance between the shoulder and the elbow in inches?']) assert.equal(commandsWith(now)(said), 'sayPivotsApart', said);
  assert.equal(commandsWith(ARM)(`${words} and make it longer`), false);
  assert.equal(commandsWith(STATES[0])(words), false, 'nothing moves');
  assert.deepEqual(listed(ARM), [words]);
  assert.deepEqual(listed(SLOTTED), []);
});

test('a question about what moves is answered on the page once there is a model', () => {
  for (const now of [ARM, STATES[0], { ...ARM, example: true }]) for (const said of ['How many axes does it have?', 'how many joints are there', 'how many moving pieces does it have', 'how many degrees of freedom does it have', 'Which pieces can move?']) assert.equal(commandsWith(now)(said), 'sayMoving', said);
  assert.equal(commandsWith(ARM)('how many axes does it have and add one more'), false);
  assert.equal(commandsWith(STATES[5])('how many axes does it have'), false, 'no model');
});

test('a question about reach is answered on the page, and listed only for a chain of joints', () => {
  const sized = { ...ARM, part: { ...ARM.part, params: { reach: { value: 300, unit: 'mm', label: 'Reach', source: 'said' } } } };
  const listed = (state) => appWith(state).listed.some(({ examples }) => examples.includes('how far can it reach'));
  for (const now of [ARM, sized, { ...ARM, example: true }]) for (const said of ['How far can it reach?', 'what is its reach', 'how far does the forearm reach']) assert.equal(commandsWith(now)(said), 'sayReach', said);
  assert.equal(commandsWith(ARM)('how far can it reach and make it longer'), false);
  assert.equal(commandsWith(STATES[0])('how far can it reach'), false, 'nothing moves');
  assert.ok(listed(ARM));
  for (const state of [STATES[0], STATES[3]]) assert.ok(!listed(state));
});

test('a question about what to buy is answered on the page once there is a model, and listed only when something is bought', () => {
  const words = ['What do I need to buy?', 'which parts do I need to buy', 'what parts do I need', 'Can you give me a parts list, please?'];
  const listed = (state) => appWith(state).listed.some(({ group }) => group === 'Buying');
  for (const state of [BUYS, STATES[0], { ...BUYS, example: true }]) for (const said of words) assert.equal(commandsWith(state)(said), 'sayToBuy', said);
  for (const said of words) assert.equal(commandsWith(STATES[5])(said), false, `${said}, with no model`);
  for (const said of ['what do I need to buy and make the wall 3 mm', 'what do I need to know', 'add the parts I need to buy', 'which parts do I need to glue']) assert.equal(commandsWith(BUYS)(said), false, said);
  assert.ok(listed(BUYS));
  const hidden = { ...BUYS, part: partWith(BUYS.part.features.map((f) => ({ ...f, off: f.type === 'bought' }))) };
  for (const state of [STATES[0], STATES[5], hidden]) assert.ok(!listed(state));
});

test('a question about a gear ratio is answered on the page and listed, only when a tie gives one', () => {
  const words = ['What is the gear ratio?', "what's the ratio", 'How many times does the small gear turn for one turn of the big one?', 'how fast does the output turn at 100 rpm'];
  const listed = (state) => appWith(state).listed.some(({ examples }) => examples.includes('what is the gear ratio'));
  for (const now of [GEARED, { ...GEARED, example: true }]) for (const said of words) assert.equal(commandsWith(now)(said), 'sayGearing', said);
  assert.ok(listed(GEARED));
  assert.equal(commandsWith(GEARED)('what is the gear ratio and make it 3 to 1'), false);
  for (const state of [STATES[0], STATES[3]]) {
    for (const said of words) assert.equal(commandsWith(state)(said), false, said);
    assert.ok(!listed(state));
  }
});

test('a question about what to buy is answered on the page, and listed only when the model has bought parts', () => {
  const listed = (state) => appWith(state).listed.some(({ examples }) => examples.includes('what do I need to buy'));
  const opening = { ...BUYS, part: partWith(BUYS.part.features.map((f) => (f.type === 'bought' ? { ...f, op: 'cut' } : f))) };
  const hidden = { ...BUYS, part: partWith(BUYS.part.features.map((f) => (f.type === 'bought' ? { ...f, off: true } : f))) };
  for (const now of [BUYS, { ...BUYS, example: true }, { ...BUYS, asks: 'How long is the screw?' }, STATES[0]]) {
    for (const words of [
      'What do I need to buy?', 'which parts do I have to buy', 'What screws do I need?', 'give me the shopping list', 'Can you give me a shopping list, please?', 'how many screws do we need',
      'what size screws do I need', 'which nuts and bolts do I need to order', 'Which belt do I need?', 'what belt do I need', 'which belt do I need to buy', 'tell me what I need to buy', 'what else do I need to buy for this', 'what stepper motors should I get', "what's on the shopping list", 'what has to be bought',
    ]) assert.equal(commandsWith(now)(words), 'sayToBuy', words);
  }
  for (const words of ['What motors does it use?', 'which bearings are in it', 'how many bolts does it have']) assert.equal(commandsWith(BUYS)(words), 'sayToBuy', words);
  const holes = { ...STATES[0], part: partWith([body, { id: 'screws', type: 'hole', d: 3, depth: 'through', at: [0, 0, 5] }]) };
  assert.equal(commandsWith(holes)('What screws does it use?'), false);
  for (const words of [
    'add the screws I need to buy', 'what do I need to buy and add the screws', 'give me the shopping list and make the wall 3 mm', 'which screws do I need for the lid', 'I need screws', 'use the screws I have to buy',
    'what do I need', 'what parts do I need to print', 'what screws do I need to move', 'what do I need to change', 'make a shopping list holder',
  ]) assert.equal(appWith(BUYS).splits(words), null, words);
  assert.ok(listed(BUYS));
  for (const state of [STATES[0], opening, hidden]) assert.ok(!listed(state));
});

test('a turn by some degrees turns the view, but not a crank, what the camera shows or what Claude asked about', () => {
  const crank = { part: partWith([body, { ...body, id: 'crank', group: 'crank' }], [{ ...joint, id: 'crank_hinge', group: 'crank', type: 'hinge', max: 360 }]), pieces: 2 };
  const { runs, splits, commandAfter } = appWith(crank);
  const turns = ['rotate it 90 degrees', 'turn it a bit to the right', 'rotate left', 'tilt it up', 'spin it around', 'turn it 180', 'spin it', 'rotate the model'];
  for (const words of turns) {
    assert.equal(runs(words), 'turnBy', words);
    assert.equal(commandsWith({ ...crank, live: true })(words), false, `${words}, in front of the camera`);
    assert.equal(commandsWith({ ...crank, asks: 'Which way does it turn?' })(words), false, `${words}, as an answer`);
  }
  assert.match(runs('turn the crank 90 degrees'), /swingPartly/);
  const upright = appWith({ ...crank, part: { ...crank.part, joints: crank.part.joints.map((j) => ({ ...j, axis: '+Z' })) } });
  for (const words of ['turn the crank left 45 degrees', 'rotate the crank to the right']) assert.equal(upright.runs(words), 'stopPlay,swingPartly', words);
  assert.equal(upright.runs('turn it left 45 degrees'), 'turnBy');
  assert.equal(runs('turn it to the left'), 'turn left');
  assert.equal(runs('rotate the model to the right'), 'turn right');
  assert.equal(runs('turn the model around'), 'turn other');
  assert.deepEqual(splits('turn it a bit to the right and make the wall 3 mm'), ['turn it a bit to the right', 'make the wall 3 mm']);
  // After a change "it" may be the piece that was changed.
  for (const words of ['rotate it 90 degrees', 'turn it 180', 'spin it']) assert.equal(commandAfter(`make the wall 3 mm and ${words}`), null, words);
  assert.deepEqual(commandAfter('make the wall 3 mm and rotate the view 90 degrees'), ['make the wall 3 mm', 'rotate the view 90 degrees']);
});

test('rejecting the last change undoes it, only as the whole sentence', () => {
  const [state] = STATES;
  const { runs, splits, commandAfter } = appWith(state);
  const asking = commandsWith({ ...state, asks: 'Did you mean the left hole?' });
  const pending = commandsWith({ ...state, asks: 'Did you mean the left hole?', waiting: [{}] });
  for (const words of ["I didn't mean that", "No, that's not what I meant.", 'It was better before', 'That was better before', 'I liked it better before', 'Put it back the way it was', 'Put it back how it was']) {
    assert.equal(runs(words), 'undo', words);
    assert.equal(pending(words), 'undo', words);
    assert.equal(asking(words), / mean/.test(words) ? false : 'undo', `${words}, while Claude asks`);
    assert.equal(splits(`${words.replace('.', '')}, make the other hole wider`), null, words);
    assert.equal(commandAfter(`make the wall 3 mm, ${words}`), null, words);
    assert.deepEqual(splits(`Undo that, ${words}`), ['undo that', null], `${words}, as the reason`);
  }
  assert.equal(splits("I didn't mean that, I meant the other hole"), null);
  assert.equal(commandsWith({ ...state, out: ['lid'] })('put it back the way it was'), 'putPiecesBack');
});

test('"flip it over" turns the view over, but not what the camera shows or what Claude asked about', () => {
  const [state] = STATES;
  const { runs, splits, commandAfter } = appWith(state);
  for (const words of ['turn it over', 'Flip it over.', 'turn it upside down', 'Okay, flip it upside down please']) {
    assert.equal(runs(words), 'turn over', words);
    assert.equal(commandsWith({ ...state, live: true })(words), false, `${words}, in front of the camera`);
    assert.equal(commandsWith({ ...state, asks: 'Which side is up?' })(words), false, `${words}, as an answer`);
    assert.equal(commandAfter(`make the wall 3 mm and ${words}`), null, 'after a change it may be the piece that was changed');
  }
  assert.deepEqual(splits('flip it over and make the wall 3 mm'), ['flip it over', 'make the wall 3 mm']);
  assert.equal(commandsWith({ ...state, live: true })('flip the model over'), 'turn over');
});

test('"zoom in on the slot" and its like go closer to a step or piece on show, and to nothing else', () => {
  const slot = { ...body, id: 'slot', op: 'cut', group: 'top_lid' };
  const state = { part: partWith([body, { ...lid, group: 'top_lid' }, slot, { ...body, id: 'knob', group: 'knob', off: true }], [{ ...joint, group: 'top_lid', type: 'hinge' }]), pieces: 2 };
  const { runs, splits, commandIn } = appWith(state);
  const live = commandsWith({ ...state, mode: 'live', live: true });
  for (const start of ['zoom in on', 'Where is', "where's", 'show me', 'Let me see', 'okay, look at']) {
    for (const name of ['slot', 'lid', 'slot and the body']) {
      const words = `${start} the ${name}`;
      assert.equal(runs(words), 'lookCloser', words);
      assert.ok(commandIn(words).viewOnly && commandIn(words).movesView, words);
      assert.equal(live(words), /zoom|where/i.test(start) && 'lookCloser', `${words}, in front of the camera`);
    }
    for (const name of ['handle', 'slot and the handle', 'knob']) assert.equal(runs(`${start} the ${name}`), false, `${start} the ${name}`);
  }
  for (const words of ['zoom in on the top', 'look at the top', 'where is the top']) assert.equal(runs(words), false, `${words} is not the top_lid`);
  assert.equal(runs('show me the top'), 'turn top');
  assert.equal(runs('show me the back'), 'turn back');
  assert.equal(runs('show the knob'), 'hideSteps');
  assert.equal(runs('show me the pieces'), 'showApart');
  assert.equal(commandsWith({ ...state, part: { ...state.part, features: [body, lid] } })('show me just the lid'), 'showAlone');
  assert.deepEqual(splits('Zoom in on the slot and make the wall 3 mm'), ['zoom in on the slot', 'make the wall 3 mm']);
  assert.deepEqual(splits('Look at the slot and zoom in'), ['look at the slot', 'zoom in']);
  for (const words of ['look at the slot and make it wider', 'show me the slot and handle']) assert.equal(splits(words), null, `${words}: Claude gets it whole`);
});

test('one sentence moves several joints at once, each by its own angle or distance', () => {
  const hinge = (group, more) => ({ ...joint, id: `${group}_joint`, group, type: 'hinge', min: -90, ...more });
  const slide = (group) => ({ ...joint, id: `${group}_slide`, group, type: 'slide', max: 60 });
  const joints = [hinge('shoulder'), hinge('elbow', { now: 10 }), hinge('wrist'), slide('gripper'), slide('tray'), hinge('left_finger'), hinge('right_finger')];
  const state = { part: { ...partWith([body, ...joints.map(({ group }) => ({ ...lid, id: `${group}_body`, group }))], joints), name: 'Robot' }, pieces: 8 };
  const { runs, splits } = appWith(state);
  const { part } = state;
  const read = (words) => model.openedPartly(words, part) ?? model.slidTo(words, part) ?? model.turnedTo(words, part) ?? model.turnedUpOrDown(words, part, () => [[10, 0, 5], [30, 20, 15]]);
  const placed = (words) => model.movesTogether(words, read)?.moves.map((move) => [read(move).joints[0].group, read(move).places[0]].join(' '));
  for (const [words, ...places] of [
    ['Bend the elbow 30 degrees and the wrist 20 degrees.', 'elbow 40', 'wrist 20'],
    ['Yeah, bend the elbow 30° and then wrist 20deg', 'elbow 40', 'wrist 20'],
    ['Move the shoulder to 30 degrees and the elbow to 45 degrees', 'shoulder 30', 'elbow 45'],
    ['move the shoulder to 30 degrees and the elbow 45 degrees', 'shoulder 30', 'elbow 45'],
    ['move the shoulder to 30 degrees and the elbow back 5 degrees', 'shoulder 30', 'elbow 5'],
    ['move the shoulder to 30 and the elbow to 45', 'shoulder 30', 'elbow 45'],
    ['put the shoulder at 30 degrees and the elbow at 45 degrees', 'shoulder 30', 'elbow 45'],
    ['bend the wrist 30 degrees and the elbow to -20 degrees', 'wrist 30', 'elbow -20'],
    ['turn the shoulder back 20 degrees and the wrist 10 degrees', 'shoulder -20', 'wrist -10'],
    ['bend the shoulder 30 degrees, the elbow 45 degrees and the wrist 20 degrees', 'shoulder 30', 'elbow 55', 'wrist 20'],
    ['slide the tray out 20 mm and the gripper 1 cm', 'tray 20', 'gripper 10'],
    ['pull out the tray 20 mm, the gripper 10 mm', 'tray 20', 'gripper 10'],
    ['open the shoulder to 45 degrees and the tray to 20 mm', 'shoulder 45', 'tray 20'],
    ['Bend the elbow 30 degrees and the gripper 20 mm', 'elbow 40', 'gripper 20'],
    ['slide the tray out 20 mm and the elbow 30 degrees', 'tray 20', 'elbow 40'],
  ]) {
    assert.deepEqual(placed(words), places, words);
    assert.equal(splits(words)?.[1], null, words);
    assert.equal(runs(words), false, `${words}: no command of the tables`);
  }
  const up = placed('raise the elbow 20 degrees and the wrist 10 degrees');
  const apart = ['raise the elbow 20 degrees', 'raise the wrist 10 degrees'].map((words) => `${read(words).joints[0].group} ${read(words).places[0]}`);
  assert.deepEqual(up, apart);

  assert.deepEqual(splits('Bend the elbow 30 degrees and the wrist 20 degrees and make the wall 3 mm'), ['bend the elbow 30 degrees and bend the wrist 20 degrees', 'make the wall 3 mm']);
  assert.deepEqual(splits('Bend the elbow 30 degrees, the wrist 20 degrees, then show me the back'), ['bend the elbow 30 degrees and bend the wrist 20 degrees', 'show me the back']);
  for (const rest of ['the handle 20 degrees', 'the finger 20 degrees', 'the elbow 20 degrees', 'the wrist 20 mm', 'the wall 3 mm', 'the wrist 20 degrees and the handle 10 degrees', 'rotate the wrist 20 degrees']) {
    assert.deepEqual(splits(`Bend the elbow 30 degrees and ${rest}`), ['bend the elbow 30 degrees', rest], rest);
  }
  for (const words of ['make the tray 30 mm and the gripper 20 mm', 'Make the shoulder 30 mm and the elbow 20 mm']) assert.equal(splits(words), null, `${words}: a change of size`);
});

test('a question about what is wrong is answered on the page once there is a model, unless Claude has just asked something', () => {
  const asks = {
    overlap: ['Does anything collide?', 'do any pieces collide', 'does anything run into each other', 'Do any of the parts overlap?', 'are there any collisions', 'is anything colliding'],
    loose: ['Is anything loose?', 'are any pieces loose', 'are there any loose parts'],
    floating: ['is anything floating', 'does anything float in the air'],
    any: ['Are there any problems?', 'are there any problems with the model', 'is there a problem'],
  };
  for (const [kind, all] of Object.entries(asks)) {
    for (const words of all) {
      assert.equal(model.faultsAsked(model.plainWords(words)), kind, words);
      for (const state of [STATES[0], STATES[2], { ...STATES[2], example: true }]) assert.equal(commandsWith(state)(words), 'sayFaults', words);
      for (const state of [STATES[5], { ...STATES[2], asks: 'Should the lid sit loose?' }]) assert.equal(commandsWith(state)(words), false, words);
    }
  }
  for (const words of ['does the lid collide with the box', 'is the lid loose', 'does anything collide and make it wider', 'are there any problems with the lid', 'is anything missing', 'make the lid loose']) assert.equal(commandsWith(STATES[2])(words), false, words);
  assert.ok(appWith(STATES[2]).listed.some(({ examples }) => examples.includes('does anything collide')));
  assert.ok(!appWith(STATES[0]).listed.some(({ examples }) => examples.includes('does anything collide')), 'one piece');
});

test('the answer about what is wrong names three at most, and claims no more than what was looked for', () => {
  const found = ['A.', 'B.', 'C.', 'D.', 'E.'];
  assert.equal(model.faultsSaid('any', found, { fixable: true, hidden: true }), 'A. B. C. And 2 more. Say "fix it" and Claude mends it.');
  assert.equal(model.faultsSaid('any', found.slice(0, 3)), 'A. B. C.');
  assert.equal(model.faultsSaid('overlap', []), 'No, no pieces run into each other as far as I checked.');
  assert.equal(model.faultsSaid('floating', [], { hidden: true }), 'No, no pieces float in the air as far as I checked. What is hidden was not checked.');
  for (const kind of ['overlap', 'loose', 'floating', 'any']) assert.match(model.faultsSaid(kind, []), /as far as I checked/i);
});
