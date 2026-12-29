// Pieces that are tied together move together: by slider and by voice.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, openPage, speak, test, text, until } from './page.js';

openPage();
const engine = () => JSON.parse(readFileSync('test/linkages/engine.json', 'utf8'));
const open = (part) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
const joint = (id) => bench.page.locator(`#joint-${id}`);
const now = async (id) => Number(await joint(id).inputValue());
const near = async (id, want, off = 0.5) => assert.ok(Math.abs((await now(id)) - want) <= off, `${id} stands at ${await now(id)}, not ${want}`);
const slideTo = (id, ...stops) => joint(id).evaluate((input, all) => {
  input.dispatchEvent(new PointerEvent('pointerdown'));
  for (const value of all) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
}, stops);
const stopped = (want) => until((t) => document.querySelector('#stopped').textContent === t, want);

test('turning the crank moves the piston, and one undo brings both back', async () => {
  await open(engine());
  await joint('crank_turn').waitFor();
  await slideTo('crank_turn', 30, 60, 90);
  await near('crank_turn', 90);
  await near('piston_slide', -12.34);
  await near('rod_swing', -76.5, 1);
  assert.equal(await text('#stopped'), '');
  await bench.page.click('#undo');
  for (const id of ['crank_turn', 'piston_slide', 'rod_swing']) await near(id, 0, 0);
});

test('moving the piston turns the crank', async () => {
  await slideTo('piston_slide', -4, -8);
  await near('piston_slide', -8);
  assert.ok(Math.abs(await now('crank_turn')) > 10);
  await bench.page.click('#undo');
  await near('crank_turn', 0, 0);
});

test('a piece at its end stops the others, and a line names it until they move freely', async () => {
  const short = engine();
  short.joints.find((j) => j.id === 'piston_slide').min = -5;
  await open(short);
  await until(() => document.querySelector('#joint-piston_slide')?.min === '-5');
  await bench.page.evaluate(() => {
    window.lines = 0;
    new MutationObserver(() => window.lines++).observe(document.querySelector('#stopped'), { childList: true });
  });
  await slideTo('crank_turn', 90, 100, 110);
  await stopped('The piston is at its end.');
  await near('piston_slide', -5, 0.3);
  assert.ok((await now('crank_turn')) < 90);
  assert.equal(await bench.page.evaluate(() => window.lines), 1, 'it is said once, not on every move');
  await slideTo('crank_turn', 10);
  await stopped('');
});

test('by voice it says where the pieces really stand', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  await speak('Open the wheel 90 degrees.');
  await stopped('The piston is at its end.');
  const stands = /^The wheel is at (.+)°\.$/.exec(await text('#said'));
  assert.ok(stands, await text('#said'));
  await near('crank_turn', Number(stands[1]), 1);
  assert.ok(Number(stands[1]) < 90);
  await bench.page.click('#undo');
  await stopped('');
  await near('crank_turn', 10);
  await speak('Open the wheel 5 degrees.');
  await until(() => document.querySelector('#said').textContent === 'The wheel is at 5°.');
  assert.deepEqual(bench.errors, []);
});
