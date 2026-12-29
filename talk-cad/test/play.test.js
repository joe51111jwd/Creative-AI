// Play shows how the model works, over and over, without the engine and without changing the part.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage(() => {
  window.builds = 0;
  const { postMessage } = Worker.prototype;
  Worker.prototype.postMessage = function (msg, ...more) {
    if (msg?.type === 'build') window.builds++;
    return postMessage.call(this, msg, ...more);
  };
});
const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const slider = () => bench.page.locator('#joints [type=range]');
const now = async () => Number(await slider().inputValue());
const play = () => bench.page.click('#play');
const undo = () => bench.page.click('#undo');
const builds = () => bench.page.evaluate(() => window.builds);
const reads = (want) => until((w) => document.querySelector('#play').textContent === w, want);
const nowIs = (want) => until((w) => document.querySelector('#joints [type=range]').value === w, String(want));
const between = (low, high) => until(([a, b]) => {
  const at = Number(document.querySelector('#joints [type=range]').value);
  return at > a && at < b;
}, [low, high]);
const savedNow = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints[0].now);
const staysPut = async () => {
  const at = await now();
  await wait(300);
  assert.equal(await now(), at, 'it stands still');
  return at;
};

test('a part without joints has no Play', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await bench.page.locator('#play').isVisible(), false);
});

test('with no moving piece, asking how it moves goes to Claude', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[block('box', 40, 40, 16)]];
  await speak('It is a box.');
  await dimsAre('40 mm', '40 mm', '16 mm');
  await idle();
  await reaches('How does it move?');
  await reaches('Stop playing.');
  assert.equal(await bench.page.locator('#play').isVisible(), false);
});

test('a box with a lid has one', async () => {
  bench.answers = [[
    block('box', 40, 40, 16), block('lid', 40, 40, 4, { group: 'lid', at: [0, 0, 16] }),
    { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 16], min: 0, max: 90, now: 0 } },
  ]];
  await speak('It is a box with a lid.');
  await dimsAre('40 mm', '40 mm', '20 mm');
  await idle();
  await bench.page.locator('#play').waitFor();
  await reads('Play');
  await slider().fill('30');
  await until(() => parseFloat(document.querySelectorAll('.dim')[2].textContent) > 35);
  await wait(500);
});

test('it goes to the start, opens the lid and closes it again, and nothing is built or saved for that', async () => {
  const before = await builds();
  await play();
  await reads('Stop');
  await between(-1, 2);
  await between(80, 91);
  assert.match(await bench.page.locator('#joints [type=text]').inputValue(), /^(8|9)\d°$/);
  await between(-1, 10);
  await between(40, 91);
  assert.equal(await builds(), before, 'no build for the frames');
  assert.equal(await savedNow(), 30, 'the part is as it was');
});

test('Stop keeps the pose with one build, and one undo brings the one before it back', async () => {
  const before = await builds();
  await between(40, 80);
  await play();
  await reads('Play');
  const at = await staysPut();
  assert.notEqual(at, 30);
  assert.equal(await builds(), before + 1);
  assert.ok(Math.abs((await savedNow()) - at) <= 0.5);
  await undo();
  await nowIs(30);
});

// Presses the thumb of the slider where it is by now, and gives where the lid stood at that moment.
const grabThumb = async () => {
  await slider().evaluate((input) => input.addEventListener('pointerdown', () => (window.grabbedAt = Number(input.value)), { capture: true, once: true }));
  const { x, y, width, height } = await slider().boundingBox();
  const thumb = 16;
  await bench.page.mouse.move(x + thumb / 2 + ((width - thumb) * (await now())) / 90, y + height / 2);
  await bench.page.mouse.down();
  return { at: await bench.page.evaluate(() => window.grabbedAt), end: [x - 20, y + height / 2] };
};

test('taking hold of the slider stops it there, and one undo brings the pose from before Play back', async () => {
  await play();
  await between(1, 29);
  await between(85, 91); // it is slow near its end, so the thumb is still there when the press comes
  const { at, end } = await grabThumb();
  await reads('Play');
  assert.ok(Math.abs((await staysPut()) - at) <= 2, 'the lid stays where it was');
  await bench.page.mouse.move(...end);
  await nowIs(0);
  await bench.page.mouse.up();
  await undo();
  await nowIs(30);
});

test('a key on the slider takes over from the pose on screen, as one undo step', async () => {
  await play();
  await slider().focus();
  await between(1, 29);
  await between(40, 80);
  await slider().evaluate((input) => input.addEventListener('keydown', () => (window.grabbedAt = Number(input.value)), { capture: true, once: true }));
  await bench.page.keyboard.press('ArrowRight');
  await reads('Play');
  const at = await bench.page.evaluate(() => window.grabbedAt);
  assert.ok(Math.abs((await staysPut()) - at - 1) <= 1);
  await undo();
  await nowIs(30);
});

test('taking hold of the lid stops it too, and pulling it on is the same undo step', async () => {
  const { x, y, width, height } = await bench.page.locator('#view').boundingBox();
  await play();
  await bench.page.mouse.move(x + width / 2, y + height / 2);
  await between(40, 80);
  await between(-1, 8); // nearly shut, the lid is what lies in the middle of the view
  await bench.page.mouse.down();
  await reads('Play');
  const at = await staysPut();
  await bench.page.mouse.move(x + width / 2, y + height / 2 - 40, { steps: 5 });
  await until((from) => Number(document.querySelector('#joints [type=range]').value) > from + 3, at);
  await bench.page.mouse.up();
  await undo();
  await nowIs(30);
});

test('a command that moves the lid takes over', async () => {
  await play();
  await between(-1, 5);
  await speak('Open it.');
  await reads('Play');
  await nowIs(90);
  assert.equal(await staysPut(), 90);
});

test('a command that turns the lid by an angle counts from the pose on screen', async () => {
  await play();
  await between(-1, 5);
  await between(30, 60);
  await speak('Turn the lid back 10 degrees.');
  await reads('Play');
  assert.ok((await staysPut()) < 79.5, 'not 10 less than the 90 it stood at before');
});

const sent = (words) => bench.asked.some((a) => a.prompt.split('NEW words:\n')[1]?.split('\n').some((line) => line.includes(words)));
const notSent = (...all) => assert.deepEqual(all.filter(sent), [], 'not for Claude');
const reaches = async (words) => {
  await speak(words);
  for (const end = Date.now() + 9000; !sent(words) && Date.now() < end;) await wait(50);
  assert.ok(sent(words), words);
  await idle();
};
// How long the lid takes on its way up from 20 to 70 degrees.
const wayUp = () => bench.page.evaluate(() => new Promise((ok) => {
  const input = document.querySelector('#joints [type=range]');
  let low = false;
  let began = null;
  const look = (t) => {
    const at = Number(input.value);
    if (at < 15) [low, began] = [true, null];
    if (low && at >= 20) began ??= t;
    if (began && at >= 70) return ok(t - began);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}));
// The furthest the lid gets from one frame to the next, beyond what `fastest` degrees a second allows, while `words` are said.
const jumpAt = (words, fastest) => bench.page.evaluate(([text, most]) => new Promise((ok) => {
  const input = document.querySelector('#joints [type=range]');
  let before = null;
  let jump = 0;
  const end = performance.now() + 700;
  const look = (t) => {
    const now = { t, at: Number(input.value) };
    if (before) jump = Math.max(jump, Math.abs(now.at - before.at) - (most * (t - before.t)) / 1000);
    before = now;
    if (t > end) ok(jump);
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  window.speakIn(text);
}), [words, fastest]);

test('"show me how it works" plays it, and a description of the part still goes to Claude', async () => {
  await idle();
  await speak('Show me how it works.');
  await reads('Stop');
  await between(20, 60);
  await reaches('it plays a sound when you press it');
  await reaches('the slower gear is bigger');
  notSent('Show me how it works.');
  await reads('Stop');
});

test('"slower" halves the pace without a jump, and that is kept after "stop"', async () => {
  const normal = await wayUp();
  assert.ok((await jumpAt('Slower.', 95)) < 4);
  const slow = await wayUp();
  assert.ok(slow / normal > 1.6 && slow / normal < 2.5, `${normal} ms, then ${slow} ms`);
  await speak('Stop.');
  await reads('Play');
  await staysPut();
  assert.equal(await bench.page.locator('#stop-recording').innerText(), 'Stop and save', 'the recording goes on');
  assert.doesNotMatch(await bench.page.locator('#log').textContent(), /Still recording/);
  await speak('Play it.');
  await reads('Stop');
  const again = await wayUp();
  assert.ok(again / normal > 1.6, `${normal} ms, then ${again} ms`);
  await speak('Faster.');
  await wait(500);
  notSent('Slower.', 'Stop.', 'Play it.', 'Faster.');
  await play();
});

test('the other plain ways to say it start it, stop it and change its speed', async () => {
  const starts = ['Show me how it moves.', 'How does it move?', 'Show me it moving.', 'Play the movement.', 'Start the animation.', 'Show me the animation.', 'Animate the model.'];
  const stops = ['Stop playing.', 'Stop moving.', 'Pause it.', 'Pause the animation.', 'Stop the movement.'];
  await reads('Play');
  for (const [i, words] of starts.entries()) {
    await speak(words);
    await reads('Stop');
    await speak(stops[i % stops.length]);
    await reads('Play');
  }
  await play();
  const normal = await wayUp();
  await speak('Half speed.');
  const slow = await wayUp();
  assert.ok(slow / normal > 1.6 && slow / normal < 2.5, `${normal} ms, then ${slow} ms`);
  await speak('Double speed.');
  const again = await wayUp();
  assert.ok(again / normal < 1.4, `${normal} ms, then ${again} ms`);
  await wait(2700); // longer than the page waits before it sends words
  notSent(...starts.filter((words) => words !== 'How does it move?'), ...stops.filter((words) => words !== 'Stop playing.'), 'Half speed.', 'Double speed.');
  for (const words of ['How does it move?', 'Stop playing.']) assert.equal(bench.asked.filter((a) => a.prompt.split('NEW words:\n')[1]?.includes(words)).length, 1, `${words} only went to Claude while nothing could move`);
  await play();
});

test('"watch how it moves" still sends the movement they show', async () => {
  await reaches('Watch how it moves.');
  assert.match(bench.asked.find((a) => a.prompt.split('NEW words:\n')[1]?.includes('Watch how it moves.')).prompt, /MOVEMENT picture/);
  await reads('Play');
});

test('a change that lands meanwhile plays on with the new round, until nothing moves any more', async () => {
  await idle();
  await play();
  bench.answers = [[{ joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 16], min: 0, max: 40, now: 0 } }]];
  await speak('The lid stops much earlier than that.');
  await until(() => document.querySelector('#joints [type=range]').max === '40');
  await reads('Stop');
  await between(-1, 3);
  await between(35, 41);
  await between(-1, 3);
  await idle();
});

test('"stop", "pause the recording" and "I\'m done" say that the recording goes on', async () => {
  await play();
  await reads('Play');
  await idle();
  const asked = bench.asked.length;
  const halts = ['Stop.', 'Pause the recording.', "I'm done."];
  for (const words of halts) {
    await bench.page.evaluate(() => (document.querySelector('#said').textContent = ''));
    await speak(words);
    await until(() => document.querySelector('#said').textContent === 'Still recording. Say "stop and save" to end it.');
  }
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, asked);
  notSent(...halts);
  assert.equal(await bench.page.locator('#stop-recording').innerText(), 'Stop and save');
  assert.equal(await bench.page.locator('#stage').getAttribute('data-mode'), 'live');
  await play();
  await reads('Stop');
});

test('"stop and save" still ends the recording while it plays', async () => {
  await speak('Stop and save.');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.ok(!sent('Stop and save'));
});

test('a new part has nothing to play', async () => {
  await bench.page.click('#new');
  await until(() => document.querySelector('#play').hidden);
  await reads('Play');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/ERR_INCOMPLETE_CHUNKED|status of 502|fonts\./.test(e)), []));
