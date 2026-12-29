// A sentence on how far a piece goes, or that it is open now, shows by the quick answer.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, test, until, wait } from './page.js';

openPage();

const block = (id, more) => ({ id, type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
const lid = { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 100, now: 10 };
const drawer = { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 100, now: 30 };
const part = {
  name: 'Case', params: {}, notes: [], joints: [lid, drawer],
  features: [block('box'), block('cover', { group: 'lid', at: [0, 0, 20] }), block('tray', { group: 'drawer', at: [0, 0, -20] })],
};
const START = [[100, 10], [100, 30]];
const tied = { joints: [lid, { ...drawer, now: 4 }], ties: [{ id: 'together', joints: ['lid_hinge', 'drawer_slide'], ratio: 0.4 }] };
const TIED = [[100, 10], [100, 4]];
const open = async (more = {}, start = START) => {
  await idle();
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: { ...part, ...more } })) });
  await slidersAre(...start);
};
const tell = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
// The largest value and the present one of both sliders.
const sliders = () => bench.page.locator('#joints [type=range]').evaluateAll((all) => all.map((i) => [Number(i.max), Number(i.value)]));
const slidersAre = (...want) => until((w) => JSON.stringify([...document.querySelectorAll('#joints [type=range]')].map((i) => [Number(i.max), Number(i.value)])) === w, JSON.stringify(want))
  .catch(async () => assert.deepEqual(await sliders(), want));
const joints = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints);
const undo = () => bench.page.click('#undo');
const quickAsked = async (n) => {
  for (const end = Date.now() + 9000; bench.quick.length < n && Date.now() < end; ) await wait(20);
  assert.equal(bench.quick.length, n);
};

test('a new end and place show at once, nothing else of a joint changes, and one undo takes them back', async () => {
  await until(() => !document.querySelector('#engine').textContent);
  await open();
  const full = gate();
  bench.quicks = [[
    { joint: { id: 'other_hinge', group: 'box', axis: '+Z', at: [0, 0, 0], max: 45, now: 45 } },
    { joint: { id: 'lid_hinge', type: 'slide', group: 'box', axis: '+Z', at: [0, 0, 0], max: 130, now: 65 } },
  ]];
  bench.answers = [[{ wait: full.opened }, { say: 'The lid opens further.' }]];
  await tell('the lid swings up about that far');
  await slidersAre([130, 65], [100, 30]); // the full answer is still held
  full.open();
  await until(() => document.querySelector('#said').textContent === 'The lid opens further.');
  await idle();
  assert.deepEqual(await joints(), [{ ...lid, max: 130, now: 65 }, drawer]);
  await undo();
  await slidersAre(...START);
  assert.deepEqual(await joints(), [lid, drawer]);
});

test('the full answer may still change it, and one undo takes back both', async () => {
  await open();
  bench.quicks = [[{ joint: { id: 'lid_hinge', now: 50 } }]];
  const full = gate(); // a slow computer may show the quick answer late
  bench.answers = [[{ wait: full.opened }, { joint: { ...lid, max: 120, now: 80 } }]];
  await tell('so it is lifted up to this position');
  await slidersAre([100, 50], [100, 30]);
  full.open();
  await slidersAre([120, 80], [100, 30]);
  await idle();
  await undo();
  await slidersAre(...START);
});

test('an end and a place set by hand meanwhile stay', async () => {
  await open();
  const [quick, full] = [gate(), gate()];
  const asked = bench.quick.length;
  bench.quicks = [[{ wait: quick.opened }, { joint: { id: 'lid_hinge', max: 130, now: 65 } }, { joint: { id: 'drawer_slide', max: 80, now: 70 } }]];
  bench.answers = [[{ wait: full.opened }, { say: 'Seen.' }]];
  await tell('the lid and the drawer go about that far');
  await quickAsked(asked + 1);
  await tell('the lid only opens 90 degrees');
  await slidersAre([90, 10], [100, 30]);
  await bench.page.locator('#joints [type=range]').nth(1).fill('20');
  await slidersAre([90, 10], [100, 20]);
  quick.open();
  await slidersAre([90, 65], [80, 20]);
  full.open();
  await idle();
  assert.deepEqual(await sliders(), [[90, 65], [80, 20]]);
});

test('a joint moves what is tied to it along, and undo brings both back', async () => {
  await open(tied, TIED);
  bench.quicks = [[{ joint: { id: 'lid_hinge', now: 20 } }]];
  const full = gate(); // a slow computer may show the quick answer late
  bench.answers = [[{ wait: full.opened }, { say: 'It is up.' }]];
  await tell('so it is lifted up to this position');
  await slidersAre([100, 20], [100, 8]);
  full.open();
  await until(() => document.querySelector('#said').textContent === 'It is up.');
  await idle();
  await undo();
  await slidersAre(...TIED);
});

for (const [more, start, along] of [[{}, START, 30], [tied, TIED, 10]]) {
  test(`words said during an answer that changes the same joint win, and each keeps its own undo${more.ties ? ', also with a tie' : ''}`, async () => {
    await open(more, start);
    const asked = bench.quick.length;
    const [first, second] = [gate(), gate()];
    bench.quicks = [[{ say: 'It comes.' }], [{ joint: { id: 'lid_hinge', max: 130, now: 25 } }]];
    bench.answers = [[{ wait: first.opened }, { joint: { ...lid, at: [0, 20, 19], max: 110 } }], [{ wait: second.opened }, { say: 'Both are in.' }]];
    await tell('the pivot of the lid sits a little lower');
    await quickAsked(asked + 1);
    await tell('and it is lifted up to this position');
    await slidersAre([130, 25], [100, along]);
    first.open();
    await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints[0].at[2] === 19);
    await slidersAre([130, 25], [100, along]);
    second.open();
    await until(() => document.querySelector('#said').textContent === 'Both are in.');
    await idle();
    await undo();
    await slidersAre([110, 10], start[1]);
    assert.deepEqual((await joints())[0].at, [0, 20, 19]);
    await undo();
    await slidersAre(...start);
    assert.deepEqual(bench.errors, []);
  });
}

// The lid is a piece of its own, but nothing says yet how it moves.
const LOOSE = [[100, 30]];
const loose = { joints: [drawer] };
const guess = { joint: { group: 'lid', axis: '-X', at: [0, 20, 20], max: 105, now: 60 } };

test('a piece without a joint gets one at once, the full answer replaces it under another id, and one undo takes back both', async () => {
  await open(loose, LOOSE);
  const full = gate();
  bench.quicks = [[{ joint: { ...guess.joint, group: 'box' } }, { joint: { ...guess.joint, group: 'drawer' } }, guess]];
  bench.answers = [[{ wait: full.opened }, { joint: { ...lid, max: 110, now: 0 } }, { say: 'The lid swings.' }]];
  await tell('the lid opens about that far');
  await slidersAre([100, 30], [105, 0]);
  full.open();
  await until(() => document.querySelector('#said').textContent === 'The lid swings.');
  await idle();
  assert.deepEqual(await joints(), [drawer, { ...lid, max: 110, now: 0 }]);
  await undo();
  await slidersAre(...LOOSE);
  assert.deepEqual(await joints(), [drawer]);
});

test('a quick joint goes when the full answer sends none, and stays where they turned it when it does', async () => {
  await open(loose, LOOSE);
  bench.quicks = [[guess]];
  const fixed = gate();
  bench.answers = [[{ wait: fixed.opened }, { say: 'It is fixed.' }]];
  await tell('the lid opens about that far');
  await slidersAre([100, 30], [105, 0]);
  fixed.open();
  await until(() => document.querySelector('#said').textContent === 'It is fixed.');
  await slidersAre(...LOOSE);
  await idle();

  const full = gate();
  bench.quicks = [[guess]];
  bench.answers = [[{ wait: full.opened }, { joint: { ...lid, max: 110, now: 0 } }]];
  await tell('no, the lid does open that far');
  await slidersAre([100, 30], [105, 0]);
  await bench.page.locator('#joints [type=range]').nth(1).fill('40');
  await slidersAre([100, 30], [105, 40]);
  full.open();
  await slidersAre([100, 30], [110, 40]);
  await idle();
  assert.deepEqual(await joints(), [drawer, { ...lid, max: 110, now: 40 }]);
});

test('a joint for words said during another answer goes on top of it, and gives way to that of their own answer', async () => {
  await open(loose, LOOSE);
  const asked = bench.quick.length;
  const [first, second] = [gate(), gate()];
  bench.quicks = [[{ say: 'It comes.' }], [guess]];
  bench.answers = [[{ wait: first.opened }, { feature: block('box', { depth: 12 }) }], [{ wait: second.opened }, { joint: { ...lid, max: 110, now: 0 } }, { say: 'Both are in.' }]];
  await tell('the box is a little higher');
  await quickAsked(asked + 1);
  await tell('and the lid opens about that far');
  await slidersAre([100, 30], [105, 0]);
  first.open();
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features[0].depth === 12);
  await slidersAre([100, 30], [105, 0]);
  second.open();
  await until(() => document.querySelector('#said').textContent === 'Both are in.');
  await idle();
  assert.deepEqual(await joints(), [drawer, { ...lid, max: 110, now: 0 }]);
  await undo();
  await slidersAre(...LOOSE);
  assert.equal(await bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features[0].depth), 12);
  assert.deepEqual(bench.errors, []);
});
