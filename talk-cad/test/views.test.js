// Turning the model to a side by button or by voice, without asking Claude.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, until } from './page.js';

openPage(steadyCamera);

// Where the width, depth and height labels sit across the pane tells the sides apart:
// one of the three is seen end on and hidden, and another swaps sides when seen from opposite.
const LABELS = {
  front: 'width middle, height left',
  back: 'width middle, height right',
  right: 'depth middle, height left',
  left: 'depth middle, height right',
  top: 'width middle, depth right',
  bottom: 'width middle, depth left',
};
const seen = () => bench.page.evaluate(() => {
  const pane = document.querySelector('#pane').getBoundingClientRect();
  const middle = pane.left + pane.width / 2;
  return [...document.querySelectorAll('.dim')].map((el, i) => {
    if (el.hidden) return null;
    const r = el.getBoundingClientRect();
    const off = r.left + r.width / 2 - middle;
    return `${['width', 'depth', 'height'][i]} ${Math.abs(off) < 2 ? 'middle' : off < 0 ? 'left' : 'right'}`;
  }).filter(Boolean).join(', ');
});
async function turnsTo(side, how) {
  const end = Date.now() + 5000;
  while ((await seen()) !== LABELS[side] && Date.now() < end) await bench.page.waitForTimeout(50);
  assert.equal(await seen(), LABELS[side], how);
}

test('a part is built live', async () => {
  bench.answers = [[{ say: 'A block.' }, { param: 'w', value: 60, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 'w', h: 40 } } }]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a plain block.');
  await dimsAre('60 mm', '40 mm', '30 mm');
  await idle();
});

test('each button turns the model to its side', async () => {
  for (const [name, side] of [['Front', 'front'], ['Back', 'back'], ['Side', 'right'], ['Left', 'left'], ['Top', 'top'], ['Bottom', 'bottom']]) {
    await bench.page.locator('#angles').getByRole('button', { name, exact: true }).click();
    await turnsTo(side, name);
  }
});

test('each phrase turns it too, and none goes to Claude', async () => {
  const said = [
    ['Show me the back.', 'back'], ['Show me the left side.', 'left'], ['Show me the bottom.', 'bottom'],
    ['Show me the front.', 'front'], ['Show me the underside.', 'bottom'], ['Show me the side.', 'right'],
    ['Okay, show me the back of the model.', 'back'], ['Show me the left side of the model.', 'left'], ['Show me the bottom of the model.', 'bottom'],
    ['Show me the top.', 'top'], ['Show me the underside of the model.', 'bottom'], ['Show me the left view.', 'left'],
  ];
  for (const [words, side] of said) {
    await speak(words);
    await turnsTo(side, words);
  }
  await bench.page.waitForTimeout(1500); // longer than it waits before asking about words
  await idle();
  assert.deepEqual(bench.asked.filter((a) => /show me the/i.test(a.prompt.split('NEW words:\n')[1] ?? '')), []);
});

test('the buttons fit beside the camera and on a phone', async () => {
  for (const [width, height] of [[1360, 850], [390, 844]]) {
    await bench.page.setViewportSize({ width, height });
    await bench.page.locator('#compare').evaluate((el) => (el.hidden = false));
    const { model, buttons, wide } = await bench.page.evaluate(() => {
      const box = (el) => (({ left, right, top, bottom }) => ({ left, right, top, bottom, name: el.textContent }))(el.getBoundingClientRect());
      return { model: box(document.querySelector('#model')), buttons: [...document.querySelectorAll('#angles button')].map(box), wide: document.documentElement.scrollWidth };
    });
    assert.ok(wide <= width, `the page is ${wide} wide in ${width}`);
    assert.equal(buttons.length, 9);
    for (const b of buttons) {
      assert.ok(b.left >= model.left && b.right <= model.right && b.top >= model.top && b.bottom <= model.bottom, `${b.name} is cut off at ${width}`);
      assert.ok(b.right - b.left >= 44 && b.bottom - b.top >= 44, `${b.name} is small at ${width}`);
    }
    if (process.env.SHOTS) await bench.page.screenshot({ path: `${process.env.SHOTS}/${width}.png` });
  }
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
