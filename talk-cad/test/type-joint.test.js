// The number beside a joint's slider can be typed over.
import assert from 'node:assert/strict';
import { bench, openPage, test, until, wait } from './page.js';

openPage();

const block = (id, w, h, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more });
const box = (name) => bench.page.getByLabel(name, { exact: true });
const lid = () => box('Angle of the lid');
const drawer = () => box('Distance of the drawer');
const type = async (into, text, key = 'Enter') => {
  await into.fill(text);
  await into.press(key);
};
const undo = () => bench.page.click('#undo');
const kept = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints.map((j) => j.now));
// What the boxes read, and where the joints stand.
const stands = async (texts, ...now) => {
  const reads = () => bench.page.locator('#joints [type=text]').evaluateAll((all) => all.map((i) => i.value));
  await until((w) => [...document.querySelectorAll('#joints [type=text]')].map((i) => i.value).join() === w, texts.join()).catch(async () => assert.deepEqual(await reads(), texts));
  await until((w) => JSON.parse(localStorage.getItem('talk-cad')).part.joints.map((j) => j.now).join() === w, now.join()).catch(async () => assert.deepEqual(await kept(), now));
};

test('an angle typed beside a slider turns the joint there, as one undo step', async () => {
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: {
    name: 'Box', params: {}, notes: [],
    features: [block('body', 60, 40, 20), block('top', 60, 40, 4, { group: 'lid', at: [0, 0, 20] }), block('tray', 40, 30, 5, { group: 'drawer', at: [0, -60, 0] })],
    joints: [
      { id: 'lid', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 0 },
      { id: 'drawer', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 60, now: 0 },
    ],
  } })) });
  await lid().waitFor();
  await type(lid(), '37');
  await stands(['37°', '0 mm'], 37, 0);
  const slider = bench.page.getByLabel('lid', { exact: true });
  assert.equal(await slider.inputValue(), '37');
  assert.equal(await slider.getAttribute('aria-valuetext'), '37 degrees');
  await undo();
  await stands(['0°', '0 mm'], 0, 0);
  await type(lid(), '37.5', 'Tab');
  await stands(['37.5°', '0 mm'], 37.5, 0);
});

const line = (id) => bench.page.locator(`#joints li[data-joint="${id}"] [role=alert]`);
const says = async (id, into, text) => {
  assert.deepEqual(await line(id).allTextContents(), text ? [text] : []);
  assert.equal(await into.getAttribute('aria-describedby'), text ? await line(id).getAttribute('id') : null);
};
const ANGLE = 'Type an angle, such as 45.';
const LID_ENDS = 'It stops at 110°. To let it go further, say "let the lid open to 200 degrees".';

test('past an end it goes to that end, and what is no angle leaves it alone', async () => {
  await type(lid(), '200');
  await stands(['110°', '0 mm'], 110, 0);
  await says('lid', lid(), LID_ENDS);
  for (const [text, key, said] of [['abc', 'Enter', ANGLE], ['2 in', 'Tab', ANGLE], ['20', 'Escape'], ['abc', 'Enter', ANGLE], ['', 'Enter'], ['200', 'Enter', LID_ENDS]]) {
    await type(lid(), text, key);
    await stands(['110°', '0 mm'], 110, 0);
    await says('lid', lid(), said);
  }
  await lid().fill('4');
  await says('lid', lid());
  await lid().press('Escape');
  await type(lid(), 'abc');
  await says('lid', lid(), ANGLE);
  await undo();
  await stands(['37.5°', '0 mm'], 37.5, 0); // none of those was an undo step
  await says('lid', lid()); // the lid moved on
});

test('a slide takes a length in the unit typed, or else the one on screen', async () => {
  await type(drawer(), '1 in');
  await stands(['37.5°', '25.4 mm'], 37.5, 25.4);
  await bench.page.click('#units');
  await type(drawer(), '2');
  await stands(['37.5°', '2 in'], 37.5, 50.8);
  await says('drawer', drawer());
  await type(drawer(), '20°');
  await stands(['37.5°', '2 in'], 37.5, 50.8);
  await says('drawer', drawer(), 'Type a distance, such as 2 in.');
  await bench.page.click('#units');
  await says('drawer', drawer());
});

test('the sentence that the line offers lets the joint go there', async () => {
  const max = (id) => bench.page.locator(`#joint-${id}`).getAttribute('max');
  const asked = bench.asked.length;
  for (const [id, into, typed, said, raised] of [
    ['lid', lid(), '200', LID_ENDS, '200'],
    ['drawer', drawer(), '80', 'It stops at 60 mm. To let it go further, say "let the drawer slide out 80 mm".', '80'],
  ]) {
    await type(into, typed);
    await says(id, into, said);
    await bench.page.fill('#words', /"(.+)"/.exec(said)[1]);
    await bench.page.press('#words', 'Enter');
    await until(([at, to]) => document.querySelector(`#joint-${at}`).max === to, [id, raised]).catch(async () => assert.equal(await max(id), raised));
    await says(id, into);
    await undo();
    await undo();
  }
  await stands(['37.5°', '50.8 mm'], 37.5, 50.8);
  assert.equal(bench.asked.length, asked);
});

test('while the model plays, the box they type in is left alone', async () => {
  await bench.page.click('#play');
  await lid().fill('4');
  const from = await bench.page.getByLabel('lid', { exact: true }).inputValue();
  await until((v) => document.querySelector('#joint-lid').value !== v, from);
  await wait(200);
  assert.equal(await lid().inputValue(), '4');
  await type(lid(), '42');
  await until(() => document.querySelector('#play').textContent === 'Play');
  assert.equal(await lid().inputValue(), '42°');
  assert.equal((await kept())[0], 42);
  assert.deepEqual(bench.errors, []);
});
