// How far a piece can go is changed and told by a sentence, without waiting for Claude.
import assert from 'node:assert/strict';
import { howFarAsked, howFarSaid, plainWords, sizeAsked } from '../src/model.js';
import { bench, gate, idle, openPage, test, text, until } from './page.js';

openPage();

const block = (id, more) => ({ id, type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
const lid = { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 100 };
const drawer = { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 100, now: 30 };
const part = {
  name: 'Case', params: {}, notes: [], joints: [lid, drawer],
  features: [block('box'), block('cover', { group: 'lid', at: [0, 0, 20] }), block('tray', { group: 'drawer', at: [0, 0, -20] })],
};
const tell = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
// The largest value and the present one of both sliders.
const sliders = () => bench.page.locator('#joints [type=range]').evaluateAll((all) => all.map((i) => [Number(i.max), Number(i.value)]));
const slidersAre = (...want) => until((w) => JSON.stringify([...document.querySelectorAll('#joints [type=range]')].map((i) => [Number(i.max), Number(i.value)])) === w, JSON.stringify(want))
  .catch(async () => assert.deepEqual(await sliders(), want));
const START = [[110, 100], [100, 30]];

test('each sentence sets the end at once, brings the piece back inside, and is one undo step', async () => {
  await until(() => !document.querySelector('#engine').textContent);
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await slidersAre(...START);
  const asked = bench.asked.length;
  for (const [words, want, said] of [
    ['the lid only opens 90 degrees', [[90, 90], [100, 30]], /^The lid now stops at 90/],
    ['the lid opens to 120 degrees at most', [[120, 100], [100, 30]], /^The lid now stops at 120/],
    ['the lid should open up to 120 degrees', [[120, 100], [100, 30]], /^The lid now stops at 120/],
    ['limit the lid to 90 degrees', [[90, 90], [100, 30]], /^The lid now stops at 90/],
    ['the drawer slides out 60 mm at most', [[110, 100], [60, 30]], /^The drawer now stops at 60 mm/],
    ['make the lid open to 180 degrees', [[180, 100], [100, 30]], /^The lid now stops at 180/],
    ['the lid should open all the way to 180 degrees', [[180, 100], [100, 30]], /^The lid now stops at 180/],
    ['let the drawer slide out 120 mm', [[110, 100], [120, 30]], /^The drawer now stops at 120 mm/],
    ['let the lid open 20 degrees further', [[130, 100], [100, 30]], /^The lid now stops at 130/],
    ['the lid should open 20 degrees less far', [[90, 90], [100, 30]], /^The lid now stops at 90/],
    ['let the drawer slide out 20 mm more', [[110, 100], [120, 30]], /^The drawer now stops at 120 mm/],
  ]) {
    await tell(words);
    await slidersAre(...want);
    assert.match(await text('#said'), said, words);
    await bench.page.click('#undo');
    await slidersAre(...START);
  }
  await tell('the lid only opens 110 degrees');
  assert.match(await text('#said'), /^The lid already stops at 110/);
  await tell('open the lid to 45 degrees');
  await slidersAre([110, 45], [100, 30]);
  await bench.page.click('#undo');
  await slidersAre(...START);
  assert.equal(bench.asked.length, asked);
});

test('a piece that stops at its end before the place asked for says so, and the sentence it offers lets it go there', async () => {
  for (const [words, stands, answer, raised] of [
    ['open the lid 200 degrees', [[110, 110], [100, 30]], 'The lid is at 110°. That is as far as it goes. Say "the lid should be able to open to 200 degrees" to let it go further.', [[200, 110], [100, 30]]],
    ['slide the drawer out 200 mm', [[110, 100], [100, 100]], 'The drawer is at 100 mm. That is as far as it goes. Say "let the drawer slide out 200 mm" to let it go further.', [[110, 100], [200, 100]]],
  ]) {
    await tell(words);
    await slidersAre(...stands);
    assert.equal(await text('#said'), answer);
    await tell(words);
    assert.equal(await text('#said'), answer.replace(' is at', ' is already at'));
    await tell(/"(.+)"/.exec(answer)[1]);
    await slidersAre(...raised);
    await bench.page.click('#undo');
    await bench.page.click('#undo');
    await slidersAre(...START);
  }
  await tell('open the lid to 200 degrees and the drawer to 50 mm');
  await slidersAre([110, 110], [100, 50]);
  assert.equal(await text('#said'), 'The lid is at 110° and the drawer is at 50 mm. That is as far as the lid goes. Say "the lid should be able to open to 200 degrees" to let it go further.');
  await bench.page.click('#undo');
  await tell('open the lid to 45 degrees');
  assert.equal(await text('#said'), 'The lid is at 45°.');
  await bench.page.click('#undo');
  await tell('open the lid all the way');
  assert.equal(await text('#said'), 'The lid is open.');
  await bench.page.click('#undo');
  await slidersAre(...START);
});

test('a piece that goes both ways gets both ends, in one undo step', async () => {
  const elbow = { id: 'elbow_hinge', group: 'elbow', axis: '+Z', at: [0, 0, 0], min: -60, max: 60, now: -50 };
  const arm = { name: 'Arm', params: {}, notes: [], joints: [elbow], features: [block('base'), block('forearm', { group: 'elbow', at: [0, 0, 20] })] };
  await bench.page.setInputFiles('#open', { name: 'arm.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: arm })) });
  const slider = (want) => until((w) => [...document.querySelectorAll('#joints [type=range]')].map((i) => [i.min, i.max, i.value].join()).join(' ') === w, want);
  await slider('-60,60,-50');
  const asked = bench.asked.length;
  await tell('the elbow only bends 45 degrees');
  await slider('-45,45,-45');
  assert.match(await text('#said'), /^The elbow now goes from -45° to 45°/);
  await tell('limit the elbow to 50 degrees');
  assert.match(await text('#said'), /^The elbow already goes from -45° to 45°/);
  await bench.page.click('#undo');
  await slider('-60,60,-50');
  assert.equal(bench.asked.length, asked);
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await slidersAre(...START);
});

test('an answer that was under way does not overwrite the new end', async () => {
  const held = gate();
  bench.answers.push([{ say: 'The lid gets a new pivot.' }, { wait: held.opened }, { joint: { ...lid, at: [0, 20, 19] } }, { note: 'The pivot sits lower.' }]);
  await tell('the pivot of the lid sits a little lower');
  await until(() => document.querySelector('#said').textContent === 'The lid gets a new pivot.');
  await tell('the lid only opens 90 degrees');
  await slidersAre([90, 90], [100, 30]);
  held.open();
  await until(() => /sits lower/.test(document.querySelector('#notes').textContent));
  await idle();
  assert.deepEqual(await sliders(), [[90, 90], [100, 30]]);
  assert.deepEqual(bench.errors, []);
});

test('a sentence that names both ends sets them at once, brings the piece back inside, and is one undo step', async () => {
  const base = { id: 'base_turn', group: 'turret', axis: '+Z', at: [0, 0, 0], min: -45, max: 45, now: 40 };
  const shoulder = { id: 'shoulder_joint', group: 'shoulder', on: 'turret', axis: '+X', at: [0, 0, 30], min: -30, max: 60, now: -20 };
  const carriage = { id: 'carriage_slide', type: 'slide', group: 'carriage', axis: '+X', min: -50, max: 50, now: 30 };
  const arm = {
    name: 'Robot', params: {}, notes: [], joints: [base, shoulder, carriage],
    features: [block('base'), block('column', { group: 'turret', at: [0, 0, 15] }), block('upper_arm', { group: 'shoulder', at: [0, 0, 30] }), block('sled', { group: 'carriage', at: [0, 0, -40] })],
  };
  const reach = () => [...document.querySelectorAll('#joints [type=range]')].map((i) => [i.min, i.max, i.value].map(Number));
  const reachIs = (...want) => until((w) => JSON.stringify([...document.querySelectorAll('#joints [type=range]')].map((i) => [i.min, i.max, i.value].map(Number))) === w, JSON.stringify(want))
    .catch(async () => assert.deepEqual(await bench.page.evaluate(reach), want));
  const start = [[-45, 45, 40], [-30, 60, -20], [-50, 50, 30]];
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: arm })) });
  await reachIs(...start);
  const asked = bench.asked.length;
  for (const [words, at, want, said] of [
    ['let the base turn 180 degrees each way', 0, [-180, 180, 40], 'The base now goes from -180° to 180°.'],
    ['the base can turn 30 degrees in both directions', 0, [-30, 30, 30], 'The base now goes from -30° to 30°.'],
    ['the shoulder should go from -90 to 90 degrees', 1, [-90, 90, -20], 'The shoulder now goes from -90° to 90°.'],
    ['the shoulder should bend from minus 10 to 90 degrees', 1, [-10, 90, -10], 'The shoulder now goes from -10° to 90°.'],
    ['the shoulder should go from 70 to 90 degrees', 1, [70, 90, 70], 'The shoulder now goes from 70° to 90°.'],
    ['the carriage can go 20 mm to both sides', 2, [-20, 20, 20], 'The carriage now goes from -20 mm to 20 mm.'],
  ]) {
    await tell(words);
    await reachIs(...start.map((now, i) => (i === at ? want : now)));
    assert.equal(await text('#said'), said, words);
    await bench.page.click('#undo');
    await reachIs(...start);
  }
  await tell('the base can turn 45 degrees each way');
  assert.equal(await text('#said'), 'The base already goes from -45° to 45°.');
  await tell('turn the base back 90 degrees');
  await reachIs([-45, 45, -45], ...start.slice(1));
  await tell('turn the base 90 degrees');
  await reachIs([-45, 45, 45], ...start.slice(1));
  assert.equal(bench.asked.length, asked);
  assert.deepEqual(bench.errors, []);
});

const elbow = { id: 'elbow_hinge', group: 'elbow', axis: '+Z', at: [0, 0, 0], min: -60, max: 60, now: -50 };
const withElbow = { ...part, joints: [...part.joints, elbow], features: [...part.features, block('forearm', { group: 'elbow', at: [0, 0, 60] })] };
const lidAngle = { ...withElbow, params: { tilt: { label: 'Lid angle', value: 100, unit: 'deg', source: 'said' } } };
const ANGLE_WORDS = [
  ['what angle is the # at', 'goes'], ['at what angle is the #', 'goes'], ['what is the angle of the #', 'goes'], ["what's the angle of the #", 'goes'],
  ['how many degrees does the # turn', 'turns'], ['how many degrees can the # open', 'opens'],
];
const OTHER_WORDS = [
  ['how much does the # open', 'opens'], ['how far open is the #', 'opens'], ['what is the range of the #', 'goes'], ['what is the range of motion of the #', 'goes'],
];

test('a question about the angle, the degrees or the range finds the joint', () => {
  const told = (words, name) => {
    const asked = howFarAsked(plainWords(`${words.replace('#', name)}?`), withElbow);
    return asked && howFarSaid(asked, withElbow, 'mm');
  };
  for (const [words, goes] of [...ANGLE_WORDS, ...OTHER_WORDS, ['how much does the # bend', 'bends']]) {
    assert.equal(told(words, 'lid'), `The lid ${goes} to 110 degrees. It is at 100 now.`, words);
    assert.equal(told(words, 'elbow'), `The elbow ${goes === 'bends' ? 'bends' : 'goes'} from -60 to 60 degrees. It is at -50 now.`, words);
    for (const name of ['wrist', 'lid and the elbow']) assert.equal(told(words, name), null, `${words}: ${name}`);
  }
  for (const [words] of [...ANGLE_WORDS, ['how much does the # bend']]) assert.equal(told(words, 'drawer'), null, words);
  for (const [words, goes] of OTHER_WORDS) assert.equal(told(words, 'drawer'), `The drawer ${goes} to 100 mm. It is at 30 mm now.`, words);
  for (const words of ['how much can the # lift', 'how much is the #', 'what is the angle of the # and make it 90', 'how many degrees should the # turn']) assert.equal(told(words, 'elbow'), null, words);
  assert.equal(sizeAsked('what is the angle of the lid', lidAngle), 'tilt');
  assert.equal(sizeAsked('what is the angle of the elbow', lidAngle), null);
});

test('the page answers these at once, and a size called "Lid angle" goes first', async () => {
  await bench.page.setInputFiles('#open', { name: 'angle.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: lidAngle })) });
  await slidersAre(...START, [60, -50]);
  const asked = bench.asked.length;
  for (const [words, said] of [
    ['what angle is the elbow at', 'The elbow goes from -60 to 60 degrees. It is at -50 now.'],
    ['how many degrees does the lid open', 'The lid opens to 110 degrees. It is at 100 now.'],
    ['what is the angle of the lid', 'The lid angle is 100°.'],
  ]) {
    await tell(words);
    await until((want) => document.querySelector('#said').textContent === want, said).catch(async () => assert.equal(await text('#said'), said, words));
  }
  assert.equal(bench.asked.length, asked);
  assert.deepEqual(bench.errors, []);
});

test('how far an arm reaches is worked out on the page', async () => {
  const link = (id, group, x) => ({ ...block(id, { group, at: [x, 0, 20] }), shape: { kind: 'rect', w: 100, h: 10 } });
  const turn = (id, group, x, more) => ({ id, group, axis: '+Z', at: [x, 0, 0], min: -150, max: 150, now: 40, ...more });
  const arm = {
    name: 'Arm', params: {}, notes: [], features: [block('foot'), link('upper', 'upper_arm', 50), link('fore', 'forearm', 150)],
    joints: [turn('shoulder', 'upper_arm', 0), turn('elbow', 'forearm', 100, { on: 'upper_arm' })],
  };
  await bench.page.setInputFiles('#open', { name: 'arm.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: arm })) });
  await until(() => document.querySelectorAll('#joints [type=range]').length === 2);
  const asked = bench.asked.length + bench.quick.length;
  await tell('how far can it reach');
  await until(() => document.querySelector('#said').textContent === 'The forearm reaches 200.1 mm from the middle of the base.');
  await tell('What is its reach in inches?');
  await until(() => /^The forearm reaches 7\.8[78]\d in from the middle of the base\.$/.test(document.querySelector('#said').textContent));
  assert.equal(bench.asked.length + bench.quick.length, asked);
});

test('how much an arm can lift is worked out on the page, from what its pieces weigh', async () => {
  const arm = {
    name: 'Arm', params: {}, notes: [],
    features: [
      block('foot', { at: [0, 60, -60] }), { ...block('link', { group: 'gripper', at: [30, 0, -10], depth: 20 }), shape: { kind: 'rect', w: 60, h: 20 } },
      { id: 'motor', type: 'bought', group: 'motor', part: 'servo micro', axis: '-Y', at: [0, 14, 0] },
    ],
    joints: [{ id: 'shoulder', group: 'gripper', axis: '-Y', at: [0, 0, 0], min: -90, max: 90, now: 0 }],
  };
  await bench.page.setInputFiles('#open', { name: 'arm.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: arm })) });
  await until(() => document.querySelectorAll('#joints [type=range]').length === 1);
  const asked = bench.asked.length + bench.quick.length;
  await tell('show it in mm');
  await tell('How much can it lift?');
  await until(() => document.querySelector('#said').textContent === 'About 270 g at the gripper, stretched out. The shoulder servo is the limit.');
  await tell('show it in inches');
  await tell('is the servo strong enough');
  await until(() => document.querySelector('#said').textContent === 'About 9.5 oz at the gripper, stretched out. The shoulder servo is the limit.');
  assert.equal(bench.asked.length + bench.quick.length, asked);
});
