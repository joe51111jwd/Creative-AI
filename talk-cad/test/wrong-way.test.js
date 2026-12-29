// "The lid opens the wrong way" turns the way of that piece round at once.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyLine, emptyPart } from '../src/model.js';
import { bench, gate, idle, openPage, speak, test, until, wait } from './page.js';

openPage();
const engine = () => JSON.parse(readFileSync('test/linkages/engine.json', 'utf8'));
const open = (part) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
const joint = (id) => bench.page.locator(`#joint-${id}`);
// Says it, and lets Claude answer with these lines.
async function answer(words, ...lines) {
  bench.answers.push(lines);
  const before = bench.asked.length;
  await speak(words);
  for (let i = 0; i < 200 && bench.asked.length === before; i++) await wait(50);
  assert.ok(bench.asked.length > before, `"${words}" goes to Claude`);
}

const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const partOf = (lines) => lines.reduce((part, line) => (applyLine(part, line), part), emptyPart());
const lidHinge = { id: 'lid_hinge', group: 'lid', axis: '-Y', at: [-20, 0, 5], min: 0, max: 90, now: 45 };
const lidAndDrawer = () => partOf([
  block('base', 40, 20, 5), block('cover', 30, 10, 4, { group: 'lid', at: [-5, 0, 5] }), block('tray', 10, 10, 2, { group: 'drawer', at: [15, 0, 5] }),
  { joint: lidHinge }, { joint: { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '+X', min: 0, max: 30, now: 10 } },
]);
const gears = () => {
  const part = JSON.parse(readFileSync('test/linkages/gears.json', 'utf8'));
  Object.assign(part.joints[0], { now: 90 });
  Object.assign(part.joints[1], { now: -45 });
  return part;
};
const saved = () => bench.page.evaluate(() => {
  const { joints = [], ties = [] } = JSON.parse(localStorage.getItem('talk-cad')).part;
  return { joints, ties };
});
async function savedAs(want) {
  for (let i = 0; i < 100 && JSON.stringify(await saved()) !== JSON.stringify(want); i++) await wait(50);
  assert.deepEqual(await saved(), want);
}
const changedIn = ({ joints, ties = [] }, id, more) => ({ joints: joints.map((j) => (j.id === id ? { ...j, ...more } : j)), ties });

test('"the lid opens the wrong way" turns its way round at once, and one undo brings it back', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  const box = lidAndDrawer();
  await open(box);
  await joint('lid_hinge').waitFor();
  await savedAs({ joints: box.joints, ties: [] });
  const asked = bench.asked.length;
  for (const [words, said, id, axis] of [
    ['The lid opens the wrong way.', 'The lid now goes the other way.', 'lid_hinge', '+Y'],
    ['The drawer slides out the wrong way.', 'The drawer now goes the other way.', 'drawer_slide', '-X'],
  ]) {
    await speak(words);
    await until((t) => document.querySelector('#said').textContent === t, said);
    await savedAs(changedIn(box, id, { axis }));
    await bench.page.click('#undo');
    await savedAs({ joints: box.joints, ties: [] });
  }

  const pair = gears();
  await open(pair);
  await joint('big_turn').waitFor();
  await speak('The big hub turns the wrong way.');
  await savedAs({ ...changedIn(pair, 'big_turn', { now: 45 }), ties: [{ ...pair.ties[0], ratio: 0.5 }] });
  await bench.page.click('#undo');
  await savedAs({ joints: pair.joints, ties: pair.ties });
  assert.equal(bench.asked.length, asked, 'nothing went to Claude');
});

test('a crank that is pinned to a rod still goes to Claude', async () => {
  await open(engine());
  await joint('crank_turn').waitFor();
  await answer('The wheel turns the wrong way.', { say: 'I see.' });
  await until(() => document.querySelector('#said').textContent === 'I see.');
  await idle();
  assert.deepEqual((await saved()).joints.map((j) => j.axis), engine().joints.map((j) => j.axis));
});

test('an answer on its way does not turn the way back, and the next request tells Claude', async () => {
  const box = lidAndDrawer();
  await open(box);
  await joint('lid_hinge').waitFor();
  let gated = gate();
  await answer('The lid stops a bit earlier than that.', { say: 'One moment.' }, { wait: gated.opened }, { joint: { ...lidHinge, max: 80 } }, { say: 'Lid done.' });
  await until(() => document.querySelector('#said').textContent === 'One moment.');
  await speak('The lid opens the wrong way.');
  await savedAs(changedIn(box, 'lid_hinge', { axis: '+Y' }));
  gated.open();
  await until(() => document.querySelector('#said').textContent === 'Lid done.');
  await idle();
  await savedAs(changedIn(box, 'lid_hinge', { axis: '+Y', max: 80 }));

  const pair = gears();
  await open(pair);
  await joint('big_turn').waitFor();
  gated = gate();
  await answer('The gears are in mesh with each other.', { say: 'Looking.' }, { wait: gated.opened }, { joint: pair.joints[1] }, { tie: pair.ties[0] }, { say: 'Gears done.' });
  await until(() => document.querySelector('#said').textContent === 'Looking.');
  await speak('The big hub turns the wrong way.');
  gated.open();
  await until(() => document.querySelector('#said').textContent === 'Gears done.');
  await idle();
  await savedAs({ ...changedIn(pair, 'big_turn', { now: 45 }), ties: [{ ...pair.ties[0], ratio: 0.5 }] });

  await answer('It is all made of brass.', { say: 'Brass.' });
  assert.match(bench.asked.at(-1).prompt, /I turned round the way the joint "big_turn" moves by hand: the ratio of the tie "gear_mesh" is now 0\.5/);
  await idle();
  assert.deepEqual(bench.errors, []);
});
