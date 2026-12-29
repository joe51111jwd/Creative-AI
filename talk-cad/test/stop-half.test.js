// An answer that is cut off when the recording ends leaves no half-changed model in the files.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, size, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);
const HOME = process.env.TALK_CAD_RECORDINGS;
const file = (name, as) => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), name), as);
const project = () => JSON.parse(file('project.json', 'utf8'));
const part = () => project().part;
const ids = () => part().features.map((f) => f.id).sort();
const told = () => project().talk.filter((t) => /was not finished/.test(t.text)).length;
const box = (id, w, x = 0, more) => ({ feature: { id, type: 'extrude', depth: 10, at: [x, 0, 0], shape: { kind: 'rect', w, h: 20 }, ...more } });
const peg = (id, x, depth) => box(id, 3, x, { at: [x, 0, 10], depth, shape: { kind: 'rect', w: 3, h: 3 } });
const wide = { param: 'w', label: 'Width', value: 60, source: 'guess' };
const tray = [{ say: 'A block with a knob.' }, wide, box('body', 'w'), peg('knob', 0, 4)];
// Half of another design: the knob is gone, the body is another one, and what goes on top of it is still to come.
const redesign = [{ say: 'Redesigning it.' }, { remove: 'knob' }, { param: 'deep', label: 'Depth', value: 6, source: 'guess' }, box('body', 'w', 0, { depth: 'deep' }), peg('post', 40, 30)];
const never = { wait: gate().opened };
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const shown = (id) => bench.page.locator(`#steps li[data-step="${id}"]`).waitFor({ state: 'attached' });
// The highest point in the STL file.
function top() {
  const stl = file('model.stl');
  let z = -Infinity;
  for (let i = 0; i < stl.readUInt32LE(80); i++) for (const at of [20, 32, 44]) z = Math.max(z, stl.readFloatLE(84 + i * 50 + at));
  return Math.round(z * 100) / 100;
}
async function start() {
  const again = bench.page.getByRole('button', { name: 'All recordings' });
  if (await again.count()) await again.click();
  await bench.page.evaluate(() => (window.side = 0));
  bench.checks = [];
  bench.looks = [];
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
}
async function whole() {
  await start();
  bench.answers = [tray];
  await speak('A small block with a knob.');
  await dimsAre('60 mm', '20 mm', '14 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
}
// Shows another side, for which a look begins by itself.
async function look(answer) {
  await wait(3000); // since the last look
  bench.looks = [answer];
  const from = looks();
  await bench.page.evaluate(() => (window.side = 1));
  for (const end = Date.now() + 9000; looks() === from && Date.now() < end; ) await wait(20);
  assert.ok(looks() > from);
}
async function stopTwice() {
  await bench.page.click('#stop-recording');
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.match(file('model.step', 'utf8'), /ISO-10303/);
}

test('a redesign that began by itself and is cut off is not saved, but the whole model from before it', async () => {
  await whole();
  await look([...redesign, never]);
  await shown('post');
  await stopTwice();
  assert.deepEqual(ids(), ['body', 'knob']);
  assert.equal(part().features.find((f) => f.id === 'body').depth, 10);
  assert.deepEqual(Object.keys(part().params), ['w']);
  assert.equal(top(), 14, 'the files hold the same part');
  assert.equal(told(), 1);
});

test('what words and a hand changed meanwhile is kept', async () => {
  await whole();
  const rest = gate();
  await look([{ wait: rest.opened }, ...redesign, never]);
  bench.answers = [[{ say: 'A pin.' }, peg('pin', 10, 7)]];
  await speak('there is a pin on the right');
  await shown('pin');
  rest.open();
  await shown('post');
  await size('Width').fill('70');
  await size('Width').press('Enter');
  await dimsAre('83.4 mm', '23.3 mm', '46.7 mm'); // the first size they give sets the scale of the guesses
  await stopTwice();
  assert.deepEqual(ids(), ['body', 'knob', 'pin']);
  assert.equal(part().params.w.value, 70);
  assert.equal(top(), 19.83, 'the pin, in that scale');
  assert.equal(told(), 1);
});

test('with only a rough sketch before it, what has arrived is kept', async () => {
  await start();
  bench.answers = [tray];
  bench.looks = [[...redesign, never]];
  await speak('A small block with a knob.');
  await shown('post');
  await stopTwice();
  assert.deepEqual(ids(), ['body', 'post']);
  assert.equal(told(), 0);
});

test('half an answer to words is kept while nothing is wrong with it, and else taken back', async () => {
  await whole();
  bench.answers = [[{ say: 'A pin.' }, peg('pin', 10, 7), never]];
  await speak('there is a pin on the right');
  await shown('pin');
  await stopTwice();
  assert.deepEqual(ids(), ['body', 'knob', 'pin']);
  assert.equal(told(), 0);

  await whole();
  bench.answers = [[...redesign, never]];
  await speak('make it something else');
  await shown('post'); // it hangs in the air beside the body
  await stopTwice();
  assert.deepEqual(ids(), ['body', 'knob']);
  assert.equal(top(), 14);
  assert.equal(told(), 1);
  assert.deepEqual(bench.errors, []);
});
