// An answer that is all in when the recording ends goes into the model, also when another one is still running.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, size, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);
const HOME = process.env.TALK_CAD_RECORDINGS;
const file = (name, as) => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), name), as);
const events = () => file('events.ndjson', 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const part = () => JSON.parse(file('project.json', 'utf8')).part;
const ids = () => part().features.map((f) => f.id).sort();
const box = (id, w, x = 0, more) => ({ feature: { id, type: 'extrude', depth: 10, at: [x, 0, 0], shape: { kind: 'rect', w, h: 20 }, ...more } });
const peg = (id, x, depth = 3) => box(id, 3, x, { at: [x, 0, 10], depth, shape: { kind: 'rect', w: 3, h: 3 } });
const lid = box('cover', 60, 0, { group: 'lid', at: [0, 0, 10], depth: 2 });
const wide = (value) => ({ param: 'w', label: 'Width', value, source: 'guess' });
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt)).length;
const saved = () => until(() => /Watch it back/.test(document.querySelector('#record').textContent));
const press = () => bench.page.click('#stop-recording');
// The highest point in the STL file.
function top() {
  const stl = file('model.stl');
  let z = -Infinity;
  for (let i = 0; i < stl.readUInt32LE(80); i++) for (const at of [20, 32, 44]) z = Math.max(z, stl.readFloatLE(84 + i * 50 + at));
  return Math.round(z * 100) / 100;
}
async function comes(what, ms = 9000) {
  for (const end = Date.now() + ms; !what() && Date.now() < end; ) await wait(20);
  assert.ok(what(), String(what));
}
async function start() {
  const again = bench.page.getByRole('button', { name: 'All recordings' });
  if (await again.count()) await again.click();
  await bench.page.evaluate(() => (window.side = 0));
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
}
// Words that overtake what is running and are never answered. Their quick answer has a joint for the lid, and nothing goes in
// beside words with a joint that only stands in.
async function overtakeIt(answer = []) {
  bench.quicks = [[{ joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 10, 10], max: 70 } }]];
  bench.answers = [[{ wait: gate().opened }, ...answer]];
  const asked = bench.asked.length;
  await speak('there is one more on the left');
  await comes(() => bench.asked.length > asked);
  await until(() => document.querySelectorAll('#joints [type=range]').length === 1);
}
// Lets the answer in which `name` stands end, while the words that overtook it are still being answered.
async function ends(answer, name) {
  answer.open();
  await comes(() => events().some((e) => e.type === 'reply' && e.text.includes(name)));
  await wait(300);
  assert.equal(await bench.page.locator(`#steps li[data-step="${name}"]`).count(), 0, 'it waits for the words');
}
// The press that ends it all, which asks nothing more and waits for no answer.
async function lastPress() {
  const asked = bench.asked.length;
  const began = Date.now();
  await press();
  await saved();
  assert.ok(Date.now() - began < 5000, `${Date.now() - began} ms`);
  assert.equal(bench.asked.length, asked);
}

test('a look that has ended is in the saved model when Stop is pressed twice, and one that has not is not', async () => {
  await start();
  bench.answers = [[{ say: 'A block.' }, wide(60), box('body', 'w'), lid]];
  await speak('A small block.');
  await dimsAre('60 mm', '20 mm', '12 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  await wait(3000); // since the last look
  const look = gate();
  bench.looks = [[{ wait: look.opened }, { say: 'A peg.' }, wide(50), peg('fromlook', 5, 7)]];
  const from = looks();
  await bench.page.evaluate(() => (window.side = 1));
  await comes(() => looks() > from);
  await size('Width').fill('70');
  await size('Width').press('Enter');
  await overtakeIt([peg('never', 9)]);
  await ends(look, 'fromlook');
  await press();
  await lastPress();
  assert.deepEqual(ids(), ['body', 'cover', 'fromlook']);
  assert.equal(part().params.w.value, 70, 'the size they set since is kept');
  assert.equal(top(), 17, 'the peg is in the STL file');
  assert.match(file('model.step', 'utf8'), /ISO-10303/);
});

test('one that fills in a rough sketch leaves what words have changed on it since', async () => {
  await start();
  const fill = gate();
  bench.answers = [
    [{ say: 'Three blocks.' }, box('one', 30), box('two', 30, 30), box('three', 30, 60)],
    [{ say: 'The last one is longer.' }, box('three', 50, 70)],
    [{ say: 'A flap.' }, box('flap', 10, 60, { group: 'flap', at: [60, 0, 10], depth: 2 }), { joint: { id: 'flap_hinge', group: 'flap', axis: '-X', at: [60, 10, 10], max: 70 } }, { wait: gate().opened }],
  ];
  bench.looks = [[{ wait: fill.opened }, { say: 'Filled in.' }, box('one', 32), box('three', 40, 65), peg('fromfill', 0, 6)]];
  const from = looks();
  await speak('It is a row of three blocks');
  await dimsAre('90 mm', '20 mm', '10 mm');
  await comes(() => looks() > from);
  await speak('Out to where my finger is');
  await dimsAre('110 mm', '20 mm', '10 mm');
  await idle();
  await speak('And there is something on the back');
  // They turn a joint of the answer that is still running, so that can't be taken out for the fill to go in beneath it.
  const joint = bench.page.locator('#joints [type=range]');
  await joint.waitFor();
  await joint.fill('5');
  await ends(fill, 'fromfill');
  await press();
  await lastPress();
  assert.deepEqual(ids(), ['flap', 'fromfill', 'one', 'three', 'two']);
  const width = (id) => part().features.find((f) => f.id === id).shape.w;
  assert.deepEqual([width('one'), width('three')], [32, 50]);
  assert.equal(top(), 16);
});

test('so is a comparison that has ended', async () => {
  await start();
  bench.answers = [[{ say: 'A block.' }, box('body', 60), lid]];
  bench.looks = [];
  await speak('A small block.');
  await dimsAre('60 mm', '20 mm', '12 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  const check = gate();
  bench.answers = [[{ wait: check.opened }, { say: 'A peg was missing.' }, peg('fromcheck', 5, 4)]];
  const from = checks();
  for (const side of [1, 2]) { // with three sides it begins by itself, once each has had its look
    const before = await bench.page.locator('#views button').count();
    await bench.page.evaluate((n) => (window.side = n), side);
    await until((n) => document.querySelectorAll('#views button').length > n, before);
  }
  await comes(() => checks() > from, 30000);
  await overtakeIt();
  await ends(check, 'fromcheck');
  await press();
  await lastPress();
  assert.deepEqual(ids(), ['body', 'cover', 'fromcheck']);
  assert.equal(top(), 14);
  assert.deepEqual(bench.errors, []);
});
