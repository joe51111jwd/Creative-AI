// Sentences said while another is being answered get their full request at once. Each line of an answer goes in as it comes,
// and the undo steps keep the order the sentences were said in.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(`(${steadyCamera})()`);

const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }];
const peg = (id, x) => ({ feature: { id, type: 'extrude', at: [x, 0, 9], depth: 6, shape: { kind: 'circle', d: 6 } } });
const news = (prompt) => prompt.split(/^NEW words.*$/m)[1] ?? '';
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const ids = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id));
const idsAre = (...want) => until((w) => JSON.stringify(JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id)) === JSON.stringify(w), want).catch(async () => assert.deepEqual(await ids(), want));
const undo = () => bench.page.click('#undo');
const NAMES = ['groove', 'post', 'knob', 'pin', 'rib', 'stud', 'boss', 'foot'];
const sentence = (name) => `There is a round ${name} on top of it.`;
const requestFor = (name, from = 0) => bench.asked.slice(from).find((a) => news(a.prompt).includes(sentence(name)));
async function sent(name, from) {
  for (const end = Date.now() + 9000; !requestFor(name, from); await wait(20)) assert.ok(Date.now() < end, `no full request for the ${name}`);
  return requestFor(name, from);
}
const over = async (request) => {
  for (const end = Date.now() + 9000; !request.ended; await wait(20)) assert.ok(Date.now() < end, 'the request goes on');
};
// Requests may arrive in another order than they were made in, so each answer goes by the words.
const answersFor = (answers, times = NAMES.length) => Array(times).fill((prompt) => answers[NAMES.find((name) => news(prompt).includes(sentence(name)))] ?? [{ say: 'Nothing new.' }]);
const pegs = (names) => {
  const gates = Object.fromEntries(names.map((name) => [name, gate()]));
  return { gates, answers: Object.fromEntries(names.map((name, i) => [name, [{ wait: gates[name].opened }, { say: `A ${name}.` }, peg(name, i * 8 - 28)]])) };
};
// Says them one after the other, each while those before it are being answered.
async function say(names) {
  const from = bench.asked.length;
  const requests = [];
  for (const name of names) {
    await speak(sentence(name));
    requests.push(await sent(name, from));
  }
  return requests;
}
// A first sketch is filled in by itself a moment after the last answer. Words said while that runs do not go side by side.
async function filledIn() {
  // At one moment: the page shows the tag only once the sketch is done, so while it is still busy with that the tag is hidden too.
  await until(() => document.querySelector('#rough-tag').hidden && !document.querySelector('#said').classList.contains('busy'));
}
async function newBlock() {
  bench.answers = [block];
  bench.quicks = [];
  await speak('It is a small flat block.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  await filledIn();
}

test('three sentences during one answer have a full request each, and each goes in as soon as it has ended', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await newBlock();
  const names = NAMES.slice(0, 4);
  const { gates, answers } = pegs(names);
  bench.answers = answersFor(answers);
  const requests = await say(names);
  assert.ok(requests.every((r) => !r.ended), 'all began before the first has ended');
  for (const [i, { prompt }] of requests.entries()) {
    assert.deepEqual(names.filter((name) => news(prompt).includes(sentence(name))), [names[i]]);
    for (const name of names.slice(0, i)) assert.ok(prompt.split('at this moment:')[1].includes(`- ${sentence(name)}`), `${names[i]} is told of the ${name}`);
  }

  gates.pin.open();
  await idsAre('body', 'pin');
  gates.knob.open();
  await idsAre('body', 'knob', 'pin');
  assert.ok(!requests[0].ended && !requests[1].ended, 'those before them are still being answered');
  gates.groove.open();
  await idsAre('body', 'groove', 'knob', 'pin');
  gates.post.open();
  await idsAre('body', ...names);
  await idle();
  assert.equal(bench.asked.filter((a) => names.some((name) => news(a.prompt).includes(sentence(name)))).length, 4, 'none was asked twice');
  for (const left of [4, 3, 2, 1]) {
    await undo();
    await count(left);
    assert.deepEqual(await ids(), ['body', ...names].slice(0, left));
  }
});

// While the first sketch of a new part is held back, so that all of them wait when it is in.
async function sayDuringSketch(...sentences) {
  await idle();
  await bench.page.click('#new');
  await count(0);
  const sketch = gate();
  const from = bench.asked.length;
  bench.answers.unshift([{ wait: sketch.opened }, ...block]);
  await speak('It is a small flat block.');
  for (const end = Date.now() + 9000; bench.asked.length === from; await wait(20)) assert.ok(Date.now() < end, 'no sketch was asked for');
  for (const words of sentences) await speak(words);
  await wait(400); // longer than it waits before asking about words
  assert.equal(bench.asked.length, from + 1, 'a first sketch is not asked about');
  sketch.open();
  return from + 1;
}

test('two sentences that wait for the first sketch get a full request each as soon as it is in', async () => {
  const names = NAMES.slice(0, 2);
  const { gates, answers } = pegs(names);
  bench.answers = answersFor(answers, 2);
  const from = await sayDuringSketch(...names.map(sentence));
  const requests = [await sent('groove', from), await sent('post', from)];
  assert.ok(requests.every((r) => !r.ended), 'side by side');
  for (const [i, { prompt }] of requests.entries()) assert.deepEqual(names.filter((name) => news(prompt).includes(sentence(name))), [names[i]]);
  gates.post.open();
  gates.groove.open();
  await idsAre('body', ...names);
  await filledIn();
  for (const left of [2, 1]) {
    await undo();
    await count(left);
    assert.deepEqual(await ids(), ['body', ...names].slice(0, left));
  }
});

test('two that belong together share one', async () => {
  const { gates, answers } = pegs(['groove']);
  bench.answers = answersFor(answers, 1);
  const from = await sayDuringSketch(sentence('groove'), 'It is 6 mm wide.');
  const { prompt } = await sent('groove', from);
  assert.ok(news(prompt).includes('It is 6 mm wide.'));
  gates.groove.open();
  await idsAre('body', 'groove');
  await filledIn();
  assert.equal(bench.asked.slice(from).filter((a) => news(a.prompt).includes('It is 6 mm wide.')).length, 1);
  await undo();
  await count(1);
});

test('sentences that fail side by side are tried again side by side, after a pause', async () => {
  await idle();
  const names = NAMES.slice(0, 2);
  const { gates, answers } = pegs(names);
  const good = { ...answers };
  const failing = gate();
  Object.assign(answers, Object.fromEntries(names.map((name) => [name, [{ wait: failing.opened }, new Error('gone')]])));
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  await say(names);
  failing.open();
  await until(() => /Trying again/.test(document.querySelector('#problem').textContent));
  await wait(1000);
  const asked = () => names.map((name) => bench.asked.slice(from).filter((a) => news(a.prompt).includes(sentence(name))).length);
  assert.deepEqual(asked(), [1, 1], 'not before the pause is over');
  Object.assign(answers, good);
  const again = bench.asked.length;
  const requests = [await sent('groove', again), await sent('post', again)];
  assert.ok(requests.every((r) => !r.ended), 'side by side');
  Object.values(gates).forEach((g) => g.open());
  await idsAre('body', ...names);
  await idle();
  assert.deepEqual(asked(), [2, 2]);
  for (const left of [2, 1]) {
    await undo();
    await count(left);
  }
});

test('six run at once, and the next goes out when one has ended', async () => {
  await idle();
  const { gates, answers } = pegs(NAMES.slice(0, 7));
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  await say(NAMES.slice(0, 6));
  await speak(sentence(NAMES[6]));
  await wait(800);
  assert.equal(bench.asked.length, from + 6);
  gates[NAMES[3]].open();
  await sent(NAMES[6], from);
  Object.values(gates).forEach((g) => g.open());
  await idsAre('body', ...NAMES.slice(0, 7));
  await idle();
  assert.equal(bench.asked.length, from + 7);
  for (let left = 7; left; left--) {
    await undo();
    await count(left);
  }
});

test('one that fails holds up no other, and its words are asked again', async () => {
  await idle();
  const names = NAMES.slice(0, 3);
  const { gates, answers } = pegs(names);
  const good = answers.post;
  answers.post = [new Error('gone')];
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  await say(names);
  await wait(300);
  answers.post = good;
  gates.knob.open();
  gates.groove.open();
  await idsAre('body', 'groove', 'knob');
  gates.post.open();
  await idsAre('body', 'groove', 'knob', 'post');
  await idle();
  assert.equal(bench.asked.slice(from).filter((a) => news(a.prompt).includes(sentence('post'))).length, 2);
  for (const left of [3, 2, 1]) {
    await undo();
    await count(left);
  }
});

const timesAsked = (name, from) => bench.asked.slice(from).filter((a) => news(a.prompt).includes(sentence(name)));
const failing = () => until(() => /Trying again/.test(document.querySelector('#problem').textContent));
async function undoEach(...left) {
  for (const n of left) {
    await undo();
    await count(n);
  }
}

test('when the first of three fails the others go in, and only its own words are tried again', async () => {
  await idle();
  const names = NAMES.slice(0, 3);
  const { gates, answers } = pegs(names);
  const good = answers.groove;
  answers.groove = [{ wait: gates.groove.opened }, new Error('gone')];
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  await say(names);
  gates.groove.open();
  await failing();
  answers.groove = good;
  gates.post.open();
  gates.knob.open();
  await idsAre('body', 'post', 'knob');
  await idsAre('body', 'post', 'knob', 'groove');
  await idle();
  const [failed, again, ...more] = timesAsked('groove', from);
  assert.equal(more.length, 0);
  assert.ok(again.at - failed.at >= 2900, 'the answers of the others do not cut the wait short');
  for (const name of ['post', 'knob']) assert.equal(timesAsked(name, from).length, 1);
  await undoEach(3, 2, 1);
});

test('two that fail wait once, and each has one further try of its own', async () => {
  await idle();
  const names = NAMES.slice(0, 3);
  const { gates, answers } = pegs(names);
  const good = { ...answers };
  answers.groove = [{ wait: gates.groove.opened }, new Error('gone')];
  answers.post = [new Error('gone')];
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  await say(names);
  gates.groove.open();
  await failing();
  const failed = Date.now();
  Object.assign(answers, good);
  gates.knob.open();
  gates.post.open();
  await idsAre('body', 'knob');
  await idsAre('body', 'knob', 'groove', 'post');
  await idle();
  const again = ['groove', 'post'].map((name) => {
    const asked = timesAsked(name, from);
    assert.equal(asked.length, 2);
    return asked[1];
  });
  assert.notEqual(again[0], again[1]);
  for (const { at } of again) assert.ok(at - failed > 2000 && at - failed < 7000, `${at - failed} ms, not the longer wait after a second failure`);
  await undoEach(3, 2, 1);
});

test('one that fails is tried again beside an answer that is still being written', async () => {
  await idle();
  const names = ['groove', 'post'];
  const { gates, answers } = pegs(names);
  const good = answers.groove;
  answers.groove = [{ wait: gates.groove.opened }, peg('groove', -28), new Error('gone')];
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  const [, post] = await say(names);
  gates.groove.open();
  await failing();
  await idsAre('body');
  answers.groove = good;
  for (const end = Date.now() + 9000; timesAsked('groove', from).length < 2; await wait(20)) assert.ok(Date.now() < end, 'no further try');
  assert.equal(post.ended, null);
  gates.post.open();
  await idsAre('body', 'post', 'groove');
  await idle();
  await undoEach(2, 1);
});

const partNow = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
const width = (value) => ({ param: 'w', label: 'Width', value, unit: 'mm', source: 'said' });
const widthIs = (value) => until((v) => JSON.parse(localStorage.getItem('talk-cad')).part.params.w?.value === v, value);
const jointFor = (id, more) => ({ joint: { id, group: 'lid', axis: 'X', at: [0, 0, 10], min: 0, max: 90, now: 0, ...more } });

test('of two sentences about one size the later one decides, whichever ends first, and each undo takes back one', async () => {
  for (const laterFirst of [true, false]) {
    await idle();
    const { gates, answers } = pegs(['groove', 'post']);
    answers.groove.push(width(50));
    answers.post.push(width(60));
    bench.answers = answersFor(answers);
    const [first] = await say(['groove', 'post']);
    if (laterFirst) {
      gates.post.open();
      await idsAre('body', 'post');
      assert.equal(first.ended, null);
      gates.groove.open();
    } else {
      gates.groove.open();
      await idsAre('body', 'groove');
      await widthIs(50);
      gates.post.open();
    }
    await idsAre('body', 'groove', 'post');
    await widthIs(60);
    await idle();
    await undo();
    await idsAre('body', 'groove');
    await widthIs(50);
    await undoEach(1);
  }
});

// Holds each of the lines back until its gate opens.
const lineByLine = (...lines) => {
  const gates = lines.map(() => gate());
  return { gates, answer: lines.flatMap((line, i) => [{ wait: gates[i].opened }, line]) };
};
const timesSaid = (text) => bench.page.evaluate((t) => JSON.parse(localStorage.getItem('talk-cad')).talk.filter((line) => line.text === t).length, text);

// The steps on show: a line of the first answer is not saved before that has ended.
const shows = (...want) => until((w) => JSON.stringify([...document.querySelectorAll('#steps li')].map((li) => li.dataset.step)) === JSON.stringify(w), want);

test('the lines of two answers go in as they come, each into the undo step of its own sentence', async () => {
  await idle();
  const first = lineByLine(peg('groove', -28), width(50), peg('rib', -20));
  const second = lineByLine({ say: 'Two posts.' }, width(60), peg('post', 0), peg('stud', 8), peg('boss', 16));
  bench.answers = answersFor({ groove: first.answer, post: second.answer });
  const from = bench.asked.length;
  const requests = await say(['groove', 'post']);
  second.gates[0].open();
  second.gates[1].open();
  second.gates[2].open();
  await shows('body', 'post');
  assert.ok(requests.every((r) => !r.ended), 'both are still being written');
  first.gates[0].open();
  await shows('body', 'groove', 'post');
  await widthIs(60);
  second.gates[3].open();
  await shows('body', 'groove', 'post', 'stud');
  first.gates[1].open();
  first.gates[2].open();
  await shows('body', 'groove', 'rib', 'post', 'stud');
  await widthIs(60);
  await over(requests[0]);
  await wait(300);
  assert.equal(requests[1].ended, null, 'the second goes on as the turn');
  second.gates[4].open();
  await shows('body', 'groove', 'rib', 'post', 'stud', 'boss');
  await idle();
  assert.equal(await timesSaid('Two posts.'), 1);
  for (const name of ['groove', 'post']) assert.equal(timesAsked(name, from).length, 1);
  assert.ok(!bench.asked.slice(from).some((a) => a.prompt.includes('could not build some of what you just sent')), 'nothing is left to repair'); // the page may ask about the camera by itself
  await undo();
  await shows('body', 'groove', 'rib');
  await widthIs(50);
  await undoEach(1);
});

test('a later answer that breaks off after its first line leaves nothing behind, and the others stay', async () => {
  await idle();
  const { gates, answers } = pegs(['groove', 'knob']);
  const good = [peg('post', 0)];
  const broken = lineByLine(peg('post', 0), new Error('gone'));
  bench.answers = answersFor(Object.assign(answers, { post: broken.answer }));
  const from = bench.asked.length;
  const [first] = await say(['groove', 'post', 'knob']);
  gates.knob.open();
  await shows('body', 'knob');
  broken.gates[0].open();
  await shows('body', 'post', 'knob');
  answers.post = good;
  broken.gates[1].open();
  await shows('body', 'knob');
  assert.equal(first.ended, null);
  gates.groove.open();
  await shows('body', 'groove', 'knob', 'post');
  await idle();
  assert.equal(timesAsked('post', from).length, 2);
  await undoEach(3, 2, 1);
});

test('an undo during two answers takes back only the later one, which is half in, and the first still goes in', async () => {
  await idle();
  const first = lineByLine(peg('groove', -28));
  const second = lineByLine(peg('post', 0), peg('stud', 8));
  bench.answers = answersFor({ groove: first.answer, post: second.answer });
  const from = bench.asked.length;
  const requests = await say(['groove', 'post']);
  second.gates[0].open();
  await shows('body', 'post');
  await undo();
  await shows('body');
  await bench.page.click('#redo:enabled', { trial: true });
  second.gates[1].open();
  await wait(500);
  await shows('body');
  assert.equal(requests[0].ended, null, 'the first is still being answered');
  first.gates[0].open();
  await shows('body', 'groove');
  await idle();
  assert.equal(await bench.page.locator('#redo').isDisabled(), true, 'the model has changed since');
  assert.equal(timesAsked('post', from).length, 1, 'it is not asked again');
  await undoEach(1);
  bench.answers = answersFor({ knob: [{ say: 'Plain.' }] });
  await speak(sentence('knob'));
  assert.match((await sent('knob', from)).prompt, /I took back the last (2 changes|change) \([^\n]*post/i);
});

test('a size that gave way to the later sentence holds again once that is taken back', async () => {
  await idle();
  const first = lineByLine(peg('groove', -28), width(50), peg('rib', -20));
  const second = lineByLine(width(60), peg('post', 0));
  bench.answers = answersFor({ groove: first.answer, post: second.answer });
  await say(['groove', 'post']);
  second.gates[0].open();
  await widthIs(60);
  first.gates[0].open();
  first.gates[1].open();
  await shows('body', 'groove');
  await wait(300);
  await widthIs(60);
  await undo();
  await widthIs(50);
  await shows('body', 'groove');
  first.gates[2].open();
  await shows('body', 'groove', 'rib');
  await idle();
  await widthIs(50);
  await undoEach(1);
});

test('two undos take back two of three sentences, one waiting and one in already, and Redo brings back what was in', async () => {
  await idle();
  const names = ['groove', 'post', 'knob'];
  const { gates, answers } = pegs(names);
  bench.answers = answersFor(answers);
  const [first] = await say(names);
  gates.post.open();
  await shows('body', 'post');
  await speak('Undo the last two changes');
  await shows('body');
  gates.knob.open();
  await wait(500);
  await shows('body');
  assert.equal(first.ended, null);
  await bench.page.click('#redo');
  await shows('body', 'post');
  await idle();
  await undoEach(1);
});

test('a later answer that had ended leaves no question once it is taken back, and its words are not told as just said', async () => {
  await idle();
  const { gates, answers } = pegs(['groove', 'post']);
  answers.post.push({ ask: 'How tall is the post?' });
  bench.answers = answersFor({ ...answers, knob: [{ say: 'Plain.' }] });
  const from = bench.asked.length;
  const [, second] = await say(['groove', 'post']);
  gates.post.open();
  await shows('body', 'post');
  await over(second);
  await wait(100); // until the page has all of it
  await undo();
  await shows('body');
  await wait(100);
  const question = () => bench.page.locator('#ask-text').textContent();
  assert.notEqual(await question(), 'How tall is the post?');
  await speak(sentence('knob')); // soon after, and before the groove is in, or it could not finish the sentence before it
  const { prompt } = await sent('knob', from);
  const justSaid = prompt.split('They had just said this and nothing was changed for it')[1]?.split(/^NEW words/m)[0] ?? '';
  assert.ok(!justSaid.includes(sentence('post')), justSaid);
  gates.groove.open();
  await shows('body', 'groove');
  await idle();
  assert.notEqual(await question(), 'How tall is the post?');
  await idle();
  await undoEach(1);
});

test('an undo takes back a change by hand above a later answer first, and both answers go on', async () => {
  await idle();
  const { gates, answers } = pegs(['groove']);
  const second = lineByLine(peg('post', 0), peg('stud', 8));
  bench.answers = answersFor({ ...answers, post: second.answer });
  await say(['groove', 'post']);
  second.gates[0].open();
  await shows('body', 'post');
  await bench.page.fill('#part-name', 'My block');
  await bench.page.press('#part-name', 'Enter');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.name === 'My block');
  await undo();
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.name !== 'My block');
  second.gates[1].open();
  await shows('body', 'post', 'stud');
  await undo();
  await shows('body');
  gates.groove.open();
  await shows('body', 'groove');
  await idle();
  await undoEach(1);
});

test('a stand-in stays until the later answer has ended, also when that gets the turn half way, and leaves no undo step', async () => {
  for (const turnFirst of [false, true]) {
    await idle();
    const { gates, answers } = pegs(['groove']);
    const second = lineByLine(peg('post', 0), { say: 'That is all.' });
    const idIn = (prompt) => /The id of a new step is "(\w+)"/.exec(prompt)[1];
    bench.quicks = [[{ say: 'It comes.' }], (prompt) => [peg(idIn(prompt), 9)]];
    bench.answers = answersFor({ ...answers, post: second.answer });
    const [first] = await say(['groove', 'post']);
    await count(2);
    const standIn = await bench.page.locator('#steps li').nth(1).getAttribute('data-step');
    second.gates[0].open();
    await shows('body', 'post', standIn);
    if (turnFirst) {
      gates.groove.open();
      await over(first);
      await shows('body', 'groove', 'post', standIn);
      second.gates[1].open();
    } else {
      second.gates[1].open();
      await shows('body', 'post');
      gates.groove.open();
    }
    await shows('body', 'groove', 'post');
    await idle();
    await undo();
    await shows('body', 'groove');
    await undoEach(1);
  }
  bench.quicks = [];
});

test('a later answer that uses what an earlier one adds is complete once that is in', async () => {
  await idle();
  const { gates, answers } = pegs(['groove', 'post']);
  const lid = { feature: { ...peg('lid', 0).feature, at: [0, 0, 10], group: 'lid' } };
  answers.groove.push(lid);
  answers.post.push(jointFor('lid_hinge'));
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  await say(['groove', 'post']);
  gates.post.open();
  await idsAre('body', 'post');
  gates.groove.open();
  await idsAre('body', 'groove', 'lid', 'post');
  await idle();
  assert.deepEqual((await partNow()).joints.map((j) => j.id), ['lid_hinge']);
  assert.equal(bench.asked.length, from + 2, 'nothing is left to repair');
  await undoEach(3, 1);
});

test('the stand-in of a sentence goes once its answer is in, and those of the others stay', async () => {
  await idle();
  const names = NAMES.slice(0, 3);
  const { gates, answers } = pegs(names);
  const idIn = (prompt) => /The id of a new step is "(\w+)"/.exec(prompt)[1];
  bench.quicks = [[{ say: 'It comes.' }], (prompt) => [peg(idIn(prompt), 0)], (prompt) => [peg(idIn(prompt), 9)]];
  bench.answers = answersFor(answers);
  await say(names);
  await count(3);
  const post = await bench.page.locator('#steps li').nth(1).getAttribute('data-step');
  gates.knob.open();
  await idsAre('body', 'knob', post);
  gates.post.open();
  await idsAre('body', 'post', 'knob');
  gates.groove.open();
  await idsAre('body', ...names);
  await idle();
  await undoEach(3, 2, 1);
});

test('when the first fails after a later one is in, that stays, and the first is tried again', async () => {
  await idle();
  const { gates, answers } = pegs(['groove', 'post']);
  const good = answers.groove;
  answers.groove = [{ wait: gates.groove.opened }, peg('groove', -28), new Error('gone')];
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  await say(['groove', 'post']);
  gates.post.open();
  await idsAre('body', 'post');
  answers.groove = good;
  gates.groove.open();
  await failing();
  await idsAre('body', 'post');
  await idsAre('body', 'post', 'groove');
  await idle();
  assert.equal(timesAsked('groove', from).length, 2);
  assert.equal(timesAsked('post', from).length, 1);
  await undoEach(2, 1);
});

test('once they have turned a piece of the later answer by hand, the first goes in all the same, but leaves the size of the later one', async () => {
  await idle();
  const { gates, answers } = pegs(['groove', 'post']);
  answers.groove.push(width(50));
  answers.post.push(width(60), { feature: { ...peg('lid', 0).feature, at: [0, 0, 10], group: 'lid' } }, jointFor('lid_hinge'));
  bench.answers = answersFor(answers);
  await say(['groove', 'post']);
  gates.post.open();
  await idsAre('body', 'post', 'lid');
  await until(() => document.querySelector('#joints [type=range]'));
  await bench.page.locator('#joints [type=range]').evaluate((input) => {
    input.value = 40;
    for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }));
  });
  gates.groove.open();
  await idsAre('body', 'post', 'lid', 'groove');
  await idle();
  const { params, joints } = await partNow();
  assert.equal(params.w.value, 60);
  assert.equal(joints[0].now, 40);
  await bench.page.click('#new');
  await count(0);
  await newBlock();
});

const turnTo = (value) => bench.page.locator('#joints [type=range]').evaluate((input, to) => {
  input.value = to;
  for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }));
}, value);
// What a change by hand and the two answers are about: the width, how far the lid is open and the steps.
const stateNow = async () => {
  const { params, joints, features } = await partNow();
  return [params.w.value, joints[0].now, features.map((f) => f.id).slice(2).join(' ')];
};
async function hingedBlock() {
  await bench.page.click('#new');
  await count(0);
  bench.answers = [[width(77), { feature: { ...block[1].feature, shape: { kind: 'rect', w: 'w', h: 20 } } }, { feature: { ...peg('lid', 0).feature, at: [0, 0, 10], group: 'lid' } }, jointFor('lid_hinge')]];
  bench.quicks = [];
  await speak('It is a small flat block with a lid.');
  await idsAre('body', 'lid');
  await until(() => document.querySelector('#joints [type=range]'));
  await filledIn();
}
async function undoShows(...states) {
  for (const state of states) {
    await undo();
    await idsAre('body', 'lid', ...state[2].split(' ').filter(Boolean));
    assert.deepEqual(await stateNow(), state);
  }
}

test('what they set by hand above a later answer stays when the first one comes, and each undo takes back one', async () => {
  for (const [later, late] of [[[]], [[width(60)]], [[width(60)], true]]) { // `late`: that line comes after what they set by hand
    await hingedBlock();
    const { gates, answers } = pegs(['groove', 'post']);
    const rest = gate();
    if (!late) rest.open();
    answers.groove.push(width(50), jointFor('lid_hinge', { now: 30, max: 80 }));
    answers.post.push({ wait: rest.opened }, ...later);
    bench.answers = answersFor(answers);
    const [, post] = await say(['groove', 'post']);
    gates.post.open();
    await idsAre('body', 'lid', 'post');
    if (!late) await widthIs(later.length ? 60 : 77); // its lines go in one by one, and this is the last
    await bench.page.fill('#size-w', '70');
    await bench.page.press('#size-w', 'Enter');
    await widthIs(70);
    await turnTo(40);
    await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints[0].now === 40);
    rest.open();
    await over(post);
    await wait(100); // it changes nothing on screen, as the size set by hand stays
    gates.groove.open();
    await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.some((f) => f.id === 'groove'));
    await idle();
    const { joints } = await partNow();
    const [size, open, steps] = await stateNow();
    assert.deepEqual([size, open, steps.split(' ').sort(), joints[0].max], [70, 40, ['groove', 'post'], 80]);
    const both = later.length ? 60 : 50;
    await undoShows([70, 30, steps], [both, 30, steps], [50, 30, 'groove'], [77, 0, '']);
  }
});

test('a step of the later answer that they removed stays away when the first one sends it too', async () => {
  await hingedBlock();
  const { gates, answers } = pegs(['groove', 'post']);
  answers.groove.push(peg('extra', 20));
  answers.post.push(peg('extra', 12));
  bench.answers = answersFor(answers);
  await say(['groove', 'post']);
  gates.post.open();
  await idsAre('body', 'lid', 'post', 'extra');
  await bench.page.locator('#steps-box').evaluate((d) => (d.open = true));
  await bench.page.locator('#steps li[data-step="extra"]').getByRole('button', { name: 'Remove', exact: true }).click();
  await idsAre('body', 'lid', 'post');
  gates.groove.open();
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.some((f) => f.id === 'groove'));
  await idle();
  assert.deepEqual((await ids()).sort(), ['body', 'groove', 'lid', 'post']);
  await undo();
  await count(5);
  const extra = async () => (await partNow()).features.find((f) => f.id === 'extra')?.at[0];
  assert.equal(await extra(), 12, 'as the later sentence had it');
  await undo();
  await idsAre('body', 'lid', 'groove', 'extra');
  assert.equal(await extra(), 20, 'as the first one had it');
  await undo();
  await idsAre('body', 'lid');
  await bench.page.click('#new');
  await count(0);
  await newBlock();
});

const flat = (id, x) => ({ feature: { ...peg(id, x).feature, depth: 0 } });
const repairsSince = (from) => bench.asked.slice(from).filter((a) => /could not build/.test(a.prompt));
const faultsIn = (prompt) => [...prompt.matchAll(/^error in "(\w+)"/gm)].map(([, id]) => id);
const depthOf = async (id) => (await partNow()).features.find((f) => f.id === id).depth;

test('the repair of an earlier sentence leaves alone what a later one has made', async () => {
  // Its first answer is late, or it failed and is tried again once the later one is done.
  for (const again of [false, true]) {
    await idle();
    const { gates, answers } = pegs(['groove', 'post']);
    const broken = [flat('groove', -28)];
    const mends = [peg('groove', -28), { feature: { ...peg('post', 20).feature, depth: 9 } }, width(50)];
    answers.groove = [{ wait: gates.groove.opened }, ...(again ? [new Error('gone')] : broken)];
    answers.post.push(width(60));
    const byWords = answersFor(answers, 1)[0];
    bench.answers = Array(4).fill((prompt) => (/could not build/.test(prompt) ? mends : byWords(prompt)));
    const from = bench.asked.length;
    await say(['groove', 'post']);
    if (again) {
      gates.groove.open();
      await failing();
      answers.groove = broken;
    }
    gates.post.open();
    await idsAre('body', 'post');
    gates.groove.open();
    await idsAre('body', ...(again ? ['post', 'groove'] : ['groove', 'post']));
    await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.find((f) => f.id === 'groove').depth === 6);
    await idle();
    const repairs = repairsSince(from);
    assert.equal(repairs.length, 1);
    assert.deepEqual(faultsIn(repairs[0].prompt), ['groove']);
    assert.equal(await depthOf('post'), 6);
    assert.equal((await partNow()).params.w.value, 60);
    await undo();
    await idsAre('body', 'groove');
    assert.equal(await depthOf('groove'), 6, 'mended in the undo step too');
    await undo();
    await idsAre('body');
  }
});

test('a step of the later sentence that cannot be built is repaired in its own turn', async () => {
  await idle();
  const { gates, answers } = pegs(['groove', 'post']);
  answers.groove = [{ wait: gates.groove.opened }, flat('groove', -28)];
  answers.post = [{ wait: gates.post.opened }, flat('post', 0)];
  const byWords = answersFor(answers, 1)[0];
  const mends = [[peg('groove', -28)], [peg('post', 0)]];
  bench.answers = Array(4).fill((prompt) => (/could not build/.test(prompt) ? mends.shift() : byWords(prompt)));
  const from = bench.asked.length;
  await say(['groove', 'post']);
  gates.post.open();
  await idsAre('body', 'post');
  gates.groove.open();
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.filter((f) => f.depth === 6).length === 2);
  await idle();
  assert.deepEqual(repairsSince(from).map(({ prompt }) => faultsIn(prompt)), [['groove'], ['post']]);
  await undo();
  await idsAre('body', 'groove');
  assert.equal(await depthOf('groove'), 6);
  await undo();
  await idsAre('body');
});

test('a sentence that is tried again leaves the size a later one has set, and Undo and Redo go by the order they were said in', async () => {
  await idle();
  const names = NAMES.slice(0, 2);
  const { gates, answers } = pegs(names);
  answers.groove = [{ wait: gates.groove.opened }, new Error('gone')];
  answers.post = [{ wait: gates.post.opened }, width(60), peg('post', 0)];
  bench.answers = answersFor(answers);
  await say(names);
  gates.groove.open();
  await failing();
  answers.groove = [width(50), peg('groove', -28)];
  gates.post.open();
  await idsAre('body', 'post');
  await idsAre('body', 'post', 'groove');
  await idle();
  assert.equal((await partNow()).params.w.value, 60);
  await undo();
  await idsAre('body', 'groove');
  await widthIs(50);
  await undo();
  await idsAre('body');
  await bench.page.click('#redo');
  await idsAre('body', 'groove');
  await widthIs(50);
  await bench.page.click('#redo');
  await idsAre('body', 'post', 'groove');
  await widthIs(60);
  bench.answers = answersFor({ knob: [width(45)] });
  await speak(sentence('knob'));
  await widthIs(45);
  await idle();
  await undo();
  await widthIs(60);
  await undoEach(2, 1);
});

test('two answers that come in the other order are undone last sentence first, and Redo brings both back', async () => {
  await idle();
  const { gates, answers } = pegs(['groove', 'post']);
  bench.answers = answersFor(answers);
  await say(['groove', 'post']);
  gates.post.open();
  await idsAre('body', 'post');
  gates.groove.open();
  await idsAre('body', 'groove', 'post');
  await idle();
  await undo();
  await idsAre('body', 'groove');
  await undo();
  await idsAre('body');
  await bench.page.click('#redo');
  await idsAre('body', 'groove');
  await bench.page.click('#redo');
  await idsAre('body', 'groove', 'post');
  await undoEach(2, 1);
});

test('what a failed answer had changed holds back no earlier sentence', async () => {
  await idle();
  const names = NAMES.slice(0, 3);
  const { gates, answers } = pegs(names);
  answers.groove = [{ wait: gates.groove.opened }, new Error('gone')];
  answers.post = [width(60), new Error('gone')];
  bench.answers = answersFor(answers);
  await say(names);
  gates.groove.open();
  await failing();
  answers.groove = [width(50), peg('groove', -28)];
  answers.post = [peg('post', 0)];
  gates.knob.open();
  await idsAre('body', 'knob', 'groove', 'post');
  await idle();
  assert.equal((await partNow()).params.w.value, 50);
  await undoEach(3, 2, 1);
});

test('of two joints for one piece the one of the later sentence stays, whichever comes first', async () => {
  const lid = { feature: { ...peg('lid', 0).feature, group: 'lid' } };
  const names = NAMES.slice(0, 2);
  const jointsAfter = async (early, late, ...want) => {
    await idle();
    bench.answers = [[lid]];
    await speak('It has a lid on it.');
    await idsAre('body', 'lid');
    await idle();
    const { gates, answers } = pegs(names);
    const [first, second] = [early(gates), late(gates)];
    answers.groove = first.failing;
    answers.post = second.failing;
    bench.answers = answersFor(answers);
    await say(names);
    gates.groove.open();
    await failing();
    Object.assign(answers, { groove: first.answer, post: second.answer });
    gates.post.open();
    await idsAre('body', 'lid', ...want);
    await idle();
    const { joints } = await partNow();
    for (let left = 3; left; left--) await undoEach(left);
    return joints.map(({ id, max }) => [id, max]);
  };
  const fails = (gates) => [{ wait: gates.groove.opened }, new Error('gone')];
  const early = (gates) => ({ failing: fails(gates), answer: [jointFor('lid_hinge'), peg('groove', -28)] });
  const inTime = (gates) => ({ failing: [{ wait: gates.post.opened }, jointFor('lid_turn', { max: 110 }), peg('post', 8)] });
  const again = (more) => () => ({ failing: [new Error('gone')], answer: [jointFor('lid_turn', { max: 110, ...more }), peg('post', 8)] });

  assert.deepEqual(await jointsAfter(early, inTime, 'post', 'groove'), [['lid_turn', 110]], 'the later one was in already');
  assert.deepEqual(await jointsAfter(early, again(), 'groove', 'post'), [['lid_turn', 110]], 'the earlier one makes room');
  assert.deepEqual(await jointsAfter(early, again({ axis: 'Q' }), 'groove', 'post'), [['lid_hinge', 90]], 'not for one that is no good');
});

test('three that wait while Claude is signed out all go in once it works again', async () => {
  await idle();
  const names = NAMES.slice(0, 3);
  const { gates, answers } = pegs(names);
  const good = { ...answers };
  for (const name of names) answers[name] = [{ wait: gates[name].opened }, Object.assign(new Error('401 OAuth session expired'), { code: 'signed_out' })];
  bench.answers = answersFor(answers);
  await say(names);
  Object.values(gates).forEach((g) => g.open());
  await until(() => /signed out/.test(document.querySelector('#problem').textContent));
  await idle();
  Object.assign(answers, good);
  const from = bench.asked.length;
  await bench.page.click('#retry');
  await idsAre('body', ...names);
  await idle();
  for (const name of names) assert.equal(timesAsked(name, from).length, 1);
  assert.equal(await bench.page.locator('#problem').isVisible(), false);
  await undoEach(3, 2, 1);
});

test('after a refusal the later sentences are asked anew', async () => {
  await idle();
  const { gates, answers } = pegs(['groove', 'post']);
  answers.groove = [{ wait: gates.groove.opened }, { stop: 'That I will not model.' }];
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  const [, first] = await say(['groove', 'post']);
  gates.post.open();
  await over(first);
  await idsAre('body', 'post');
  gates.groove.open();
  await sent('post', from + 2);
  await idsAre('body', 'post');
  await idle();
  assert.equal(bench.asked.slice(from).filter((a) => news(a.prompt).includes(sentence('post'))).length, 2);
  await undo();
  await count(1);
});

const HALF = 'There is a round hole in the';
const REST = 'left side of the block.';
const asksOf = (text, from) => bench.asked.slice(from).filter((a) => news(a.prompt).includes(text));
async function askedOf(text, from) {
  for (const end = Date.now() + 9000; !asksOf(text, from).length; await wait(20)) assert.ok(Date.now() < end, `no full request for "${text}"`);
  return asksOf(text, from)[0];
}

test('the other half of a sentence that was sent already joins it in one request', async () => {
  await idle();
  const { gates, answers } = pegs(['groove']);
  const both = gate();
  const idIn = (prompt) => /The id of a new step is "(\w+)"/.exec(prompt)[1];
  bench.quicks = [[{ say: 'It comes.' }], (prompt) => [peg(idIn(prompt), 0)]];
  bench.answers = [answers.groove, [{ wait: both.opened }], [{ wait: both.opened }, { say: 'A hole.' }, peg('hole', 9)]];
  const from = bench.asked.length;
  const [first] = await say(['groove']);
  await speak(HALF);
  const half = await askedOf(HALF, from);
  await count(2); // its stand-in
  await speak(REST);
  const whole = await askedOf(REST, from);
  await over(half);
  assert.ok(news(whole.prompt).includes(HALF), 'both halves are new words');
  assert.ok(!whole.ended && !first.ended);
  gates.groove.open();
  both.open();
  await idsAre('body', 'groove', 'hole');
  await idle();
  assert.equal(bench.asked.length, from + 3);
  await undo();
  await idsAre('body', 'groove');
  await undo();
  await idsAre('body');
});

test('once the answer to the first half has begun, the second is told of it', async () => {
  await idle();
  const { gates, answers } = pegs(['groove']);
  const rest = gate();
  bench.quicks = [];
  bench.answers = [answers.groove, [{ say: 'A hole.' }, { wait: rest.opened }], [{ wait: rest.opened }, peg('hole', 9)]];
  const from = bench.asked.length;
  await say(['groove']);
  await speak(HALF);
  const half = await askedOf(HALF, from);
  await wait(300);
  await speak(REST);
  const second = await askedOf(REST, from);
  assert.ok(!half.ended, 'it goes on');
  assert.ok(!news(second.prompt).includes(HALF));
  assert.match(second.prompt, new RegExp(`read them together:\\n${HALF}\\n`));
  gates.groove.open();
  rest.open();
  await idsAre('body', 'groove', 'hole');
  await idle();
  await undo();
  await undo();
  await idsAre('body');
});

test('stand-ins that they changed the part above by hand still make way for the full answers', async () => {
  await idle();
  const names = ['groove', 'post', 'knob'];
  const { gates, answers } = pegs(names);
  const idIn = (prompt) => /The id of a new step is "(\w+)"/.exec(prompt)[1];
  bench.quicks = [[{ say: 'It comes.' }], (prompt) => [peg(idIn(prompt), 0)], (prompt) => [peg(idIn(prompt), 9)]];
  bench.answers = answersFor(answers);
  await say(names);
  await count(3);
  await bench.page.locator('#steps-box').evaluate((d) => (d.open = true));
  await bench.page.locator('#steps li[data-step="body"]').getByRole('button', { name: 'Hide', exact: true }).click();
  Object.values(gates).forEach((g) => g.open());
  await idsAre('body', ...names);
  await idle();
  assert.deepEqual(await ids(), ['body', ...names]);
  await bench.page.locator('#steps li[data-step="body"]').getByRole('button', { name: 'Show', exact: true }).click();
});

// Whatever the answers say after that changes nothing.
async function nothingLeft(requests, gates) {
  for (const request of requests) await over(request);
  const [left, asked] = [await ids(), bench.asked.length];
  Object.values(gates).forEach((g) => g.open());
  await wait(800);
  assert.deepEqual(await ids(), left);
  assert.equal(bench.asked.length, asked);
  return left;
}

test('a new part stops them all', async () => {
  await idle();
  const names = NAMES.slice(0, 3);
  const { gates, answers } = pegs(names);
  bench.answers = answersFor(answers);
  const requests = await say(names);
  await bench.page.click('#new');
  assert.deepEqual(await nothingLeft(requests, gates), []);
});

async function startAgain() {
  const again = bench.page.getByRole('button', { name: 'All recordings' });
  if (await again.count()) await again.click();
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
}

test('a new part clears an answer that is in already too, and Stop pressed twice keeps it', async () => {
  for (const how of ['new', 'stop']) {
    await newBlock();
    const { gates, answers } = pegs(['groove', 'post']);
    bench.answers = answersFor(answers);
    const requests = await say(['groove', 'post']);
    gates.post.open();
    await idsAre('body', 'post');
    if (how === 'new') await bench.page.click('#new');
    else {
      await bench.page.click('#stop-recording');
      await until(() => /Finishing the model/.test(document.querySelector('#stop-recording').innerText));
      await bench.page.click('#stop-recording');
    }
    assert.deepEqual(await nothingLeft(requests, gates), how === 'new' ? [] : ['body', 'post']);
  }
  await startAgain();
});

test('Stop pressed twice stops them all', async () => {
  await newBlock();
  const names = NAMES.slice(0, 3);
  const { gates, answers } = pegs(names);
  bench.answers = answersFor(answers);
  const requests = await say(names);
  await bench.page.click('#stop-recording');
  await until(() => /Finishing the model/.test(document.querySelector('#stop-recording').innerText));
  assert.ok(requests.every((r) => !r.ended), 'the first press lets them finish');
  await bench.page.click('#stop-recording');
  assert.deepEqual(await nothingLeft(requests, gates), ['body']);
  assert.deepEqual(bench.errors.filter((e) => !/502|INCOMPLETE_CHUNKED/.test(e)), []);
});

const HOME = process.env.TALK_CAD_RECORDINGS;
const savedIds = () => JSON.parse(readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'project.json'), 'utf8')).part.features.map((f) => f.id);
const saved = () => until(() => /Watch it back/.test(document.querySelector('#record').textContent));
async function askedTwice(name, from) {
  for (const end = Date.now() + 9000; timesAsked(name, from).length < 2; await wait(20)) assert.ok(Date.now() < end, `no further try for the ${name}`);
}
// Presses Stop while three sentences are being answered, of which those in `failed` fail once their gate opens.
async function stopDuring(names, failed) {
  await startAgain();
  await newBlock();
  const { gates, answers } = pegs(names);
  const good = { ...answers };
  for (const name of failed) answers[name] = [{ wait: gates[name].opened }, new Error('gone')];
  bench.answers = answersFor(answers);
  const from = bench.asked.length;
  const requests = await say(names);
  await bench.page.click('#stop-recording');
  await until(() => /Finishing the model/.test(document.querySelector('#stop-recording').innerText));
  assert.ok(requests.every((r) => !r.ended));
  return { gates, answers, good, from, requests, quick: bench.quick.length };
}

test('Stop waits for all three, and one that failed is tried again beside the others', async () => {
  const names = NAMES.slice(0, 3);
  const { gates, answers, good, from, requests, quick } = await stopDuring(names, ['groove']);
  Object.assign(answers, good);
  gates.groove.open();
  gates.post.open();
  await askedTwice('groove', from);
  assert.equal(requests[2].ended, null, 'the last is still being answered');
  gates.knob.open();
  await saved();
  assert.deepEqual(savedIds().sort(), ['body', ...names].sort());
  assert.equal(timesAsked('groove', from).length, 2);
  for (const name of ['post', 'knob']) assert.equal(timesAsked(name, from).length, 1);
  assert.equal(bench.quick.length, quick, 'no stand-in is asked for after Stop');
});

test('two that fail after Stop are both tried again after one wait', async () => {
  const names = NAMES.slice(0, 3);
  const { gates, answers, good, from, quick } = await stopDuring(names, ['groove', 'post']);
  Object.assign(answers, good);
  gates.groove.open();
  gates.post.open();
  gates.knob.open();
  await saved();
  assert.deepEqual(savedIds().sort(), ['body', ...names].sort());
  const again = ['groove', 'post'].map((name) => {
    const asked = timesAsked(name, from);
    assert.equal(asked.length, 2);
    return asked[1];
  });
  assert.notEqual(again[0], again[1], 'each has a try of its own');
  assert.ok(Math.abs(again[0].at - again[1].at) < 2000, 'one wait for both');
  assert.equal(bench.quick.length, quick);
});

test('one that fails again after Stop is given up, and the others are saved', async () => {
  const names = NAMES.slice(0, 3);
  const { gates, from } = await stopDuring(names, ['groove']);
  gates.groove.open();
  await askedTwice('groove', from);
  gates.post.open();
  gates.knob.open();
  await saved();
  assert.deepEqual(savedIds(), ['body', 'post', 'knob']);
  assert.equal(timesAsked('groove', from).length, 2);
  assert.match(await bench.page.locator('#problem').innerText(), /Claude/);
  assert.equal(await bench.page.locator('#retry').isVisible(), true);
});
