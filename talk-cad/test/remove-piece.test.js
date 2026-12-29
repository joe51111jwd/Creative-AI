// A whole piece is removed by voice with its hinge, without a request, and one Undo brings it back.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until } from './page.js';

openPage();

const block = (id, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more } });
const cover = block('cover', 'lid_h', { group: 'lid', at: [0, 0, 30] });
const hinge = { joint: { id: 'lid_hinge', group: 'lid', axis: '+X', at: [0, 20, 30], min: 0, max: 90, now: 0 } };
const motion = { motion: { id: 'round', moves: [{ joint: 'lid_hinge', to: 90 }, { joint: 'lid_hinge', to: 0 }] } };
const hole = (id, x) => ({ feature: { id, label: 'Hole', type: 'hole', axis: '-Z', at: [x, 0, 30], d: 5, depth: 10 } });
const wordsSent = () => bench.asked.filter((a) => /NEW words/.test(a.prompt)).length;
const part = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
const steps = async () => (await part()).features.map((f) => f.id);
const saidIs = (words) => until((want) => document.querySelector('#said').textContent.startsWith(want), words);
const WITH = ['60 mm', '40 mm', '34 mm'];
const WITHOUT = ['60 mm', '40 mm', '30 mm'];

test('"remove the lid" takes the lid and its hinge out at once, and one Undo brings both back', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[{ say: 'A case.' }, { param: 'lid_h', value: 4, unit: 'mm', source: 'guess', label: 'Lid height' }, block('body', 30), cover, hinge, motion, { ask: 'How high is the lid?', params: ['lid_h'] }]];
  await speak('It is a case with a lid on a hinge.');
  await dimsAre(...WITH);
  await idle();
  const [before, sent] = [await part(), wordsSent()];
  await speak('Remove the lid.');
  await saidIs('The lid is removed. Say undo to bring it back.');
  await dimsAre(...WITHOUT);
  const now = await part();
  assert.deepEqual([now.features.map((f) => f.id), now.joints, now.motion, now.params], [['body'], [], undefined, {}]);
  assert.notEqual(await bench.page.locator('#ask-text').textContent(), 'How high is the lid?');
  await speak('Undo.');
  await dimsAre(...WITH);
  assert.deepEqual(await part(), before);
  assert.equal(wordsSent(), sent, 'none of it went to Claude');
});

test('an answer on its way does not bring the lid back', async () => {
  const from = wordsSent();
  bench.answers = [[{ wait: 1500 }, cover, block('rim', 6, { group: 'lid', at: [0, 0, 30] }), hinge, motion, block('body', 25)]];
  await speak('The body is lower than that.');
  for (let i = 0; i < 300 && wordsSent() === from; i++) await new Promise((ok) => setTimeout(ok, 50));
  await speak('Get rid of the lid');
  await dimsAre('60 mm', '40 mm', '25 mm');
  await idle();
  const now = await part();
  assert.deepEqual([now.features.map((f) => f.id), now.joints], [['body'], []]);
  assert.equal(wordsSent(), from + 1, 'and nothing had to be mended');
});

test('a name that fits two steps, or a step that others are built on, goes to Claude, who hears what was removed', async () => {
  bench.answers = [[hole('hole_1', -10), hole('hole_2', 10)]];
  await speak('There are two holes in it.');
  await until(() => document.querySelectorAll('#steps li').length === 3);
  await idle();
  for (const words of ['Delete the hole', 'Remove the body']) {
    const from = wordsSent();
    bench.answers = [[{ say: `Which one, for ${words}?` }]];
    await speak(words);
    await saidIs(`Which one, for ${words}?`);
    await idle();
    assert.equal(wordsSent(), from + 1);
    assert.deepEqual(await steps(), ['body', 'hole_1', 'hole_2']);
  }
  assert.match(bench.asked.findLast((a) => /NEW words/.test(a.prompt)).prompt, /I removed the lid myself, which is these steps: "cover"/);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
