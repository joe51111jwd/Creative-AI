// While a joint is moved by hand its pieces follow on every frame. The engine and the store get only where it comes to rest.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, openPage, test, until, wait } from './page.js';

openPage(() => {
  window.builds = [];
  window.writes = [];
  const { postMessage } = Worker.prototype;
  Worker.prototype.postMessage = function (msg, ...more) {
    if (msg.type === 'build') window.builds.push(performance.now());
    return postMessage.call(this, msg, ...more);
  };
  const { setItem } = Storage.prototype;
  Storage.prototype.setItem = function (k, v) {
    if (k === 'talk-cad') window.writes.push(performance.now());
    return setItem.call(this, k, v);
  };
  const frame = () => new Promise((ok) => requestAnimationFrame(ok));
  // Makes `count` moves, one in each frame, and tells what the page showed and did meanwhile.
  window.follow = async (count, move) => {
    const small = Object.assign(document.createElement('canvas'), { width: 320, height: 200 });
    const look = () => {
      const g = small.getContext('2d');
      g.clearRect(0, 0, 320, 200);
      g.drawImage(document.querySelector('#view'), 0, 0, 320, 200);
      return small.toDataURL();
    };
    const places = () => Object.fromEntries([...document.querySelectorAll('#joints [type=range]')].map((i) => [i.id.replace('joint-', ''), i.valueAsNumber]));
    const seen = [];
    window.builds = [];
    window.writes = [];
    await frame();
    let last;
    for (let i = 1; i <= count; i++) {
      move(i);
      last = performance.now();
      await frame(); // after the view has drawn, as it asked for this frame first
      seen.push({ picture: look(), places: places(), number: document.querySelector('#joints [type=text]').value });
    }
    return { seen, last, builds: window.builds.length, writes: window.writes.length };
  };
});

const kept = () => bench.page.evaluate(() => Object.fromEntries(JSON.parse(localStorage.getItem('talk-cad')).part.joints.map((j) => [j.id, j.now])));
const different = (list) => new Set(list).size;
const closed = async () => {
  await until(() => [...document.querySelectorAll('#joints [type=range]')].every((i) => i.valueAsNumber === 0));
  assert.ok(Object.values(await kept()).every((now) => now === 0), 'the store has the old position too');
};
// Drags the slider of the crank through 20 positions, 4 degrees apart.
const slide = () => bench.page.evaluate(() => {
  const input = document.querySelector('#joint-crank_turn');
  input.dispatchEvent(new PointerEvent('pointerdown'));
  return window.follow(20, (i) => {
    input.value = i * 4;
    input.dispatchEvent(new Event('input'));
  });
});

test('a dragged slider moves the pieces at each of 20 positions, and only the last is built and saved', async () => {
  const part = JSON.parse(readFileSync('test/linkages/engine.json', 'utf8'));
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await bench.page.locator('#joint-crank_turn').waitFor();
  await bench.page.locator('#play').waitFor();
  await wait(1500); // the view has come to rest
  const { seen, last, builds, writes } = await slide();
  assert.deepEqual(seen.map((now) => now.places.crank_turn), Array.from({ length: 20 }, (_, i) => (i + 1) * 4));
  assert.equal(different(seen.map((now) => now.picture)), 20, 'the view shows each position');
  assert.ok(different(seen.map((now) => now.places.piston_slide)) > 15, 'the tied piston goes along');
  assert.equal(different(seen.map((now) => now.number)), 20, 'so does the number');
  assert.deepEqual([builds, writes], [0, 0], 'nothing is built or saved on the way');
  await until(() => window.writes.length && window.builds.length);
  const late = await bench.page.evaluate((from) => Math.max(window.writes[0], window.builds[0]) - from, last);
  assert.ok(late <= 250, `saved ${late} ms after the last move`);
  await wait(400);
  assert.equal(await bench.page.evaluate(() => window.builds.length), 1);
  assert.equal((await kept()).crank_turn, 80);
  await bench.page.click('#undo');
  await closed();
});

test('undo right after a drag brings the old position back', async () => {
  await slide();
  await bench.page.evaluate(() => document.querySelector('#undo').click());
  await closed();
  await wait(400);
  await closed();
});

test('a page that is closed right after a move keeps it', async () => {
  await slide();
  const now = await bench.page.evaluate(() => {
    const input = document.querySelector('#joint-crank_turn');
    for (const value of [81, 82, 83]) { // more than one in a frame: the last still waits to be shown
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    return JSON.parse(localStorage.getItem('talk-cad')).part.joints.find((j) => j.id === 'crank_turn').now;
  });
  assert.equal(now, 83);
  await bench.page.click('#undo');
  await closed();
});

test('a piece dragged in the view follows too, with what is tied to it, and is built once it is let go', async () => {
  const { x, y, width, height } = await bench.page.locator('#view').boundingBox();
  const { mouse } = bench.page;
  await wait(600);
  let spot = null;
  for (let k = 0; k < 81 && !spot; k++) {
    const at = [x + width * (0.3 + 0.05 * (k % 9)), y + height * (0.3 + 0.05 * Math.floor(k / 9))];
    await mouse.move(...at);
    await wait(40);
    if (await bench.page.evaluate(() => document.querySelector('#view').classList.contains('movable'))) spot = at;
  }
  assert.ok(spot, 'there is a piece to take hold of');
  await mouse.down();
  const { seen, builds, writes } = await bench.page.evaluate(([clientX, clientY]) => window.follow(20, (i) => {
    document.querySelector('#view').dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: clientX + i * 3, clientY: clientY + i * 3, bubbles: true }));
  }), spot);
  const moved = Object.keys(seen[0].places).filter((id) => different(seen.map((now) => now.places[id])) > 5);
  assert.ok(moved.length > 1, `these moved: ${moved}`);
  assert.ok(different(seen.map((now) => now.picture)) > 5);
  assert.deepEqual([builds, writes], [0, 0]);
  await mouse.up();
  await until(() => window.writes.length && window.builds.length);
  await bench.page.click('#undo');
  await closed();
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
