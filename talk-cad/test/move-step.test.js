// A step is moved a little by voice, without a request, and one Undo takes it back.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, test, until } from './page.js';

openPage();

const wordsSent = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;
const part = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
const saidIs = (words) => until((want) => document.querySelector('#said').textContent.startsWith(want), words);

test('"move the holes 5 mm to the left" moves them at once, and one Undo puts them back', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[
    { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 40 } } },
    { feature: { id: 'holes', type: 'hole', axis: '-Z', at: [[-10, 0, 10], [20, 0, 10]], d: 5, depth: 'through' } },
    { say: 'A plate with two holes.' },
  ]];
  await speak('It is a plate with two holes.');
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await idle();
  const [before, sent] = [await part(), wordsSent()];
  await speak('Move the holes 5 mm to the left.');
  await saidIs('The holes moved 5 mm to the left.');
  await idle();
  const [body, holes] = before.features;
  assert.deepEqual((await part()).features, [body, { ...holes, at: [[-15, 0, 10], [15, 0, 10]] }]);
  await speak('Undo.');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features[1].at[0][0] === -10);
  assert.deepEqual(await part(), before);
  await idle();
  await speak('Move the holes a bit to the left.');
  await saidIs('The holes moved 1 mm to the left.');
  await idle();
  assert.deepEqual((await part()).features, [body, { ...holes, at: [[-11, 0, 10], [19, 0, 10]] }]);
  await speak('Undo.');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features[1].at[0][0] === -10);
  assert.deepEqual(await part(), before);
  await speak('Raise the holes by 2 mm.');
  await saidIs('The holes moved 2 mm up.');
  await idle();
  assert.deepEqual((await part()).features, [body, { ...holes, at: [[-10, 0, 12], [20, 0, 12]] }]);
  await speak('Undo.');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features[1].at[0][2] === 10);
  assert.deepEqual(await part(), before);
  await speak('Center the holes.');
  await saidIs('The holes are in the middle now.');
  await idle();
  assert.deepEqual((await part()).features, [body, { ...holes, at: [[-15, 0, 10], [15, 0, 10]] }]);
  await speak('Move the holes to the middle.');
  await saidIs('The holes are in the middle already.');
  await speak('Undo.');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features[1].at[0][0] === -10);
  assert.deepEqual(await part(), before);
  assert.equal(wordsSent(), sent, 'none of it went to Claude');
});

test('"there should be 6 feet" changes how many there are at once, and one Undo brings the old count back', async () => {
  await bench.page.reload();
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  const feet = { id: 'feet', type: 'cylinder', at: [15, 0, -5], d: 6, h: 6, repeat: { circle: { count: 4, axis: 'Z', angle: 360 } } };
  bench.answers = [[{ feature: feet }, { say: 'It has four feet.' }]];
  await speak('It stands on small round feet.');
  await until(() => document.querySelectorAll('#steps li').length === 3);
  await idle();
  const [before, sent] = [await part(), wordsSent()];
  await speak('There should be 6 feet.');
  await saidIs('Six feet now.');
  await idle();
  assert.deepEqual((await part()).features, [...before.features.slice(0, 2), { ...before.features[2], repeat: { circle: { ...feet.repeat.circle, count: 6 } } }]);
  await speak('Undo.');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features[2].repeat.circle.count === 4);
  assert.deepEqual(await part(), before);
  for (const [said, count, answer] of [['Add another foot.', 5, 'Five feet now.'], ['Remove one of the feet.', 3, 'Three feet now.']]) {
    await idle();
    await speak(said);
    await saidIs(answer);
    await idle();
    assert.equal((await part()).features[2].repeat.circle.count, count, said);
    await speak('Undo.');
    await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features[2].repeat.circle.count === 4);
    assert.deepEqual(await part(), before, `one undo after "${said}"`);
  }
  assert.equal(wordsSent(), sent, 'none of it went to Claude');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
