// While a slider is dragged only the pieces move, on every frame. The engine and the saving wait until the hand rests.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, speak, test, until, wait } from './page.js';

const wheel = (id, x, d) => ({ id, type: 'extrude', group: id, axis: '+Z', at: [x, 0, 5], depth: 5, shape: { kind: 'rect', w: d, h: 6 } });
const turn = (id, x, min, max) => ({ id: `${id}_turn`, group: id, axis: '+Z', at: [x, 0, 0], min, max, now: 0 });
const part = {
  name: 'Gears',
  params: {},
  notes: [],
  features: [{ id: 'base', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 80, h: 40 } }, wheel('small', -20, 20), wheel('big', 20, 40)],
  joints: [turn('small', -20, 0, 200), turn('big', 20, -95, 0)],
  ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: -0.5 }],
};

const setUp = (part) => {
  if (!localStorage.getItem('talk-cad')) {
    localStorage.setItem('talk-cad', JSON.stringify({ part }));
    sessionStorage.setItem('talk-cad-here', 'true'); // as after a reload: a new tab only offers the last part
  }
  window.count = { builds: 0, saves: 0 };
  const { postMessage } = Worker.prototype;
  Worker.prototype.postMessage = function (msg, ...more) {
    if (msg?.type === 'build') window.count.builds++;
    return postMessage.call(this, msg, ...more);
  };
  const { setItem } = Storage.prototype;
  Storage.prototype.setItem = function (k, v) {
    if (k === 'talk-cad') window.count.saves++;
    return setItem.call(this, k, v);
  };
  // Puts the small wheel at one place per frame, and tells what the next frame finds: the big wheel's place, and whether the picture is a new one.
  window.dragOver = (places) => new Promise((done) => {
    const [small, big] = ['small', 'big'].map((id) => document.querySelector(`#joint-${id}_turn`));
    const view = document.querySelector('#view');
    const copy = Object.assign(document.createElement('canvas'), { width: 340, height: 210 }).getContext('2d', { willReadFrequently: true });
    const picture = () => {
      copy.clearRect(0, 0, 340, 210);
      copy.drawImage(view, 0, 0, 340, 210);
      return copy.getImageData(0, 0, 340, 210).data.join();
    };
    const before = { ...window.count };
    const seen = [];
    let last = null;
    let i = 0;
    small.dispatchEvent(new PointerEvent('pointerdown'));
    requestAnimationFrame(function frame() {
      if (i) {
        const now = picture();
        seen.push({ small: small.valueAsNumber, big: big.valueAsNumber, moved: now !== last });
        last = now;
      }
      if (i === places.length) return done({ seen, builds: window.count.builds - before.builds, saves: window.count.saves - before.saves });
      small.value = places[i++];
      small.dispatchEvent(new Event('input'));
      requestAnimationFrame(frame);
    });
  });
};
openPage({ content: `(${setUp})(${JSON.stringify(part)})` });

const drag = (places) => bench.page.evaluate((all) => window.dragOver(all), places);
const counts = () => bench.page.evaluate(() => ({ ...window.count }));
const angles = (small, big) => until((want) => ['small', 'big'].every((id, i) => document.querySelector(`#joint-${id}_turn`)?.valueAsNumber === want[i]), [small, big]);
const saved = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints.map((j) => Math.round(j.now * 1000) / 1000));
const thirty = Array.from({ length: 30 }, (_, i) => 2 * (i + 1));
const follows = (seen, places) => assert.deepEqual(seen.map(({ small, big }) => [small, big]), places.map((at) => [at, -at / 2]));

test('the pieces follow a drag on every frame, and the engine and the saving come once, when it rests', async () => {
  await angles(0, 0);
  await until(() => window.count.builds && !document.querySelector('#engine').textContent);
  await wait(500);
  const before = await counts();
  const { seen, builds, saves } = await drag(thirty);
  follows(seen, thirty);
  assert.deepEqual(seen.map((s) => s.moved), thirty.map(() => true), 'every frame shows another picture');
  assert.deepEqual({ builds, saves }, { builds: 0, saves: 0 });
  await until((n) => window.count.saves > n, before.saves);
  await wait(400);
  assert.deepEqual(await counts(), { builds: before.builds + 1, saves: before.saves + 1 });
  assert.deepEqual(await saved(), [60, -30]);
});

test('a piece at its end is named during the drag', async () => {
  const [text, builds] = await bench.page.evaluate(async () => {
    const { builds } = await window.dragOver([100, 150, 200]);
    return [document.querySelector('#stopped').textContent, builds];
  });
  assert.equal(text, 'The big is at its end.');
  assert.equal(builds, 0);
  await bench.page.click('#undo');
  await angles(60, -30);
});

test('one undo takes the whole drag back, and a reload right after a drag keeps the last place', async () => {
  await bench.page.click('#undo');
  await angles(0, 0);
  await drag(thirty);
  await bench.page.reload();
  await angles(60, -30);
  await bench.page.click('#undo');
  await angles(0, 0);
});

test('an answer that lands during a drag does not move the pieces back', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await idle();
  const { opened, open } = gate();
  bench.answers.push([{ say: 'One moment.' }, { wait: opened }, { joint: { ...part.joints[0], now: 5 } }, { rename: 'Two gears' }, { say: 'There it is.' }]);
  await speak('It is a pair of gears.');
  await until(() => document.querySelector('#said').textContent === 'One moment.');
  const places = Array.from({ length: 90 }, (_, i) => 2 * (i + 1));
  const dragging = drag(places);
  open();
  follows((await dragging).seen, places);
  await until(() => document.querySelector('#said').textContent === 'There it is.');
  await idle();
  await angles(180, -90);
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints[0].now === 180);
});

test('a held arrow key is one change, and is saved when it rests', async () => {
  const { page } = bench;
  await page.locator('#joint-small_turn').focus();
  const before = await counts();
  const during = await page.locator('#joint-small_turn').evaluate((input) => new Promise((done) => {
    const saves = window.count.saves;
    let i = 0;
    requestAnimationFrame(function frame() {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', repeat: i > 0 }));
      input.stepDown();
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      if (++i < 20) requestAnimationFrame(frame);
      else done(window.count.saves - saves);
    });
  }));
  assert.equal(during, 0);
  await until((n) => window.count.saves > n, before.saves);
  assert.deepEqual(await saved(), [160, -80]);
  await page.click('#undo');
  await angles(180, -90);
  assert.deepEqual(bench.errors, []);
});
