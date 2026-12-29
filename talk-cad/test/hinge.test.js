// A part with a hinge opens and closes: by slider, by key and by voice.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyLine, emptyPart } from '../src/model.js';
import { loadKernel } from './load-kernel.js';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage();
const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const lid = { id: 'top_lid', group: 'arm', axis: '-Y', at: [-20, 0, 5], min: 0, max: 90, now: 0 };
const slider = () => bench.page.getByLabel('top lid', { exact: true });
const CLOSED = ['40 mm', '20 mm', '9 mm'];
const OPEN = ['44 mm', '20 mm', '35 mm'];
const wordsSent = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const undo = () => bench.page.click('#undo');
// What the page answered to the last sentence. A look that ends just after it may already have put its own words on the line.
const answered = (want) => until((w) => {
  const rows = [...document.querySelectorAll('#log li')];
  return rows.slice(rows.findLastIndex((row) => row.className === 'you') + 1).some((row) => row.textContent === w);
}, want);

const drag = (...stops) => dragOn(slider(), ...stops);
async function dragOn(input, ...stops) {
  const { x, y, width, height } = await input.boundingBox();
  // The middle of the handle runs from 8 px inside one end to 8 px inside the other.
  const at = (k) => [x + 8 + k * (width - 16), y + height / 2];
  await bench.page.mouse.move(...at((await input.inputValue()) / (await input.getAttribute('max'))));
  await bench.page.mouse.down();
  for (const k of stops) await bench.page.mouse.move(...at(k));
}

test('a part without joints has no slider, and "open it" goes to Claude', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await bench.page.locator('#joints').isVisible(), false);
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[{ say: 'A base.' }, block('base', 40, 20, 5)]];
  await speak('It is a flat base.');
  await dimsAre('40 mm', '20 mm', '5 mm');
  await idle();
  assert.equal(await bench.page.locator('#joints').isVisible(), false);
  const from = wordsSent();
  bench.answers = [[{ say: 'An arm on a hinge.' }, block('top', 30, 10, 4, { group: 'arm', at: [-5, 0, 5] }), { joint: lid }]];
  await speak('Open it.');
  await dimsAre(...CLOSED);
  assert.equal(wordsSent(), from + 1);
  await slider().waitFor();
  await idle();
});

test('dragging the slider turns the model live, without moving the view, as one undo step', async () => {
  // Where the depth label sits: the same box is drawn elsewhere once the view is framed again.
  const place = () => bench.page.evaluate(() => document.querySelectorAll('.dim')[1].style.transform);
  // Zoomed by hand, and moved in big jumps, so framing it again would show.
  await bench.page.hover('#view');
  await bench.page.mouse.wheel(0, 300);
  await wait(700);
  const before = await place();
  await drag(0.5, 1);
  await dimsAre(...OPEN);
  assert.equal(await bench.page.locator('#joints [type=text]').inputValue(), '90°');
  await bench.page.mouse.up();
  await wait(700);
  await drag(0);
  await dimsAre(...CLOSED);
  assert.equal(await place(), before, 'the view stayed where it was');
  await bench.page.mouse.up();
  await undo();
  await dimsAre(...OPEN);
  await undo();
  await dimsAre(...CLOSED);
  assert.equal(await slider().inputValue(), '0');
});

test('the arrow keys turn it too, and undo works from the slider', async () => {
  await slider().focus();
  await bench.page.keyboard.press('End');
  await dimsAre(...OPEN);
  await bench.page.keyboard.down('ArrowLeft');
  for (let i = 0; i < 5; i++) await bench.page.keyboard.down('ArrowLeft'); // held down
  await bench.page.keyboard.up('ArrowLeft');
  assert.equal(await slider().inputValue(), '84');
  await bench.page.keyboard.press('Control+z');
  await dimsAre(...OPEN);
  assert.equal(await slider().inputValue(), '90');
});

test('"close it" and "open it up" move it, and undo brings the last angle back', async () => {
  const from = wordsSent();
  await speak('Close it.');
  await dimsAre(...CLOSED);
  await speak('Open it up');
  await dimsAre(...OPEN);
  await speak('Close it up');
  await dimsAre(...CLOSED);
  await undo();
  await dimsAre(...OPEN);
  assert.equal(await slider().inputValue(), '90');
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('without its moving piece the slider goes, and comes back at the same angle', async () => {
  const press = (name) => bench.page.locator('#steps li', { hasText: 'top' }).getByRole('button', { name, exact: true }).click();
  await bench.page.click('#steps-box summary');
  for (const [away, back] of [['Remove', undo], ['Hide', () => press('Show')]]) {
    await press(away);
    await until(() => document.querySelector('#joints').hidden);
    await dimsAre('40 mm', '20 mm', '5 mm');
    const from = wordsSent();
    await speak('Open it.');
    for (let i = 0; i < 80 && wordsSent() === from; i++) await wait(50);
    assert.equal(wordsSent(), from + 1, `after ${away}, it went to Claude`);
    await idle();
    await back();
    await dimsAre(...OPEN);
    assert.equal(await slider().inputValue(), '90');
  }
});

test('undo, open and close said in an ordinary way act at once', async () => {
  const from = wordsSent();
  await speak('Can you close it please?');
  await dimsAre(...CLOSED);
  await speak('Undo that please');
  await dimsAre(...OPEN);
  await speak('Close it now');
  await dimsAre(...CLOSED);
  await speak('Can you undo that');
  await dimsAre(...OPEN);
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('"close the lid" moves only the lid, and the name of the part moves every hinge', async () => {
  await idle();
  bench.answers = [[
    { rename: 'Tin' },
    { joint: { ...lid, now: 90 } },
    block('cover', 10, 10, 2, { group: 'lid', at: [10, 0, 5] }),
    { joint: { id: 'lid_hinge', group: 'lid', axis: '-Y', at: [5, 0, 5], min: 0, max: 60, now: 60 } },
    block('flap', 4, 4, 2, { group: 'top', at: [-10, 0, 9] }),
    { joint: { id: 'top_hinge', group: 'top', axis: '-Y', at: [-12, 0, 9], min: 0, max: 45, now: 0 } },
  ]];
  await speak('There is a lid and a top on it as well.');
  const angles = (...want) => until((w) => [...document.querySelectorAll('#joints [type=range]')].map((i) => i.value).join() === w, want.join());
  await angles(90, 60, 0);
  await idle();
  const from = wordsSent();
  await speak('Close the lid');
  await angles(90, 0, 0);
  await speak('Open the top');
  await angles(90, 0, 45);
  await speak('Close the tin, please.');
  await angles(0, 0, 0);
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('"open it" leaves a sliding piece where it is, and "open the pusher" moves it', async () => {
  await idle();
  await bench.page.click('#new');
  bench.answers = [[
    block('base', 40, 20, 5),
    block('top', 30, 10, 4, { group: 'arm', at: [-5, 0, 5] }),
    { joint: lid },
    block('push_block', 4, 4, 2, { group: 'pusher', at: [15, 0, 5] }),
    { joint: { id: 'pusher_slide', type: 'slide', group: 'pusher', axis: '+X', min: 0, max: 30, now: 15 } },
  ]];
  await speak('A base with a lid and a pusher inside.');
  const places = (...want) => until((w) => [...document.querySelectorAll('#joints [type=range]')].map((i) => i.value).join() === w, want.join());
  await places(0, 15);
  await idle();
  const from = wordsSent();
  await speak('Open it.');
  await places(90, 15);
  await speak('Open the pusher.');
  await places(90, 30);
  await speak('Close it.');
  await places(0, 30);
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('"close it" and "straighten the arm" bring an arm back to its middle, as one undo step', async () => {
  await idle();
  await bench.page.click('#new');
  const joint = (id, group, at, more) => ({ joint: { id, group, axis: '-Y', at, now: 0, ...more } });
  bench.answers = [[
    block('foot', 40, 20, 5),
    block('upper', 30, 10, 4, { group: 'upper_arm', at: [0, 0, 5] }),
    joint('shoulder', 'upper_arm', [-15, 0, 5], { min: -90, max: 90, now: -45 }),
    block('fore', 20, 10, 4, { group: 'forearm', at: [0, 0, 9] }),
    joint('elbow', 'forearm', [-10, 0, 9], { min: -60, max: 60, now: 30 }),
    block('jaw', 4, 4, 2, { group: 'gripper', at: [0, 0, 13] }),
    joint('grip', 'gripper', [-2, 0, 13], { min: 0, max: 40, now: 20 }),
  ]];
  await speak('A robot arm with an elbow and a gripper.');
  const places = (...want) => until((w) => [...document.querySelectorAll('#joints [type=range]')].map((i) => i.value).join() === w, want.join());
  await places(-45, 30, 20);
  await idle();
  const from = wordsSent();
  for (const words of ['Close it.', 'Straighten the arm.', 'Go back to the start position.', 'Close everything']) {
    await speak(words);
    await places(0, 0, 0);
    await undo();
    await places(-45, 30, 20);
  }
  await speak('Close the forearm');
  await places(-45, 0, 20);
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('"bend the elbow a bit" moves the joint at once, and one undo takes it back', async () => {
  await idle();
  await bench.page.click('#new');
  await sent('An arm with an elbow.', [
    block('foot', 40, 20, 5), block('fore', 30, 10, 4, { group: 'forearm', at: [0, 0, 5] }), { joint: { ...lid, id: 'elbow', group: 'forearm', at: [-15, 0, 5], min: -60, max: 60 } },
  ]);
  const at = (want) => until((w) => document.querySelector('#joints [type=range]')?.value === w, String(want));
  await at(0);
  await idle();
  const from = wordsSent();
  for (const [words, place] of [['Bend the elbow a bit.', 24], ['Bend the elbow a bit more.', 48], ['Bend the elbow all the way.', 60]]) {
    await speak(words);
    await at(place);
    await answered(`The elbow is at ${place}°.`);
  }
  for (const place of [48, 24, 0]) {
    await undo();
    await at(place);
  }
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('"raise the elbow 20 degrees" lifts the piece at once, whichever way its hinge turns, and one undo takes it back', async () => {
  const at = (want) => until((w) => document.querySelector('#joints [type=range]')?.value === w, String(want));
  for (const [axis, up] of [['-Y', 20], ['+Y', -20]]) {
    await idle();
    await bench.page.click('#new');
    await sent('An arm with an elbow.', [
      block('foot', 40, 20, 5), block('fore', 30, 10, 4, { group: 'forearm', at: [0, 0, 5] }), { joint: { ...lid, id: 'elbow', group: 'forearm', axis, at: [-15, 0, 5], min: -60, max: 60 } },
    ]);
    await at(0);
    await idle();
    const from = wordsSent();
    for (const [words, place] of [['Raise the elbow 20 degrees.', up], ['Bend the elbow up 10 degrees.', up * 1.5], ['Tilt the elbow down 20 degrees.', up / 2]]) {
      await speak(words);
      await at(place);
      await answered(`The elbow is at ${place}°.`);
    }
    for (const place of [up * 1.5, up, 0]) {
      await undo();
      await at(place);
    }
    assert.equal(wordsSent(), from, 'none of it went to Claude');
  }
});

test('"turn the base all the way to the left" goes to the end on the side of "left 45 degrees", and one undo takes it back', async () => {
  const at = (want) => until((w) => document.querySelector('#joints input')?.value === w, String(want));
  for (const [axis, by45, left, right] of [['+Z', -45, -120, 90], ['-Z', 45, 90, -120]]) {
    await idle();
    await bench.page.click('#new');
    await sent('An arm on a base that turns.', [
      block('foot', 40, 20, 5), block('plate', 30, 10, 4, { group: 'base', at: [0, 0, 5] }), { joint: { ...lid, id: 'base_turn', group: 'base', axis, at: [0, 0, 5], min: -120, max: 90 } },
    ]);
    await at(0);
    await idle();
    const from = wordsSent();
    for (const [words, place, answer] of [
      ['Turn the base left 45 degrees.', by45, `The base is at ${by45}°.`],
      ['Turn the base all the way to the left.', left, `The base is at ${left}°. That is as far as it goes.`],
      ['Turn the base to the left as far as it goes.', left, `The base is already at ${left}°. That is as far as it goes.`],
      ['Rotate the base all the way right.', right, `The base is at ${right}°. That is as far as it goes.`],
    ]) {
      await speak(words);
      await at(place);
      await answered(answer);
    }
    for (const place of [left, by45, 0]) {
      await undo();
      await at(place);
    }
    assert.equal(wordsSent(), from, 'none of it went to Claude');
  }
});

test('a sentence that says more than the command still goes to Claude', async () => {
  for (const words of ['Close the gap by 2 mm', 'Open it up to this position', 'Undo the last hole and make it bigger']) {
    await idle();
    const from = wordsSent();
    await speak(words);
    for (let i = 0; i < 100 && wordsSent() === from; i++) await wait(50);
    assert.equal(wordsSent(), from + 1, words);
    assert.ok(bench.asked.some((a) => a.prompt.split('NEW words:\n')[1]?.split('\n').includes(words)), words); // a look may have begun after it
  }
});

test('"turn off the mic" and "turn the mic off" do that', async () => {
  const mic = (on) => until((want) => document.querySelector('#mic').getAttribute('aria-pressed') === want, String(on));
  await idle();
  const from = wordsSent();
  for (const words of ['Turn off the mic', 'Turn the mic off please']) {
    await speak(words);
    await mic(false);
    await bench.page.click('#mic');
    await mic(true);
  }
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('a new part has no slider', async () => {
  await idle();
  await bench.page.click('#new');
  await until(() => document.querySelector('#joints').hidden);
});

test('an angle set while the pictures are studied is kept', async () => {
  // The first words make a rough shape, and the pictures are studied right after it.
  const from = looks();
  bench.looks = [[{ wait: 5000 }, { joint: { ...lid, max: 80, now: 10 } }, block('base', 40, 24, 5)]];
  bench.answers = [
    [{ say: 'A rough one.' }, block('base', 40, 20, 5), block('top', 30, 10, 4, { group: 'arm', at: [-5, 0, 5] }), { joint: lid }],
    [{ say: 'Longer.' }, block('base', 50, 20, 5)],
  ];
  await speak('A base with an arm on a hinge.');
  await slider().waitFor();
  for (let i = 0; i < 80 && looks() === from; i++) await wait(50);
  await speak('Stretch the base out to where my thumb is.');
  await until(() => document.querySelector('.dim').textContent === '50 mm');
  await slider().focus();
  await bench.page.keyboard.press('ArrowRight');
  await until(() => document.querySelectorAll('.dim')[1].textContent === '24 mm');
  assert.equal(await slider().inputValue(), '1');
  assert.equal(await slider().getAttribute('max'), '80');
});

test('words that changed only a joint are asked once more when the pictures land', async () => {
  await idle();
  await bench.page.click('#new');
  const from = looks();
  const halfway = [{ say: 'Halfway.' }, { joint: { ...lid, max: 45 } }];
  bench.looks = [[{ wait: 5000 }, block('base', 40, 24, 5)]];
  bench.answers = [[{ say: 'A rough one.' }, block('base', 40, 20, 5), block('top', 30, 10, 4, { group: 'arm', at: [-5, 0, 5] }), { joint: lid }], halfway, halfway];
  await speak('A base with an arm on a hinge.');
  await slider().waitFor();
  for (let i = 0; i < 80 && looks() === from; i++) await wait(50);
  await speak('It only goes halfway.');
  await until(() => document.querySelector('#joints [type=range]').max === '45');
  await until(() => document.querySelectorAll('.dim')[1].textContent === '24 mm');
  for (let i = 0; i < 50 && bench.answers.length; i++) await wait(100);
  assert.equal(bench.answers.length, 0, 'the words were asked for again');
  await idle();
  assert.equal(await slider().getAttribute('max'), '45');
});

const arm = block('top', 30, 10, 4, { group: 'arm', at: [-5, 0, 5] });
const maxIs = (want) => until((w) => document.querySelector('#joints [type=range]').max === w, String(want));
const stepNames = () => bench.page.locator('#steps li').evaluateAll((rows) => rows.map((r) => r.dataset.step));
async function removeStep(id) {
  await bench.page.evaluate(() => (document.querySelector('#steps-box').open = true));
  await bench.page.locator(`#steps li[data-step="${id}"]`).getByRole('button', { name: 'Remove', exact: true }).click();
}
async function sent(words, answer) {
  const from = wordsSent();
  bench.answers = [answer];
  await speak(words);
  for (let i = 0; i < 100 && wordsSent() === from; i++) await wait(50);
  assert.equal(wordsSent(), from + 1, words);
}

test('an angle set by hand or by voice during an answer is kept, and the next request can change it', async () => {
  await idle();
  await bench.page.click('#new');
  await sent('A base with an arm on a hinge.', [block('base', 40, 20, 5), arm, { joint: { ...lid, now: 10 } }]);
  await slider().waitFor();
  await idle();

  await sent('The base is a bit deeper than that.', [{ wait: 1500 }, { joint: { ...lid, max: 85, now: 10 } }, block('base', 40, 24, 5)]);
  await slider().fill('70');
  await dimsAre('43.8 mm', '20 mm', '34.6 mm');
  await maxIs(85);
  await dimsAre('43.8 mm', '24 mm', '34.6 mm');
  assert.equal(await slider().inputValue(), '70');
  await idle();

  await sent('It stops a little earlier than that.', [{ wait: 1500 }, { joint: { ...lid, max: 60, now: 10 } }]);
  await speak('Open it.');
  await maxIs(60);
  assert.equal(await slider().inputValue(), '60', 'as far open as it now goes');
  await idle();

  await sent('Open it only a little.', [{ joint: { ...lid, max: 60, now: 20 } }]);
  await until(() => document.querySelector('#joints [type=range]').value === '20');
  await idle();
});

test('a step removed by hand during an answer stays away until a later request adds it', async () => {
  const knob = block('knob', 4, 4, 4, { at: [15, 0, 5] });
  await sent('There is a knob on the base.', [knob]);
  await until(() => document.querySelector('#steps li[data-step="knob"]'));
  await idle();
  await sent('The base is deeper still.', [{ wait: 1500 }, knob, block('base', 40, 26, 5)]);
  await removeStep('knob');
  await until(() => document.querySelectorAll('.dim')[1].textContent === '26 mm');
  await idle();
  assert.deepEqual(await stepNames(), ['base', 'top']);
  await sent('Put the knob on again.', [knob]);
  await until(() => document.querySelector('#steps li[data-step="knob"]'));
  await idle();
});

test('what is done by hand while the pictures are studied on the side is kept as well', async () => {
  const knob = block('knob', 4, 4, 4, { at: [15, 0, 5] });
  await bench.page.click('#new');
  let from = looks();
  // The first look replaces the rough shape, and the one after it goes onto the part as it is.
  bench.looks = [
    [{ wait: 4000 }, { joint: { ...lid, max: 80, now: 10 } }, knob, block('base', 40, 24, 5)],
    [{ wait: 4000 }, { joint: { ...lid, max: 70, now: 10 } }, knob, block('foot', 4, 4, 2, { at: [0, 0, -2] })],
  ];
  await sent('A base with an arm on a hinge and a knob.', [block('base', 40, 20, 5), arm, knob, { joint: lid }]);
  await slider().waitFor();
  const looking = async () => {
    for (let i = 0; i < 300 && looks() === from; i++) await wait(50);
    assert.equal(looks(), from + 1, 'the pictures are looked at');
    from = looks();
  };
  await looking();
  await sent('Call it a tin.', [{ rename: 'Tin' }]);
  await removeStep('knob');
  await slider().fill('5');
  await slider().fill('0'); // back where it was is their choice too
  await maxIs(80);
  await until(() => document.querySelectorAll('.dim')[1].textContent === '24 mm');
  assert.equal(await slider().inputValue(), '0');
  assert.deepEqual(await stepNames(), ['base', 'top']);

  await looking();
  await sent('Call it a box.', [{ rename: 'Box' }, knob]);
  await until(() => document.querySelector('#steps li[data-step="knob"]'));
  await removeStep('knob');
  await slider().fill('45');
  await maxIs(70);
  await until(() => document.querySelector('#steps li[data-step="foot"]'));
  assert.equal(await slider().inputValue(), '45');
  assert.deepEqual(await stepNames(), ['base', 'top', 'foot']);
});

test('dragging the slider of the arm takes the pusher in it along', async () => {
  await idle();
  await bench.page.click('#new');
  const push = block('push', 6, 6, 4, { group: 'pusher', at: [5, 0, 9] });
  const slide = { id: 'pusher_slide', type: 'slide', group: 'pusher', on: 'arm', axis: '+X', min: 0, max: 20, now: 0 };
  await sent('A base, an arm on a hinge and a pusher in the arm.', [block('base', 40, 20, 5), arm, push, { joint: lid }, { joint: slide }]);
  await dimsAre('40 mm', '20 mm', '13 mm');
  await idle();
  await drag(0.5, 1);
  await dimsAre('48 mm', '20 mm', '35 mm');
  await bench.page.mouse.up();
  await bench.page.getByLabel('pusher slide', { exact: true }).fill('10');
  await dimsAre('48 mm', '20 mm', '43 mm');
});

test('a slide reads as a length in the unit of the page, and opens, closes and undoes like a hinge', async () => {
  await idle();
  await bench.page.click('#new');
  await sent('A base with a lid and a pusher.', [
    block('base', 40, 20, 5), arm, { joint: { ...lid, now: 45 } },
    block('knob', 4, 4, 4, { group: 'knob', at: [15, 0, 5] }),
    { joint: { id: 'pusher', type: 'slide', group: 'knob', axis: '+X', min: 0, max: 30, now: 12 } },
  ]);
  const reads = (...want) => until((w) => [...document.querySelectorAll('#joints [type=text]')].map((o) => o.value).join() === w, want.join());
  const pusher = bench.page.getByLabel('pusher', { exact: true });
  const aloud = (input) => input.getAttribute('aria-valuetext');
  await reads('45°', '12 mm');
  await idle();
  assert.equal(await aloud(slider()), '45 degrees');
  assert.equal(await aloud(pusher), '12 mm');
  await bench.page.click('#units');
  await reads('45°', '0.472 in');
  assert.equal(await aloud(pusher), '0.472 in');
  await bench.page.click('#units');
  await reads('45°', '12 mm');

  await pusher.focus();
  await bench.page.keyboard.press('ArrowRight');
  await reads('45°', '12.3 mm');
  await undo();
  await reads('45°', '12 mm');
  await dragOn(pusher, 0.6, 0.8, 1);
  await reads('45°', '30 mm');
  await bench.page.mouse.up();
  await undo();
  await reads('45°', '12 mm');

  const from = wordsSent();
  await speak('Open it.');
  await reads('90°', '12 mm');
  await speak('Open the pusher.');
  await reads('90°', '30 mm');
  await speak('Close the pusher.');
  await reads('90°', '0 mm');
  await undo();
  await reads('90°', '30 mm');
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('"open it halfway" and "open the lid to 45 degrees" act at once, each as one undo step', async () => {
  await idle();
  await bench.page.click('#new');
  await sent('A base with a lid and a drawer.', [
    block('base', 40, 20, 5), block('top', 30, 10, 4, { group: 'lid', at: [-5, 0, 5] }), { joint: { ...lid, group: 'lid', max: 110 } },
    block('tray', 4, 4, 4, { group: 'drawer', at: [15, 0, 5] }),
    { joint: { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '+X', min: 0, max: 40, now: 0 } },
  ]);
  const places = (...want) => until((w) => [...document.querySelectorAll('#joints [type=range]')].map((i) => i.value).join() === w, want.join());
  await places(0, 0);
  await idle();
  const from = wordsSent();
  await speak('Open it halfway.');
  await places(55, 0);
  await answered('It is at 55°.');
  await speak('Open the lid to 45 degrees.');
  await places(45, 0);
  await answered('The lid is at 45°.');
  await undo();
  await places(55, 0);
  await speak('Open it 300 degrees.');
  await places(110, 0);
  await speak('Open the drawer 20 millimeters.');
  await places(110, 20);
  await answered('The drawer is at 20 mm.');
  await speak('Close it.');
  await places(0, 20);
  await speak('Open it.');
  await places(110, 20);
  await speak('Slide the drawer out.');
  await places(110, 40);
  await answered('The drawer is out.');
  await speak('Pull it out 10 mm.');
  await places(110, 10);
  await answered('It is at 10 mm.');
  await speak('Pull out the drawer a bit more.');
  await places(110, 18);
  await answered('The drawer is at 18 mm.');
  await speak('Push the drawer back in.');
  await places(110, 0);
  await answered('The drawer is in.');
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('"turn the crank 90 degrees" adds to where it stands, "to 45 degrees" is a place, and the view still turns', async () => {
  await idle();
  await bench.page.click('#new');
  await sent('A base with a crank.', [
    block('base', 40, 20, 5), block('arm', 30, 10, 4, { group: 'crank', at: [-5, 0, 5] }), { joint: { ...lid, id: 'crank_hinge', group: 'crank', max: 360 } },
  ]);
  const at = (want) => until((w) => document.querySelector('#joints [type=range]')?.value === w, String(want));
  await at(0);
  await idle();
  const from = wordsSent();
  await speak('Turn the crank 90 degrees.');
  await at(90);
  await speak('Turn the crank 90 degrees.');
  await at(180);
  await answered('The crank is at 180°.');
  await speak('Rotate the crank to 45 degrees.');
  await at(45);
  await undo();
  await at(180);
  assert.equal(await bench.page.evaluate(() => document.querySelectorAll('.dim')[1].hidden), false);
  await speak('Turn it to the back.');
  await until(() => document.querySelectorAll('.dim')[1].hidden); // the depth is seen end on
  await at(180);
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('"close the lid halfway", "shut the lid" and "swing the lid open" act at once, but not on something that does not move', async () => {
  await idle();
  await bench.page.click('#new');
  await sent('A base with a lid.', [block('base', 40, 20, 5), block('top', 30, 10, 4, { group: 'lid', at: [-5, 0, 5] }), { joint: { ...lid, group: 'lid', max: 90 } }]);
  await idle();
  const from = wordsSent();
  for (const [words, at, answer] of [
    ['Swing the lid open.', '90', 'The lid is open.'],
    ['Close the lid halfway.', '45', 'The lid is at 45°.'],
    ['Shut the lid.', '0', 'The lid is closed.'],
    ['Close it halfway.', '45', 'It is at 45°.'],
    ['Close the lid to 20 degrees.', '20', 'The lid is at 20°.'],
    ['Shut it.', '0', 'It is closed.'],
    ['Swing it open.', '90', 'It is open.'],
    ['Swing the lid closed.', '0', 'The lid is closed.'],
    ['Lift the lid halfway.', '45', 'The lid is at 45°.'],
    ['Open up the lid.', '90', 'The lid is open.'],
    ['Lower the lid.', '0', 'The lid is closed.'],
    ['Flip it open.', '90', 'It is open.'],
  ]) {
    await speak(words);
    await until((a) => document.querySelector('#joints [type=range]').value === a, at);
    await answered(answer);
  }
  assert.equal(wordsSent(), from, 'none of it went to Claude');
  bench.answers = [[{ say: 'Which gap?' }]];
  await speak('Close the gap halfway.');
  await answered('Which gap?');
  assert.equal(wordsSent(), from + 1);
});

const pin = { axis: '-Y', at: [-20, 0, 5], min: 0, max: 90, now: 0 };
const trayIn = (group) => [
  block('tray', 30, 10, 4, { group, at: [-5, 0, 5] }),
  { feature: { id: 'tray_hole', type: 'hole', group, axis: '-Z', at: [0, 0, 9], d: 4, depth: 'through' } },
];
const angles = (want) => until((w) => JSON.stringify([...document.querySelectorAll('#joints li')].map((row) => [row.dataset.joint, row.querySelector('input').value])) === JSON.stringify(w), Object.entries(want));

test('a piece that comes away from its group gets its own slider, and one undo joins them again', async () => {
  await idle();
  await bench.page.click('#new');
  await sent('A base with a top on a hinge.', [
    block('base', 40, 20, 5), ...trayIn('top'), block('lid', 20, 10, 4, { group: 'top', at: [-10, 0, 9] }),
    { joint: { id: 'top_hinge', group: 'top', ...pin } },
  ]);
  await angles({ top_hinge: '0' });
  await dimsAre('40 mm', '20 mm', '13 mm');
  await idle();

  await sent('It separates this part.', [
    ...trayIn('channel'),
    { joint: { id: 'channel_hinge', group: 'channel', ...pin } },
    { joint: { id: 'top_hinge', group: 'top', ...pin, now: 90 } },
  ]);
  await angles({ top_hinge: '90', channel_hinge: '0' });
  await dimsAre('48 mm', '20 mm', '25 mm'); // only the lid stands up
  await idle();
  assert.equal(await bench.page.locator('#steps-count').textContent(), '', 'every step built');
  const top = bench.page.getByLabel('top hinge', { exact: true });
  await top.fill('0');
  await dimsAre('40 mm', '20 mm', '13 mm');
  await bench.page.getByLabel('channel hinge', { exact: true }).fill('90');
  await dimsAre('44 mm', '20 mm', '35 mm'); // only the tray stands up
  await undo();
  await undo();
  await angles({ top_hinge: '90', channel_hinge: '0' });

  await undo();
  await angles({ top_hinge: '0' });
  await dimsAre('40 mm', '20 mm', '13 mm');
  await top.fill('90');
  await dimsAre('48 mm', '20 mm', '35 mm'); // both stand up
});

test('a step that cannot be built in its new group stays with its piece in the version before', async () => {
  await idle();
  await bench.page.click('#new');
  await sent('A base with a top on a hinge.', [
    block('base', 40, 20, 5), ...trayIn('top'), block('lid', 20, 10, 4, { group: 'top', at: [-10, 0, 9] }),
    { joint: { id: 'top_hinge', group: 'top', ...pin } },
  ]);
  await dimsAre('40 mm', '20 mm', '13 mm');
  await idle();
  const [tray, hole] = trayIn('channel');
  await sent('It separates this part.', [
    tray, { feature: { ...hole.feature, d: 'no_such_size' } },
    { joint: { id: 'channel_hinge', group: 'channel', ...pin } },
  ]);
  await until(() => /^I kept the earlier /.test(document.querySelector('#said').textContent));
  await idle();
  await sent('What is it now?', [{ say: 'A top and a tray.' }]);
  const steps = bench.asked.findLast((a) => /^NEW words:/m.test(a.prompt)).prompt.split('Steps, in order:')[1].split('\n');
  const now = JSON.parse(steps.find((l) => l.startsWith('{"id":"tray_hole"')));
  assert.deepEqual([now.group, now.d], ['channel', 4]);
  assert.equal(await bench.page.locator('#steps-count').textContent(), '', 'every step built');
});

test('a slide moves its group along the axis, and a hinge still turns', async () => {
  const kernel = await loadKernel();
  const build = (joint, ...steps) => {
    const part = emptyPart();
    for (const line of [...steps, { joint }]) assert.notEqual(applyLine(part, line).kind, 'error');
    const out = kernel.build(part);
    assert.deepEqual(out.problems, []);
    return out;
  };
  const near = (got, want) => assert.ok(Math.abs(got - want) < 1e-3, `got ${got}, wanted ${want}`);
  const boxIs = (out, want) => out.box.flat().forEach((v, i) => near(v, want.flat()[i]));
  const top = block('top', 30, 10, 4, { group: 'arm', at: [-5, 0, 5] });
  const slide = (axis, now) => build({ id: 'pusher', type: 'slide', group: 'arm', axis, min: 0, max: 30, now }, top);

  const shut = slide('+X', 0);
  boxIs(shut, [[-20, -5, 5], [10, 5, 9]]);
  const out = slide('+X', 30);
  boxIs(out, [[10, -5, 5], [40, 5, 9]]);
  near(out.volume, shut.volume);
  boxIs(slide('-Z', 5), [[-20, -5, 0], [10, 5, 4]]);

  const base = block('base', 40, 20, 5);
  boxIs(build({ id: 'pusher', type: 'slide', group: 'arm', axis: '+X', min: 0, max: 30, now: 30 }, base, top), [[-20, -10, 0], [40, 10, 9]]);
  boxIs(build({ ...lid, now: 90 }, base, top), [[-24, -10, 0], [20, 10, 35]]);
});

test('"open the lid and the drawer" moves both at once, and one undo closes both', async () => {
  await idle();
  await bench.page.click('#new');
  await sent('A base with a lid and a drawer.', [
    block('base', 40, 20, 5), block('cover', 30, 10, 4, { group: 'lid', at: [-5, 0, 5] }), block('tray', 10, 10, 2, { group: 'drawer', at: [15, 0, 5] }),
    { joint: { ...lid, id: 'lid_hinge', group: 'lid' } }, { joint: { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '+X', min: 0, max: 30, now: 0 } },
  ]);
  const places = (...want) => until((w) => [...document.querySelectorAll('#joints [type=range]')].map((i) => i.value).join() === w, want.join());
  await places(0, 0);
  await idle();
  const from = wordsSent();
  await speak('Open the lid and the drawer.');
  await places(90, 30);
  await answered('The lid and the drawer are open.');
  await speak('Undo');
  await places(0, 0);
  await speak('Open everything.');
  await places(90, 30);
  await answered('Everything is open.');
  await speak('Close the lid and the drawer and show me the back');
  await places(0, 0);
  await until(() => [...document.querySelectorAll('#log li')].some((row) => row.textContent === 'The lid and the drawer are closed.')); // before the second half was heard
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('the slider of a linkage that cannot go its whole way says where it stops and why', async () => {
  const engine = JSON.parse(readFileSync(new URL('./linkages/engine.json', import.meta.url), 'utf8'));
  Object.assign(engine.joints.find((j) => j.id === 'piston_slide'), { min: -10, max: 10 });
  await bench.page.addInitScript((part) => localStorage.setItem('talk-cad', JSON.stringify({ part })), engine);
  await bench.page.reload();
  const told = bench.page.locator('#joints em');
  await told.waitFor();
  assert.equal(await told.count(), 1);
  assert.match(await bench.page.locator('#joints li:has(em)').innerText(), /crank turn[^]*stops at [\d.]+ because "piston_slide" reaches its end/);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/ERR_INCOMPLETE_CHUNKED|status of 502|fonts\./.test(e)), []));
