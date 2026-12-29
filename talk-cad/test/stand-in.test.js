// A sentence shows as a quick stand-in at once, and the full answer takes its place.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, speak, steadyCamera, steps, test, until, wait } from './page.js';

openPage(`(${steadyCamera})()`);
const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

const block = [{ say: 'A block.' }, { param: 'w', value: 77, source: 'guess' }, { param: 'deep', value: 20, source: 'said' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 'deep' } } }];
const idIn = (prompt) => /\b(new_\d+)"/.exec(prompt.split('---- NOW ----')[1])[1];
const boss = (id, depth) => ({ feature: { id, type: 'extrude', at: [0, 0, 9], depth: depth + 1, shape: { kind: 'circle', d: 8 } } });
const standIn = (prompt) => [boss(idIn(prompt), 5), boss(`${idIn(prompt)}_2`, 4), { say: 'A boss.' }];
const hole = (id) => ({ feature: { id, type: 'hole', axis: '-Z', at: [25, 0, 10], d: 5 } });
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const ids = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id));
const undo = () => bench.page.click('#undo');

test('a stand-in shows within 3 s, the full answer takes its place, and one undo takes back both', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a small flat block.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  assert.equal(bench.quick.length, 0, 'the first sketch is quick enough by itself');

  bench.quicks = [standIn];
  bench.answers = [(prompt) => [{ wait: 4000 }, { say: 'A tall boss.' }, boss(idIn(prompt), 12)]];
  const began = Date.now();
  await speak('There is a round boss in the middle of it.');
  await dimsAre('77 mm', '20 mm', '15 mm');
  assert.ok(Date.now() - began < 3000, `${Date.now() - began} ms`);
  await count(3);
  await dimsAre('77 mm', '20 mm', '22 mm');
  await count(2);
  await idle();
  const id = idIn(bench.quick.at(-1).prompt);
  assert.deepEqual(await ids(), ['body', id]);
  assert.equal(idIn(bench.asked.findLast((a) => /NEW words:\n/.test(a.prompt)).prompt), id);
  assert.equal(bench.quick.at(-1).images, 0);
  await undo();
  await count(1);
  await dimsAre('77 mm', '20 mm', '10 mm');
  await wait(800); // for the recording to be written
  const all = events();
  const request = all.find((e) => e.type === 'request' && e.task === 'quick');
  assert.ok(all.some((e) => e.type === 'reply' && e.cause === request.id));
});

test('a remark about the app adds nothing, not even a step to undo', async () => {
  await idle();
  const disabled = await bench.page.locator('#undo').isDisabled();
  bench.quicks = [standIn];
  bench.answers = [[{ wait: 2500 }, { say: 'Noted as a wish.' }]];
  await speak('We need some sort of a ring light feature.');
  await count(3);
  await until(() => document.querySelector('#said').textContent === 'Noted as a wish.');
  await count(1);
  await idle();
  assert.deepEqual(await ids(), ['body']);
  assert.equal(await bench.page.locator('#undo').isDisabled(), disabled);
});

test('a size they said stays, and a late quick answer changes nothing', async () => {
  bench.quicks = [[{ param: 'w', value: 90, source: 'said' }]];
  bench.answers = [[{ wait: 1500 }, { say: 'Longer.' }]];
  await speak('Stretch it out to where my thumb is.');
  await dimsAre('90 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#said').textContent === 'Longer.');
  await idle();
  await dimsAre('90 mm', '20 mm', '10 mm');

  const late = gate();
  bench.quicks = [(prompt) => [{ wait: late.opened }, ...standIn(prompt)]];
  bench.answers = [[{ say: 'A hole.' }, hole('side_hole')]];
  await speak('There is a hole near the edge of it.');
  await count(2);
  late.open();
  await wait(600);
  await idle();
  assert.deepEqual(await ids(), ['body', 'side_hole']);
  await undo();
  await count(1);
});

test('when the full answer fails the stand-in stays, and the next try takes its place', async () => {
  await idle();
  const asked = bench.quick.length;
  bench.quicks = [standIn];
  bench.answers = [[{ wait: 1500 }, new Error('gone')], (prompt) => [{ say: 'A tall boss.' }, boss(idIn(prompt), 12)]];
  await speak('There is a round boss in the middle of it.');
  await count(3);
  await until(() => /Trying again/.test(document.querySelector('#problem').textContent));
  await count(3);
  await dimsAre('90 mm', '20 mm', '22 mm');
  await count(2);
  await idle();
  assert.equal(bench.quick.length, asked + 1);
  assert.deepEqual(await ids(), ['body', idIn(bench.quick.at(-1).prompt)]);
  await undo();
  await count(1);
});

const at = (x, line) => ({ feature: { ...line.feature, at: [x, 0, 9] } });
const left = (prompt) => [at(-25, boss(idIn(prompt), 5)), { say: 'A post.' }];
// A full request waits for its pictures, so on a slow computer the quick answer may show before it goes out.
const fullAsked = async (n) => {
  for (const end = Date.now() + 9000; bench.asked.length < n; await wait(50)) assert.ok(Date.now() < end, 'no full request went out');
};
const hasStep = (id) => until((want) => JSON.parse(localStorage.getItem('talk-cad')).part.features.some((f) => f.id === want), id);

test('a sentence shows while the answer before it is still on its way, and each keeps an undo of its own', async () => {
  await idle();
  const asked = bench.quick.length;
  bench.quicks = [standIn, left];
  bench.answers = [
    [{ wait: 6000 }, { say: 'A hole.' }, hole('side_hole')],
    (prompt) => [{ wait: 2000 }, { say: 'A tall post.' }, at(-25, boss(idIn(prompt), 12))],
  ];
  const full = bench.asked.length;
  await speak('There is a hole near the edge of it.');
  await count(3);
  await fullAsked(full + 1);
  const began = Date.now();
  await speak('There is a tall post at the left end.');
  await count(4);
  assert.ok(Date.now() - began < 3000, `${Date.now() - began} ms`);
  assert.equal(bench.asked[full].ended, null, 'the first answer is still on its way');
  await fullAsked(full + 2);
  const { prompt } = bench.quick.at(-1);
  const id = idIn(prompt);
  assert.notEqual(id, idIn(bench.quick.at(-2).prompt));
  assert.doesNotMatch(prompt.split(/^NEW words.*$/m)[1], /hole near the edge/);

  await hasStep('side_hole');
  assert.deepEqual(await ids(), ['body', 'side_hole', id], 'the first answer took out only its own stand-in');
  await idle();
  await dimsAre('90 mm', '20 mm', '22 mm');
  assert.equal(bench.quick.length, asked + 2);
  assert.equal(idIn(bench.asked.at(-1).prompt), id);
  assert.deepEqual(await ids(), ['body', 'side_hole', id]);
  await undo();
  await count(2);
  assert.deepEqual(await ids(), ['body', 'side_hole']);
  await undo();
  await count(1);
  await dimsAre('90 mm', '20 mm', '10 mm');
});

test('a remark during an answer that is changing the part leaves only what that answer did', async () => {
  await idle();
  bench.quicks = [[{ say: 'It comes.' }], left];
  bench.answers = [[hole('side_hole'), { wait: 3000 }, { feature: { ...hole('other_hole').feature, at: [-10, 0, 10] } }], [{ wait: 1000 }, { say: 'Noted as a wish.' }]];
  await speak('There are two holes in the top of it.');
  await count(2);
  await speak('We need some sort of a ring light feature.');
  await count(3);
  await until(() => document.querySelector('#said').textContent === 'Noted as a wish.');
  await idle();
  await count(3);
  assert.deepEqual(await ids(), ['body', 'side_hole', 'other_hole']);
  await undo();
  await count(1);
});

test('when the answer before it fails, the next one goes in, and the failed words are asked again', async () => {
  await idle();
  const full = bench.asked.length;
  bench.quicks = [standIn, left];
  bench.answers = [[{ wait: 2000 }, new Error('gone')], (prompt) => [{ wait: 500 }, { say: 'A tall post.' }, at(-25, boss(idIn(prompt), 12))], [{ wait: 500 }, { say: 'A hole.' }, hole('side_hole')]];
  await speak('There is a hole near the edge of it.');
  await count(3);
  await speak('There is a tall post at the left end.');
  await count(4);
  await until(() => document.querySelector('#said').textContent === 'A hole.');
  await idle();
  await count(3);
  assert.deepEqual(await ids(), ['body', idIn(bench.quick.findLast((q) => /tall post/.test(news(q.prompt))).prompt), 'side_hole']);
  assert.equal(bench.asked.length, full + 3);
  assert.doesNotMatch(news(bench.asked.at(-1).prompt), /tall post/);
  await undo();
  await count(2);
  await undo();
  await count(1);
  await idle();
});

test('each undo while both sentences wait takes back one stand-in, the last one first', async () => {
  await idle();
  bench.quicks = [standIn, left];
  bench.answers = [[{ wait: 2500 }, hole('side_hole')], [{ wait: 2500 }]];
  await speak('There is a hole near the edge of it.');
  await count(3);
  await speak('There is a tall post at the left end.');
  await count(4);
  await undo();
  await count(3);
  await undo();
  await count(1);
  await wait(3000);
  assert.deepEqual(await ids(), ['body']);
});

test('every sentence during a long answer gets its stand-in, and an answer of its own then replaces each', async () => {
  await idle();
  const [asked, full] = [bench.quick.length, bench.asked.length];
  const right = (prompt) => [at(25, boss(idIn(prompt), 5)), { say: 'A knob.' }];
  bench.quicks = [[{ say: 'It comes.' }], left, right];
  const first = gate();
  bench.answers = [
    [{ wait: first.opened }, { say: 'A hole.' }, { feature: { ...hole('side_hole').feature, at: [10, 0, 10] } }],
    (prompt) => [{ wait: 1500 }, { say: 'A tall post.' }, at(-25, boss(idIn(prompt), 12))],
    (prompt) => [{ wait: 1500 }, { say: 'Both are in.' }, at(25, boss(idIn(prompt), 14))],
  ];
  await speak('There is a hole near the edge of it.');
  await until(() => document.querySelector('#said').classList.contains('busy'));
  await fullAsked(full + 1);
  for (const [words, steps] of [['There is a tall post at the left end.', 2], ['There is a round knob at the right end.', 3]]) { // each step count is also how many full requests there are by then
    const began = Date.now();
    await speak(words);
    await count(steps);
    assert.ok(Date.now() - began < 3000, `${Date.now() - began} ms`);
    await fullAsked(full + steps);
  }
  assert.equal(bench.asked[full].ended, null, 'the first answer is still on its way');
  const news = bench.quick.slice(-2).map((q) => q.prompt.split(/^NEW words.*$/m)[1]);
  assert.match(news[0], /tall post/);
  assert.match(news[1], /round knob/);
  assert.doesNotMatch(news[1], /tall post|hole near/);
  const stands = bench.quick.slice(-2).map((q) => idIn(q.prompt));

  first.open();
  await hasStep('side_hole');
  assert.deepEqual(await ids(), ['body', 'side_hole', ...stands]);
  await dimsAre('90 mm', '20 mm', '24 mm');
  await idle();
  assert.deepEqual(bench.asked.slice(full + 1).map((a) => idIn(a.prompt)), stands);
  assert.equal(bench.quick.length, asked + 3, 'none was asked twice');
  assert.deepEqual(await ids(), ['body', 'side_hole', ...stands]);
  await undo();
  await count(3);
  await undo();
  await count(2);
  assert.deepEqual(await ids(), ['body', 'side_hole']);
  await undo();
  await count(1);
});

const news = (prompt) => prompt.split(/^NEW words.*$/m)[1];
const beside = (one, next) => assert.ok(!one.ended || next.at < one.ended, 'the next quick request began only after the one before it was over');
const speakBoth = (...both) => bench.page.evaluate(async (all) => {
  for (const words of all) await window.speakIn(words);
}, both);

test('two separate sentences right after each other get a quick question each, side by side', async () => {
  await idle();
  const [asked, full] = [bench.quick.length, bench.asked.length];
  const [first, one, two, later] = [gate(), gate(), gate(), gate()];
  bench.quicks = [
    [{ say: 'It comes.' }],
    (prompt) => [{ wait: one.opened }, at(-25, boss(idIn(prompt), 5))],
    (prompt) => [{ wait: two.opened }, at(25, boss(idIn(prompt), 5))],
  ];
  bench.answers = [[{ wait: first.opened }, { say: 'A hole.' }], [{ wait: later.opened }, { say: 'Noted as a wish.' }], [{ wait: later.opened }, { say: 'Noted as a wish.' }]];
  await speak('There is a hole near the edge of it.');
  await requested(asked + 1);
  await fullAsked(full + 1);
  await speakBoth('There is a tall post at the left end.', 'There is a round knob at the right end.');
  await requested(asked + 3);
  const [post, knob] = bench.quick.slice(-2);
  beside(post, knob);
  assert.match(news(post.prompt), /tall post/);
  assert.doesNotMatch(news(post.prompt), /round knob/);
  assert.match(news(knob.prompt), /round knob/);
  assert.doesNotMatch(news(knob.prompt), /tall post/);
  two.open();
  await count(2);
  assert.equal(post.ended, null, 'the later one shows first');
  one.open();
  await count(3);
  assert.notEqual(idIn(post.prompt), idIn(knob.prompt));
  assert.equal(bench.asked[full].ended, null, 'the first answer is still on its way');
  first.open();
  await until(() => document.querySelector('#said').textContent === 'A hole.');
  later.open();
  await until(() => document.querySelector('#said').textContent === 'Noted as a wish.');
  await idle();
  assert.deepEqual(await ids(), ['body']);
});

test('of two sentences about one size, the later one decides', async () => {
  await idle();
  const [asked, full] = [bench.quick.length, bench.asked.length];
  const [first, one, two, later] = [gate(), gate(), gate(), gate()];
  const wide = (value) => ({ param: 'w', value, source: 'said' });
  bench.quicks = [[{ say: 'It comes.' }], [{ wait: one.opened }, wide(80)], [{ wait: two.opened }, wide(85)]];
  bench.answers = [[{ wait: first.opened }, { say: 'A remark.' }], [{ wait: later.opened }, wide(80)], [{ wait: later.opened }, { say: 'That wide.' }, wide(85)]];
  await speak('It looks about right to me so far.');
  await requested(asked + 1);
  await speak('Stretch the block out to where my thumb is.');
  await requested(asked + 2);
  await fullAsked(full + 2);
  await speak('Now stretch the block out to where my finger is.');
  await requested(asked + 3);
  await fullAsked(full + 3);
  one.open();
  await dimsAre('80 mm', '20 mm', '10 mm');
  two.open();
  await dimsAre('85 mm', '20 mm', '10 mm');
  first.open();
  await until(() => document.querySelector('#said').textContent === 'A remark.');
  later.open();
  await until(() => document.querySelector('#said').textContent === 'That wide.');
  await idle();
  await undo();
  await dimsAre('80 mm', '20 mm', '10 mm');
  await undo();
  await dimsAre('90 mm', '20 mm', '10 mm');
});

test('each full answer leaves nothing of the stand-in of its sentence', async () => {
  await idle();
  const [asked, full] = [bench.quick.length, bench.asked.length];
  const [first, later] = [gate(), gate()];
  bench.quicks = [
    [{ say: 'It comes.' }],
    (prompt) => [at(-25, boss(idIn(prompt), 5))],
    (prompt) => [at(25, boss(idIn(prompt), 5))],
    (prompt) => [at(-10, boss(idIn(prompt), 3))],
  ];
  bench.answers = [
    [{ wait: first.opened }, { say: 'A hole.' }, { feature: { ...hole('side_hole').feature, at: [10, 0, 10] } }],
    (prompt) => [{ wait: later.opened }, at(-25, boss(idIn(prompt), 12))],
    [{ wait: later.opened }, at(25, boss('knob', 14))],
    [{ wait: later.opened }, { say: 'All are in.' }],
  ];
  await speak('There is a hole near the edge of it.');
  await requested(asked + 1);
  await speak('There is a tall post at the left end.');
  await fullAsked(full + 2); // each has its pictures to wait for, so they may arrive in another order
  await speak('There is a round knob at the right end.');
  await fullAsked(full + 3);
  await count(3);
  await speak('There is a small pin beside the post.');
  await count(4);
  await fullAsked(full + 4);
  assert.equal(bench.asked[full].ended, null, 'the first answer is still on its way');
  const stands = bench.quick.slice(asked + 1).map((q) => idIn(q.prompt));
  assert.equal(new Set(stands).size, 3);

  first.open();
  await hasStep('side_hole');
  later.open();
  await until(() => document.querySelector('#said').textContent === 'All are in.');
  await idle();
  assert.deepEqual(bench.asked.slice(full + 1).map((a) => idsIn(a.prompt)), stands.map((id) => [id]));
  assert.equal(bench.quick.length, asked + 4);
  assert.deepEqual(await ids(), ['body', 'side_hole', stands[0], 'knob']);
  await undo();
  await count(3);
  await undo();
  await count(2);
  assert.deepEqual(await ids(), ['body', 'side_hole']);
  await undo();
  await count(1);
});

test('a quick answer that is still coming, or has begun to show, holds up no other', async () => {
  await idle();
  const asked = bench.quick.length;
  const [first, own, half, later] = [gate(), gate(), gate(), gate()];
  bench.quicks = [
    (prompt) => [{ wait: own.opened }, boss(idIn(prompt), 3)],
    (prompt) => [at(-25, boss(idIn(prompt), 5)), { wait: half.opened }, at(-10, boss(`${idIn(prompt)}_2`, 4))],
    (prompt) => [at(25, boss(idIn(prompt), 5))],
  ];
  bench.answers = [(prompt) => [{ wait: first.opened }, { say: 'A boss.' }, boss(idIn(prompt), 12)], [{ wait: later.opened }, { say: 'Noted as a wish.' }], [{ wait: later.opened }, { say: 'Noted as a wish.' }]];
  await speak('There is a round boss in the middle of it.');
  await requested(asked + 1);
  await speak('There is a tall post at the left end.');
  await count(2);
  await speak('There is a round knob at the right end.');
  await count(3);
  const quick = bench.quick.slice(asked);
  assert.deepEqual(quick.map((q) => Boolean(q.ended)).slice(0, 2), [false, false]);
  assert.doesNotMatch(news(quick[2].prompt), /tall post/);
  own.open(); // the stand-in of the earlier sentence goes beneath those of the later ones
  await count(4);
  half.open();
  await count(5);
  first.open();
  await until(() => document.querySelector('#said').textContent === 'A boss.');
  later.open();
  await until(() => document.querySelector('#said').textContent === 'Noted as a wish.');
  await count(2);
  await idle();
  assert.deepEqual(await ids(), ['body', idIn(quick[0].prompt)]);
  await undo();
  await count(1);
  assert.deepEqual(await ids(), ['body']);
});

const idsIn = (prompt) => [...new Set(news(prompt).match(/\bnew_\d+(?=")/g))];

test('the full request names the stand-in of a sentence whose quick answer is still coming', async () => {
  await idle();
  const [asked, full] = [bench.quick.length, bench.asked.length];
  const [first, late, second] = [gate(), gate(), gate()];
  bench.quicks = [
    [{ say: 'It comes.' }],
    left,
    (prompt) => [{ wait: late.opened }, at(25, boss(idIn(prompt), 5))],
  ];
  bench.answers = [
    [{ wait: first.opened }, { say: 'A hole.' }],
    (prompt) => [{ wait: second.opened }, at(-25, boss(idsIn(prompt)[0], 12))],
    [{ wait: second.opened }, { say: 'Both are in.' }, at(25, boss('knob', 14))],
  ];
  await speak('There is a hole near the edge of it.');
  await requested(asked + 1);
  await speak('There is a tall post at the left end.');
  await count(2);
  await fullAsked(full + 2);
  await speak('There is a round knob at the right end.');
  await requested(asked + 3);
  first.open();
  await fullAsked(full + 3);
  const stands = bench.quick.slice(-2).map((q) => idIn(q.prompt));
  assert.deepEqual(idsIn(bench.asked.at(-1).prompt), [stands[1]]);
  late.open();
  await count(3);
  second.open();
  await until(() => document.querySelector('#said').textContent === 'Both are in.');
  await idle();
  assert.equal(bench.quick.length, asked + 3);
  assert.deepEqual(await ids(), ['body', stands[0], 'knob']);
  await undo();
  await count(2);
  await undo();
  await count(1);
});

test('a sentence said before the next try has questions and an undo of its own, also when the failed answer had begun', async () => {
  await idle();
  const asked = bench.quick.length;
  bench.quicks = [left, (prompt) => [at(25, boss(idIn(prompt), 5))]];
  bench.answers = [
    (prompt) => [{ wait: 1500 }, at(-25, boss(idIn(prompt), 12)), new Error('gone')],
    ...Array(2).fill((prompt) => {
      const knob = /round knob/.test(news(prompt));
      return [{ wait: knob ? 3000 : 2500 }, { say: knob ? 'A knob.' : 'A post.' }, at(knob ? 25 : -25, boss(idIn(prompt), 14))];
    }),
  ];
  await speak('There is a tall post at the left end.');
  await count(2);
  await until(() => /Trying again/.test(document.querySelector('#problem').textContent));
  await speak('There is a round knob at the right end.');
  await count(3);
  assert.notEqual(await bench.page.locator('#said').textContent(), 'A knob.');
  assert.equal(bench.quick.length, asked + 2);
  assert.match(news(bench.quick.at(-1).prompt), /round knob/);
  assert.doesNotMatch(news(bench.quick.at(-1).prompt), /tall post/);
  const stands = bench.quick.slice(-2).map((q) => idIn(q.prompt));
  await until(() => document.querySelector('#said').textContent === 'A knob.');
  await idle();
  assert.deepEqual(await ids(), ['body', ...stands]);
  for (const words of [/tall post/, /round knob/]) assert.equal(bench.asked.slice(-2).filter((a) => words.test(news(a.prompt))).length, 1);
  await undo();
  await count(2);
  await undo();
  await count(1);
  bench.errors = bench.errors.filter((e) => !/INCOMPLETE_CHUNKED/.test(e)); // the answer that broke off here
});

test('one undo while the full answer is still coming takes the stand-in back and stops both', async () => {
  await idle();
  bench.quicks = [standIn];
  bench.answers = [(prompt) => [{ wait: 2500 }, boss(idIn(prompt), 12)]];
  await speak('There is a round boss in the middle of it.');
  await count(3);
  await undo();
  await count(1);
  await wait(3000);
  assert.deepEqual(await ids(), ['body']);
  await dimsAre('90 mm', '20 mm', '10 mm');
  assert.deepEqual(bench.errors.filter((e) => !/502/.test(e)), []); // the answer that failed above
});

const side = (id, height) => ({ feature: { id, type: 'extrude', at: [-25, 0, 9], depth: height + 1, shape: { kind: 'circle', d: 8 } } });
const requested = async (n) => {
  for (const end = Date.now() + 9000; bench.quick.length < n && Date.now() < end; ) await wait(20);
  assert.equal(bench.quick.length, n);
};
const answering = async (words) => {
  for (const end = Date.now() + 9000; Date.now() < end; await wait(20)) {
    const found = bench.asked.find((a) => /NEW words:\n/.test(a.prompt) && a.prompt.split('NEW words:\n')[1].includes(words));
    if (found) return found.prompt;
  }
  return assert.fail(`no full request for "${words}"`);
};

test('a sentence said while the one before it is answered shows at once, and each has its own undo', async () => {
  await idle();
  const asked = bench.quick.length;
  const [first, second] = [gate(), gate()];
  bench.quicks = [(prompt) => [boss(idIn(prompt), 5)], (prompt) => [side(idIn(prompt), 3)]];
  bench.answers = [(prompt) => [{ wait: first.opened }, boss(idIn(prompt), 12)], (prompt) => [{ wait: second.opened }, side(idIn(prompt), 14)]];
  await speak('There is a round boss in the middle of it.');
  await count(2);
  const said = await speak('And a little post beside that one.');
  await requested(asked + 2);
  assert.ok(bench.quick.at(-1).at - said < 500, `${bench.quick.at(-1).at - said} ms`);
  await count(3); // the first full answer is still held
  await dimsAre('90 mm', '20 mm', '15 mm');
  const [one, two] = bench.quick.slice(-2).map((q) => idIn(q.prompt));
  assert.notEqual(one, two);

  first.open();
  await dimsAre('90 mm', '20 mm', '22 mm');
  assert.equal(idIn(await answering('little post')), two);
  assert.equal(await steps(), 3);
  second.open();
  await dimsAre('90 mm', '20 mm', '24 mm');
  await idle();
  assert.deepEqual(await ids(), ['body', one, two]);
  assert.equal(bench.quick.length, asked + 2);
  await undo();
  await dimsAre('90 mm', '20 mm', '22 mm'); // all of the first full answer, not its stand-in
  assert.deepEqual(await ids(), ['body', one]);
  await undo();
  await count(1);
  await dimsAre('90 mm', '20 mm', '10 mm');
});

test('sentences that belong together share a quick request', async () => {
  await idle();
  const asked = bench.quick.length;
  const first = gate();
  bench.quicks = [[{ say: 'Yes.' }], (prompt) => [side(idIn(prompt), 3)]];
  bench.answers = [[{ wait: first.opened }, { say: 'A remark.' }], (prompt) => [side(idIn(prompt), 14)]];
  await speak('It looks about right to me so far.');
  await requested(asked + 1);
  await bench.page.evaluate(() => window.speakIn('And a short peg beside that one.').then(() => window.speakIn('It is a plain round one.')));
  await requested(asked + 2);
  assert.match(bench.quick.at(-1).prompt.split('NEW words, which')[1], /short peg[^]*plain round one/);
  await count(2);
  first.open();
  await dimsAre('90 mm', '20 mm', '24 mm');
  await idle();
  assert.equal(bench.quick.length, asked + 2);
  await undo();
  await count(1);
});

const FOUR = [['tall post', -25], ['round knob', 25], ['small pin', -10], ['short peg', 10]];

test('someone who keeps talking sees every sentence soon, each with a quick answer of its own', async () => {
  await idle();
  const [asked, full] = [bench.quick.length, bench.asked.length];
  const [first, later] = [gate(), gate()];
  const slow = (prompt) => [{ wait: 2000 }, at(FOUR.find(([name]) => news(prompt).includes(name))[1], boss(idIn(prompt), 5))];
  bench.quicks = [[{ say: 'It comes.' }], ...Array(4).fill(slow)];
  bench.answers = [[{ wait: first.opened }, { say: 'A remark.' }], ...FOUR.map(([name, x]) => (prompt) => [{ wait: later.opened }, { say: `The ${name} is in.` }, at(x, boss(idIn(prompt), 12))])];
  await speak('It looks about right to me so far.');
  await requested(asked + 1);
  for (const [i, [name]] of FOUR.entries()) {
    await speak(`There is a ${name} on top of it.`);
    await requested(asked + 2 + i);
    await fullAsked(full + 2 + i);
  }
  const quick = bench.quick.slice(asked + 1);
  await count(5);
  assert.equal(bench.asked[full].ended, null, 'the first answer is still on its way');
  quick.slice(1).forEach((q, i) => beside(quick[i], q));
  assert.deepEqual(quick.map((q) => FOUR.map(([name]) => name).filter((name) => news(q.prompt).includes(name))), FOUR.map(([name]) => [name]));
  const stands = quick.map((q) => idIn(q.prompt));

  first.open();
  later.open();
  await idle();
  assert.equal(bench.quick.length, asked + 5);
  assert.deepEqual(bench.asked.slice(full + 1).map((a) => idIn(a.prompt)), stands);
  assert.deepEqual(await ids(), ['body', ...stands]);
  await undo();
  await count(4);
  await undo();
  await count(3);
  await undo();
  await count(2);
  await undo();
  await count(1);
});

test('no quick question is stopped for later words, also when the full answer for its own words begins meanwhile', async () => {
  await idle();
  const [asked, full] = [bench.quick.length, bench.asked.length];
  const [first, held, second] = [gate(), gate(), gate()];
  const three = FOUR.slice(0, 3); // a browser keeps no more than six requests to one server open, quick ones included
  const one = ([, x]) => (prompt) => [{ wait: held.opened }, at(x, boss(idIn(prompt), 5))];
  bench.quicks = [[{ say: 'It comes.' }], ...three.map(one)];
  bench.answers = [
    [{ wait: first.opened }, { say: 'A remark.' }],
    ...three.slice(0, 2).map(([, x]) => (prompt) => [{ wait: second.opened }, at(x, boss(idIn(prompt), 12))]),
    (prompt) => [{ wait: second.opened }, at(-10, boss(idIn(prompt), 14))],
  ];
  await speak('It looks about right to me so far.');
  await requested(asked + 1);
  for (const [i, [name]] of three.slice(0, 2).entries()) {
    await speak(`There is a ${name} on top of it.`);
    await requested(asked + 2 + i);
    await fullAsked(full + 2 + i);
  }
  first.open();
  await speak('There is a small pin on top of it.');
  await requested(asked + 4);
  const quick = bench.quick.slice(asked + 1);
  assert.ok(quick.every((q) => !q.ended), 'all three are still being answered');
  held.open();
  await count(4);
  const stands = quick.map((q) => idIn(q.prompt));
  assert.deepEqual(bench.asked.slice(full + 1, full + 3).map((a) => idIn(a.prompt)), stands.slice(0, 2));

  second.open();
  await dimsAre('90 mm', '20 mm', '24 mm');
  await idle();
  assert.deepEqual(await ids(), ['body', ...stands]);
  await undo();
  await count(3);
  assert.deepEqual(await ids(), ['body', ...stands.slice(0, 2)]);
  await undo();
  await count(2);
  await undo();
  await count(1);
});

test('a new part leaves nothing of either sentence behind', async () => {
  await idle();
  const [first, quick] = [gate(), gate()];
  const asked = bench.quick.length;
  bench.quicks = [(prompt) => [boss(idIn(prompt), 5)], (prompt) => [{ wait: quick.opened }, side(idIn(prompt), 3)]];
  bench.answers = [(prompt) => [{ wait: first.opened }, boss(idIn(prompt), 12)]];
  await speak('There is a round boss in the middle of it.');
  await count(2);
  await speak('And one last post beside it.');
  await requested(asked + 2);
  await bench.page.click('#new');
  await count(0);
  quick.open();
  first.open();
  await wait(800);
  assert.equal(await steps(), 0);
  assert.ok(bench.asked.every((a) => a.ended), 'no full request goes on');
  assert.deepEqual(bench.errors.filter((e) => !/502/.test(e)), []);
});
