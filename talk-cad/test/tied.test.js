// Pieces that are tied together move together: by slider, by voice and by Claude.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, gate, idle, openPage, speak, test, text, until, wait } from './page.js';

openPage();
const engine = () => JSON.parse(readFileSync('test/linkages/engine.json', 'utf8'));
const open = (part) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
const joint = (id) => bench.page.locator(`#joint-${id}`);
const now = async (id) => Number(await joint(id).inputValue());
const near = async (id, want, off = 0.5) => assert.ok(Math.abs((await now(id)) - want) <= off, `${id} stands at ${await now(id)}, not ${want}`);
const slideTo = (id, ...stops) => joint(id).evaluate(async (input, all) => {
  input.dispatchEvent(new PointerEvent('pointerdown'));
  for (const value of all) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
  await new Promise(requestAnimationFrame); // where they stand shows once per frame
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

test('a typed size keeps the tied pieces together, and one undo brings size and pose back', async () => {
  const sure = engine();
  for (const size of Object.values(sure.params)) size.source = 'said'; // guesses would be scaled along
  await open(sure);
  await near('crank_turn', 0, 0);
  await slideTo('crank_turn', 45, 90);
  await near('piston_slide', -12.34, 0.21);
  const rod = bench.page.getByLabel('Rod length between pins', { exact: true });
  await rod.fill('80');
  await rod.press('Enter');
  await until(() => Number(document.querySelector('#joint-piston_slide').value) < -12.6);
  await near('piston_slide', 80 - 14 - Math.sqrt(80 ** 2 - 14 ** 2), 0.21);
  await near('crank_turn', 90, 0);
  await bench.page.click('#undo');
  await near('piston_slide', -12.34, 0.21);
  await near('crank_turn', 90, 0);
});

test('a rod shorter than the crank leaves the pose, and the panel names the pin and its sizes', async () => {
  const rod = bench.page.getByLabel('Rod length between pins', { exact: true });
  await rod.fill('10');
  await rod.press('Enter');
  await until(() => /"wrist_pin".*rod_len = 10 mm, throw = 14 mm/.test(document.querySelector('#joints').textContent));
  await near('piston_slide', -12.34, 0.21);
  await near('crank_turn', 90, 0);
  await bench.page.click('#undo');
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

// Says it, and lets Claude answer with these lines.
const turned = (id, now) => ({ joint: { ...engine().joints.find((j) => j.id === id), now } });
async function answer(words, ...lines) {
  bench.answers.push(lines);
  const before = bench.asked.length;
  await speak(words);
  while (bench.asked.length === before) await new Promise((ok) => setTimeout(ok, 50));
}

test('the piston follows the crank that Claude turned, and one undo brings both back', async () => {
  await open(engine());
  await until(() => document.querySelector('#joint-piston_slide')?.min === '-20');
  await answer('I am holding it like this at the moment.', turned('crank_turn', 90), turned('piston_slide', 9), { say: 'Like that.' });
  await until(() => Number(document.querySelector('#joint-crank_turn').value) === 90);
  await idle();
  await near('piston_slide', -12.34);
  await near('rod_swing', -76.5, 1);
  await bench.page.click('#undo');
  for (const id of ['crank_turn', 'piston_slide', 'rod_swing']) await near(id, 0, 0);
});

test('a joint moved by hand while Claude answers stays, and so does what is tied to it', async () => {
  const { opened, open: go } = gate();
  await answer('And now I am holding it like this instead.', turned('crank_turn', 90), { say: 'One moment.' }, { wait: opened }, turned('piston_slide', 9), { say: 'There it is.' });
  await until(() => document.querySelector('#said').textContent === 'One moment.');
  await slideTo('crank_turn', 30);
  const piston = await now('piston_slide');
  go();
  await until(() => document.querySelector('#said').textContent === 'There it is.');
  await idle();
  await near('crank_turn', 30, 0);
  await near('piston_slide', piston, 0);
  assert.deepEqual(bench.errors, []);
});

test('a ball mount has a slider for each way it goes, and each one turns the piece', async () => {
  const turn = (id, group, axis, on) => ({ id, group, axis, ...(on && { on }), at: [0, 0, 20], min: -28, max: 28, now: 0 });
  await open({
    name: 'Phone mount',
    params: {},
    notes: [],
    features: [
      { id: 'foot', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 40, h: 40 } },
      { id: 'plate', type: 'extrude', group: 'phone', at: [0, 0, 25], depth: 4, shape: { kind: 'rect', w: 70, h: 40 } },
    ],
    joints: [turn('phone_turn', 'turner', '+Z'), turn('phone_tilt', 'tilter', '+X', 'turner'), turn('phone_roll', 'phone', '+Y', 'tilter')],
  });
  await joint('phone_turn').waitFor();
  await idle();
  assert.deepEqual(await bench.page.locator('#joints label').allTextContents(), ['phone turn', 'phone tilt', 'phone roll']);
  assert.deepEqual(await bench.page.locator('#joints .swatch').allTextContents(), ['phone', 'phone', 'phone']);
  await until(() => !document.querySelector('#engine').textContent);
  await wait(500); // the view has come to rest
  // Moves a slider and gives the picture of each place, taken in the frame that draws it, as the view keeps none for later.
  const pictures = (id) => joint(id).evaluate(async (input) => {
    const small = Object.assign(document.createElement('canvas'), { width: 340, height: 210 });
    const g = small.getContext('2d');
    const seen = [];
    input.dispatchEvent(new PointerEvent('pointerdown'));
    await new Promise(requestAnimationFrame);
    for (const value of [5, 10, 15, 20]) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await new Promise(requestAnimationFrame);
      g.clearRect(0, 0, 340, 210);
      g.drawImage(document.querySelector('#view'), 0, 0, 340, 210);
      seen.push(small.toDataURL());
    }
    return seen;
  });
  for (const id of ['phone_turn', 'phone_tilt', 'phone_roll']) {
    assert.equal(new Set(await pictures(id)).size, 4, `${id} turns the piece`);
    await near(id, 20, 0);
    assert.equal(await joint(id).locator('xpath=../input[@type="text"]').inputValue(), '20°');
  }
  await bench.page.click('#undo');
  await near('phone_roll', 0, 0);
  await near('phone_tilt', 20, 0);
  assert.deepEqual(bench.errors, []);
});
