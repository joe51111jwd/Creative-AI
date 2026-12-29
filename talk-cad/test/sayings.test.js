// Every example in the list of what you can say does something, whenever it is listed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as model from '../src/model.js';
import { SAYINGS, sayingsFor } from '../src/sayings.js';
import * as sides from '../src/sides.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const from = app.indexOf('const hinged =');
const to = app.indexOf('function heard(');
assert.ok(from > 0 && to > from);

// The app's own tables of commands, for a part in this state. What a command calls in the app is only noted down.
function commandsWith({ part, pieces, recording, mode, round = {}, player = null, alone = true, finishing = false }) {
  const called = [];
  const known = {
    ...model, ...sides, part, round, player, why: null, finishing,
    s: { part, ask: { text: '' }, asks: [] },
    stage: { dataset: { mode } },
    viewer: { pieces, out: [], inside: false, turn: () => called.push('turn') },
    rec: { mark: () => called.push('mark') },
    unanswered: () => [],
  };
  const env = new Proxy(known, {
    has: (_, name) => typeof name === 'string' && !(name in globalThis),
    get: (_, name) => (typeof name === 'symbol' ? undefined : name in known ? known[name] : () => called.push(name)),
  });
  const { commandIn, all } = new Function('env', `with (env) { ${app.slice(from, to)}; return { commandIn, all: [...COMMANDS, ...WHOLE_COMMANDS, ...(${recording} ? REC_COMMANDS : [])] }; }`)(env);
  // What the words call, or false.
  return (words, via = 'typed') => {
    called.length = 0;
    const command = commandIn(words, all, alone);
    command?.run(via);
    return called.length > 0 && called.join();
  };
}

const body = { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 20, h: 20 } };
const lid = { ...body, id: 'cover', group: 'lid' };
const joint = { id: 'lid_joint', group: 'lid', at: [0, 0, 0], axis: '+X', min: 0, max: 90, now: 0 };
const partWith = (features, joints = []) => ({ ...model.emptyPart(), params: { wall: { value: 2, unit: 'mm', label: 'Wall', source: 'said' } }, features, joints });
const STATES = [
  { part: partWith([body]), pieces: 1, recording: false, mode: 'idle' },
  { part: partWith([body]), pieces: 1, recording: true, mode: 'live' },
  { part: partWith([body, lid]), pieces: 2, recording: false, mode: 'idle' },
  { part: partWith([body, lid], [{ ...joint, type: 'hinge' }]), pieces: 2, recording: true, mode: 'live' },
  { part: partWith([body, lid], [{ ...joint, type: 'slide' }]), pieces: 2, recording: false, mode: 'idle' },
];
const listed = (state) => sayingsFor({ joints: model.workingJoints(state.part).length > 0, pieces: state.pieces > 1, picture: ['live', 'photo'].includes(state.mode), recording: state.recording });

test('every listed example is a command or a change of size', () => {
  const seen = new Set();
  for (const state of STATES) {
    const runs = commandsWith(state);
    assert.ok(!runs('open sesame'));
    for (const { group, examples } of listed(state)) {
      seen.add(group);
      for (const words of examples) assert.ok(runs(words) || model.quickEdits(words, state.part), `${group}: "${words}"`);
    }
  }
  assert.deepEqual([...seen].sort(), SAYINGS.map(({ group }) => group).sort());
});

test('pieces, joints, a picture and recording are listed only when they are there', () => {
  const groups = (i) => listed(STATES[i]).map(({ group }) => group);
  const always = ['Sizes', 'Undo', 'View', 'Checking', 'Reading aloud'];
  assert.deepEqual(groups(0), always);
  assert.deepEqual(groups(1), ['Sizes', 'Undo', 'View', 'Measuring', 'Checking', 'Reading aloud', 'Recording']);
  assert.deepEqual(groups(2), ['Sizes', 'Undo', 'View', 'Pieces', 'Checking', 'Reading aloud']);
  assert.deepEqual(groups(3), SAYINGS.map(({ group }) => group));
});

const START = ['show me how it works', 'show how it works', 'how does it work', 'play it', 'play the animation', 'animate it', 'make it move', 'let it run'];
const STOP = ['stop', 'stop it', 'stop the animation', 'pause', 'hold it there'];
const PACE = ['slower', 'play it slower', 'slow down', 'faster', 'speed up'];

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
  for (const words of [...STOP, ...PACE]) assert.equal(still(words), false, words);
});

test('what ends the recording and what describes the part is no command for the playing', () => {
  const plays = commandsWith({ ...STATES[3], player: {} });
  for (const words of ['stop and save', 'stop recording']) assert.equal(plays(words), 'stopCamera', words);
  for (const words of ['it plays a sound when you press it', 'the slower gear is bigger', 'make it move up and down', 'stop at the edge']) assert.equal(plays(words), false, words);
  const starts = commandsWith({ ...STATES[3], player: {}, alone: false });
  for (const words of ['stop', 'slower', 'make it move']) assert.equal(starts(words), false, `${words}, at the start of a longer sentence`);
  assert.equal(starts('stop it'), 'stopPlay');
});

test('asking for the list is a command of its own', () => {
  const runs = commandsWith(STATES[0]);
  for (const words of ['What can I say?', 'okay, what can you do', 'show me the commands please']) assert.ok(runs(words), words);
});

const STOPS = ['stop and save', 'Stop the recording and save.', 'stop recording and save it', 'stop and save it', 'okay, save the recording', 'save and stop the recording', 'end this recording'];
const MARKS = ['mark that', 'mark a problem', 'Mark the problem.', 'mark this problem', 'mark that problem', 'mark this as wrong'];

test('a recording is stopped or marked only while it runs, and only by the whole sentence', () => {
  const [idle, live] = STATES.map(commandsWith);
  for (const words of STOPS) assert.equal(live(words, 'voice'), 'stopCamera', words);
  for (const words of MARKS) assert.equal(live(words, 'voice'), 'mark', words);
  for (const words of [...STOPS, ...MARKS]) assert.equal(idle(words), false, words);
  for (const words of ['stop', 'save the recording button on the lid', 'mark the problem on the left side', 'the slide has a stop and save some room']) assert.equal(live(words), false, words);
  for (const words of ['save the project', 'save it']) assert.equal(live(words), 'saveAloud', words);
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
