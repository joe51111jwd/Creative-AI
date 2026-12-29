// A piece on a joint is moved by dragging the piece itself in the 3D view.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage();
const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const slider = () => bench.page.locator('#joints [type=range]');
const now = async () => Number(await slider().inputValue());
const nowIs = (want) => until((w) => document.querySelector('#joints [type=range]').value === w, String(want));
const undo = () => bench.page.click('#undo');
// Where the labels sit: elsewhere once the view is turned or framed again.
const place = () => bench.page.evaluate(() => [...document.querySelectorAll('.dim')].map((d) => d.style.transform).join());
// The same once the view has come to rest, which takes a slow computer longer.
async function placeAtRest() {
  let was;
  let is = await place();
  for (let i = 0; i < 20 && is !== was; i++) {
    await wait(500);
    [was, is] = [is, await place()];
  }
  return is;
}
const cursor = () => bench.page.evaluate(() => getComputedStyle(document.querySelector('#view')).cursor);

// The middle of the view, where the top of the part is seen, or a place beside the part.
async function spot(beside = false) {
  const { x, y, width, height } = await bench.page.locator('#view').boundingBox();
  return beside ? [x + 20, y + height - 20] : [x + width / 2, y + height / 2];
}
async function press([x, y]) {
  await bench.page.mouse.move(x, y);
  await bench.page.mouse.down();
  return (dx, dy) => bench.page.mouse.move(x + dx, y + dy, { steps: 5 });
}

test('a box with a lid is built', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[
    { param: 'deep', value: 40, source: 'said' },
    block('box', 40, 'deep', 16), block('lid', 40, 'deep', 4, { group: 'lid', at: [0, 0, 16] }),
    { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 'deep/2', 16], min: 0, max: 100, now: 0 } },
  ]];
  await speak('It is a box with a lid.');
  await dimsAre('40 mm', '40 mm', '20 mm');
  await idle();
});

test('dragging the lid upwards opens it without moving the view, and one undo closes it', async () => {
  const before = await placeAtRest();
  const to = await press(await spot());
  await to(0, -120);
  await until(() => Number(document.querySelector('#joints [type=range]').value) > 10);
  await until(() => parseFloat(document.querySelectorAll('.dim')[2].textContent) > 25);
  await to(0, 0);
  await nowIs(0);
  await dimsAre('40 mm', '40 mm', '20 mm');
  assert.equal(await placeAtRest(), before, 'the view stayed where it was');
  await to(0, -120);
  await until(() => Number(document.querySelector('#joints [type=range]').value) > 10);
  await bench.page.mouse.up();
  await undo();
  await nowIs(0);
  await dimsAre('40 mm', '40 mm', '20 mm');
});

test('it opens from the front too, where the hinge lies flat across the screen, and stops at its ends', async () => {
  await bench.page.locator('#angles').getByRole('button', { name: 'Front', exact: true }).click();
  await wait(600);
  const { height } = await bench.page.locator('#view').boundingBox();
  const [x, y] = await spot();
  // The lid is the top fifth of a square-on box: find it by its cursor.
  let top = y + 6;
  do {
    top -= 6;
    await bench.page.mouse.move(x, top);
    await wait(50);
  } while (top > y - height / 2 && (await cursor()) !== 'grab');
  assert.equal(await cursor(), 'grab');
  const to = await press([x, top]);
  await to(0, -120);
  await until(() => Number(document.querySelector('#joints [type=range]').value) > 5);
  await to(0, -2000);
  await nowIs(100);
  await to(0, 300);
  await nowIs(0);
  await bench.page.mouse.up();
  await bench.page.click('[data-view=iso]');
  await wait(600);
});

test('dragging beside the part turns the view and leaves the lid alone', async () => {
  const before = await place();
  const to = await press(await spot(true));
  await to(60, -10);
  await bench.page.mouse.up();
  await wait(100);
  assert.notEqual(await place(), before);
  assert.equal(await now(), 0);
  await bench.page.mouse.move(...(await spot(true)));
  await wait(100);
  assert.notEqual(await cursor(), 'grab');
});

test('a drawer slides, by mouse and by touch', async () => {
  await idle();
  await bench.page.click('#new');
  bench.answers = [[
    block('base', 40, 40, 10), block('tray', 40, 40, 10, { group: 'drawer', at: [0, 0, 10] }),
    { joint: { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 30, now: 0 } },
  ]];
  await speak('A chest with a drawer.');
  await dimsAre('40 mm', '40 mm', '20 mm');
  await idle();
  const [x, y] = await spot();
  const to = await press([x, y]);
  await to(-60, 40); // towards the front, as seen from the corner
  await until(() => Number(document.querySelector('#joints [type=range]').value) > 3);
  await until(() => parseFloat(document.querySelectorAll('.dim')[1].textContent) > 43);
  await bench.page.mouse.up();
  await undo();
  await nowIs(0);
  await dimsAre('40 mm', '40 mm', '20 mm');
  await wait(600);

  const finger = await bench.page.context().newCDPSession(bench.page);
  const touch = (type, ...touchPoints) => finger.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', { x, y });
  for (let k = 1; k <= 5; k++) await touch('touchMove', { x: x - 12 * k, y: y + 8 * k });
  await touch('touchEnd');
  await until(() => Number(document.querySelector('#joints [type=range]').value) > 3);
  await undo();
  await nowIs(0);
});

test('a piece fastened to the drawer has no slider, and dragging it slides the drawer', async () => {
  await idle();
  await bench.page.click('#new');
  bench.answers = [[
    block('base', 40, 40, 10), block('tray', 40, 40, 10, { group: 'drawer', at: [0, 0, 10] }), block('cover', 40, 40, 4, { group: 'pad', at: [0, 0, 20] }),
    { joint: { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 30, now: 0 } },
    { joint: { id: 'pad_mount', type: 'fixed', group: 'pad', on: 'drawer' } },
  ]];
  await speak('A chest with a drawer and a pad on it.');
  await dimsAre('40 mm', '40 mm', '24 mm');
  await idle();
  assert.equal(await slider().count(), 1);
  const to = await press(await spot());
  await to(-60, 40);
  await until(() => Number(document.querySelector('#joints [type=range]').value) > 3);
  await bench.page.mouse.up();
  await undo();
  await nowIs(0);
  await dimsAre('40 mm', '40 mm', '24 mm');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/ERR_INCOMPLETE_CHUNKED|status of 502|fonts\./.test(e)), []));
