// A piece is lifted out of its place by dragging it in the 3D view, and put back.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, test, until, wait } from './page.js';

openPage();

const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const button = () => bench.page.locator('#put-back');
const wordsSent = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;
const saved = () => bench.page.evaluate(() => JSON.stringify([JSON.parse(localStorage.getItem('talk-cad')).part, localStorage.getItem('talk-cad-undo'), document.querySelector('#undo').disabled]));
const place = () => bench.page.evaluate(() => [...document.querySelectorAll('.dim')].map((d) => d.style.transform).join());
// Where each piece stands from its place, as [x, y, z] and how far it is turned. Empty while the model is in one.
const stands = async () => {
  await wait(100);
  return bench.page.evaluate(() => Object.fromEntries(window.stage.children.filter((o) => o.isGroup && o.name && o.visible)
    .map((o) => [o.name, { at: o.position.toArray(), turned: 2 * Math.acos(Math.min(1, Math.abs(o.quaternion.w))) }])));
};
const HOME = { at: [0, 0, 0], turned: 0 };

// From the front, the place on the screen of a point of a model that is `wide` and `high`, and the pixels in a mm.
async function front(wide, high) {
  await bench.page.click('[data-view=front]');
  await wait(600);
  const { x, y, width, height } = await bench.page.locator('#view').boundingBox();
  const scale = 0.7 * Math.min(width / wide, height / high);
  return { scale, spot: (mx, mz) => [x + width / 2 + mx * scale, y + height / 2 - (mz - high / 2) * scale] };
}
async function drag([x, y], dx, dy, key) {
  if (key) await bench.page.keyboard.down(key);
  await bench.page.mouse.move(x, y);
  await bench.page.mouse.down();
  await bench.page.mouse.move(x + dx, y + dy, { steps: 6 });
  await bench.page.mouse.up();
  if (key) await bench.page.keyboard.up(key);
}
const near = (a, b, by = 0.5) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test('a case with a hinged lid and two loose pieces is built', async () => {
  await bench.page.evaluate(async () => {
    const { Scene } = await import('/vendor/three.js');
    const proto = Object.getPrototypeOf(Scene.prototype);
    const { add } = proto;
    proto.add = function (...list) {
      if (this.isScene && this.environment) window.stage = this;
      return add.apply(this, list);
    };
  });
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[
    block('case', 60, 40, 20), block('cover', 60, 40, 4, { group: 'lid', at: [0, 0, 20] }),
    block('foam', 20, 20, 20, { group: 'foam_insert', at: [50, 0, 0] }), block('key', 20, 20, 20, { group: 'key', at: [-50, 0, 0] }),
    { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 100, now: 0 } },
  ]];
  await speak('It is a case with a lid and two loose pieces.');
  await until(() => document.querySelector('.dim').textContent === '120 mm');
  await idle();
  await wait(600);
  assert.equal(await button().isVisible(), false);
});

test('a loose piece is dragged out and turned, and nothing else changes', async () => {
  const { scale, spot } = await front(120, 24);
  const [before, view] = [await saved(), await place()];
  await drag(spot(50, 10), 0, 0);
  assert.equal(await button().isVisible(), false, 'a click lifts nothing');
  await drag(spot(50, 10), 40, -100);
  let now = await stands();
  near(now.foam_insert.at[0], 40 / scale);
  near(now.foam_insert.at[1], 0);
  near(now.foam_insert.at[2], 100 / scale);
  assert.equal(now.foam_insert.turned, 0);
  await button().waitFor();
  const out = spot(50 + 40 / scale, 10 + 100 / scale); // the middle of the piece where it is now
  await drag(out, 60, 0, 'Shift');
  now = await stands();
  near(now.foam_insert.turned, 0.6, 0.02);
  // About its own middle: that has not moved.
  const [x, y] = [now.foam_insert.at[0], now.foam_insert.at[1]];
  near(x + 50 * Math.cos(0.6), 50 + 40 / scale);
  near(y + 50 * Math.sin(0.6), 0);
  for (const other of ['fixed', 'lid', 'key']) assert.deepEqual(now[other], HOME, other);
  if (process.env.SHOTS) await bench.page.screenshot({ path: `${process.env.SHOTS}/lift.png` });
  assert.equal(await saved(), before);
  assert.equal(await place(), view, 'the view stayed where it was');
});

test('the button and the words bring it back, and only the piece that is named', async () => {
  const [from, before] = [wordsSent(), await saved()];
  await button().click();
  assert.deepEqual(await stands(), {});
  assert.equal(await button().isVisible(), false);
  const { spot } = await front(120, 24);
  await drag(spot(50, 10), 0, -100);
  await drag(spot(-50, 10), 0, -100);
  await speak('Put the insert back.');
  await until(() => window.stage.children.find((o) => o.name === 'foam_insert').position.length() === 0);
  assert.ok((await stands()).key.at[2] > 5);
  await speak('Bring the key back');
  await button().waitFor({ state: 'hidden' });
  assert.deepEqual(await stands(), {});
  await drag(spot(50, 10), 0, -100);
  await button().waitFor();
  await speak('Put it back');
  await button().waitFor({ state: 'hidden' });
  assert.deepEqual(await stands(), {});
  assert.equal(await saved(), before);
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('the fixed body stays and turns the view, and the lid keeps to its hinge', async () => {
  const { spot } = await front(120, 24);
  const view = await place();
  await drag(spot(0, 10), 60, 0);
  await wait(100);
  assert.notEqual(await place(), view);
  assert.deepEqual(await stands(), {});
  await drag((await front(120, 24)).spot(0, 22), 0, -80);
  await until(() => Number(document.querySelector('#joints [type=range]').value) > 5);
  assert.equal(await button().isVisible(), false);
  await bench.page.click('#undo');
  await until(() => document.querySelector('#joints [type=range]').value === '0');
});

test('a piece goes back when its group is gone, and Inside puts all back', async () => {
  let { spot } = await front(120, 24);
  await drag(spot(50, 10), 0, -100);
  await button().waitFor();
  await bench.page.evaluate(() => (document.querySelector('#steps-box').open = true));
  await bench.page.locator('#steps li[data-step="foam"]').getByRole('button', { name: 'Hide', exact: true }).click();
  await button().waitFor({ state: 'hidden' });
  await bench.page.click('#undo');
  await until(() => document.querySelector('.dim').textContent === '120 mm');
  await wait(600);
  assert.deepEqual(await stands(), {});
  ({ spot } = await front(120, 24));
  await drag(spot(50, 10), 0, -100);
  await button().waitFor();
  await bench.page.click('#inside');
  await button().waitFor({ state: 'hidden' });
  assert.deepEqual(await stands(), {});
  await bench.page.click('#inside');
});

test('a drawer pulled past its end comes free, and pushed against its other end it does not', async () => {
  await bench.page.click('#new');
  bench.answers = [[
    block('base', 40, 40, 10), block('tray', 40, 40, 10, { group: 'drawer', at: [0, 0, 10] }),
    { joint: { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: 'X', min: 0, max: 5, now: 0 } },
  ]];
  await speak('A chest with a drawer.');
  await until(() => document.querySelectorAll('.dim')[2].textContent === '20 mm');
  await idle();
  const { scale, spot } = await front(40, 20);
  await drag(spot(0, 15), -100, 0);
  assert.equal(await button().isVisible(), false);
  await drag(spot(0, 15), 5 * scale + 10, 0);
  await until(() => document.querySelector('#joints [type=range]').value === '5');
  assert.equal(await button().isVisible(), false, 'a little past its end is still its end');
  // The model follows the slider once it is built again, and the next drag starts from where it stands.
  const wide = (want) => until((w) => document.querySelector('.dim').textContent === w, want);
  await wide('45 mm');
  await bench.page.click('#undo');
  await until(() => document.querySelector('#joints [type=range]').value === '0');
  await wide('40 mm');
  await drag(spot(0, 15), 5 * scale + 80, -60);
  await button().waitFor();
  await until(() => document.querySelector('#joints [type=range]').value === '5');
  const { drawer, fixed } = await stands();
  near(drawer.at[0], 80 / scale);
  assert.ok(drawer.at[2] > 0);
  assert.deepEqual(fixed, HOME);
  await speak('Put the drawer back.');
  await button().waitFor({ state: 'hidden' });
  assert.equal(await bench.page.locator('#joints [type=range]').inputValue(), '5', 'its joint is left as it was');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
