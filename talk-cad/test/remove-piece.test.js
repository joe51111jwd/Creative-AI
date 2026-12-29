// A whole piece is removed by voice with its hinge, without a request, and one Undo brings it back.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, until } from './page.js';

// With one side to see the page never compares by itself, which would take an answer meant for words.
openPage(steadyCamera);

const block = (id, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more } });
const cover = block('cover', 'lid_h', { group: 'lid', at: [0, 0, 30] });
const hinge = { joint: { id: 'lid_hinge', group: 'lid', axis: '+X', at: [0, 20, 30], min: 0, max: 90, now: 0 } };
const motion = { motion: { id: 'round', moves: [{ joint: 'lid_hinge', to: 90 }, { joint: 'lid_hinge', to: 0 }] } };
const hole = (id, x) => ({ feature: { id, label: 'Hole', type: 'hole', axis: '-Z', at: [x, 0, 30], d: 5, depth: 10 } });
const wordsSent = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;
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

test('"bring back the lid" returns it with its hinge and keeps the changes since, and one Undo takes only the lid away', async () => {
  bench.answers = [[{ param: 'wall', value: 3, unit: 'mm', source: 'user', label: 'Wall' }, block('body', 'wall + 27')]];
  await speak('The wall is part of its height.');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.params.wall);
  await idle();
  const [before, sent] = [await part(), wordsSent()];
  await speak('Remove the lid.');
  await dimsAre(...WITHOUT);
  await speak('Make the wall 4 mm');
  await dimsAre('60 mm', '40 mm', '31 mm');
  const without = await part();
  await speak('Bring back the lid.');
  await saidIs('The lid is back.');
  await dimsAre(...WITH);
  const now = await part();
  assert.deepEqual([now.features, now.joints, now.motion, now.params.lid_h], [before.features, before.joints, before.motion, before.params.lid_h]);
  assert.equal(now.params.wall.value, 4);
  await speak('Undo.');
  await dimsAre('60 mm', '40 mm', '31 mm');
  assert.deepEqual(await part(), without);
  await speak('Bring the lid back');
  await dimsAre(...WITH);
  assert.equal(wordsSent(), sent, 'none of it went to Claude');

  bench.answers = [[{ wait: 2500 }, block('cover', 6, { group: 'lid', at: [0, 0, 30] })]];
  await speak('The lid is thicker than that.');
  for (let i = 0; i < 300 && wordsSent() === sent; i++) await new Promise((ok) => setTimeout(ok, 50));
  await speak('Remove the lid');
  await dimsAre('60 mm', '40 mm', '31 mm');
  await speak('Bring back the lid');
  await dimsAre('60 mm', '40 mm', '36 mm');
  await idle();
  assert.match(bench.asked.findLast((a) => /^NEW words:/m.test(a.prompt)).prompt, /I put the lid back myself, which is these steps: "cover"/);
});

test('"we don\'t need the lid" removes it at once, and a longer sentence about the lid goes to Claude', async () => {
  const [before, from] = [await part(), wordsSent()];
  for (const words of ["We don't need the lid.", "I don't want the lid any more."]) {
    await speak(words);
    await saidIs('The lid is removed. Say undo to bring it back.');
    await dimsAre('60 mm', '40 mm', '31 mm');
    assert.deepEqual(await steps(), ['body']);
    await speak('Undo.');
    await dimsAre('60 mm', '40 mm', '36 mm');
    assert.deepEqual(await part(), before);
  }
  assert.equal(wordsSent(), from, 'none of it went to Claude');

  bench.answers = [[{ say: 'How far then?' }]];
  await speak("I don't want the lid to open so far.");
  await saidIs('How far then?');
  await idle();
  assert.equal(wordsSent(), from + 1);
  assert.deepEqual(await part(), before);
});

test('"bring it back" returns what was just removed or hidden, and goes to Claude when that is not the last change', async () => {
  const [before, from] = [await part(), wordsSent()];
  const WHOLE = ['60 mm', '40 mm', '36 mm'];
  const NO_LID = ['60 mm', '40 mm', '31 mm'];
  for (const [gone, words] of [['Remove the lid.', 'Bring it back.'], ['Hide the lid.', 'Bring that back'], ['Remove the lid', 'Bring them back, please.']]) {
    await speak(gone);
    await dimsAre(...NO_LID);
    await speak(words);
    await saidIs('The lid is back.');
    await dimsAre(...WHOLE);
    const now = await part();
    assert.deepEqual([now.features, now.joints, now.motion, now.params], [before.features, before.joints, before.motion, before.params], gone);
  }
  await bench.page.evaluate(() => (document.querySelector('#steps-box').open = true));
  await bench.page.locator('#steps li[data-step="cover"]').getByRole('button', { name: 'Remove', exact: true }).click();
  await dimsAre(...NO_LID);
  await speak('Bring it back');
  await dimsAre(...WHOLE);
  assert.deepEqual((await part()).features, before.features, 'the Remove button');
  assert.equal(wordsSent(), from, 'none of it went to Claude');

  bench.answers = [[{ say: 'Bring what back?' }]];
  await speak('Bring it back');
  await saidIs('Bring what back?');
  await idle();
  assert.equal(wordsSent(), from + 1);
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
  assert.match(bench.asked.findLast((a) => /^NEW words:/m.test(a.prompt)).prompt, /I removed the lid myself, which is these steps: "cover"/);
});

test('"remove all the holes" and "take out the holes" take them out at once, and undo brings them back', async () => {
  const sent = wordsSent();
  await speak('Remove all the holes.');
  await saidIs('The holes are removed. Say undo to bring them back.');
  assert.deepEqual(await steps(), ['body']);
  await speak('Undo.');
  await until(() => document.querySelectorAll('#steps li').length === 3);
  assert.deepEqual(await steps(), ['body', 'hole_1', 'hole_2']);
  assert.equal(wordsSent(), sent, 'none of it went to Claude');

  bench.answers = [[{ remove: 'hole_2' }, { feature: { ...hole('hole_1', 10).feature, label: 'Holes' } }]];
  await speak('They are one step.');
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await idle();
  await speak('Take out the holes.');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  assert.deepEqual(await steps(), ['body']);
  await speak('Undo.');
  await until(() => document.querySelectorAll('#steps li').length === 2);
  assert.deepEqual(await steps(), ['body', 'hole_1']);
  assert.equal(wordsSent(), sent + 1, 'only the change in between went to Claude');
});

test('"take away", "erase", "scrap" and "delete that" remove a feature at once, and "take off" and "cut out" go to Claude', async () => {
  const slot = block('slot', 5, { label: 'Slot', op: 'cut', axis: '-Z', at: [0, -12, 25], shape: { kind: 'slot', len: 20, w: 6 } });
  const rib = block('rib', 5, { label: 'Rib', at: [0, 12, 25], shape: { kind: 'rect', w: 40, h: 4 } });
  bench.answers = [[slot, rib, block('cover', 4, { group: 'lid', at: [0, 0, 30] })]];
  await speak('It has a slot, a rib and a lid.');
  await until(() => document.querySelectorAll('#steps li').length === 5);
  await idle();
  const [before, all, sent] = [await part(), await steps(), wordsSent()];
  for (const [words, name] of [['Take away the slot.', 'slot'], ['Erase the slot.', 'slot'], ['Delete that slot.', 'slot'], ['Scrap the rib.', 'rib'], ['Take the slot away.', 'slot']]) {
    await speak(words);
    await saidIs(`The ${name} is removed. Say undo to bring it back.`);
    assert.deepEqual(await steps(), all.filter((id) => id !== name), words);
    await speak('Undo.');
    await until(() => document.querySelectorAll('#steps li').length === 5);
    assert.deepEqual(await part(), before, words);
  }
  assert.equal(wordsSent(), sent, 'none of it went to Claude');

  for (const [i, words] of ['Take the lid off.', 'Cut out the slot.'].entries()) {
    bench.answers = [[{ say: `What about ${words}` }]];
    await speak(words);
    await saidIs(`What about ${words}`);
    await idle();
    assert.equal(wordsSent(), sent + i + 1);
    assert.deepEqual(await steps(), all);
  }
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
