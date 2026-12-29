// Turning the model to a side by button, by voice, or by saying which side of the part is shown.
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

const sent = (words) => bench.asked.some((a) => a.prompt.split('NEW words:\n')[1]?.includes(words));
async function reaches(words) {
  const end = Date.now() + 9000;
  while (!sent(words) && Date.now() < end) await bench.page.waitForTimeout(50);
  assert.ok(sent(words), `${words} went to Claude`);
  await idle();
}

test('saying which side is shown turns the model to it, and Claude still hears it', async () => {
  await bench.page.locator('#angles').getByRole('button', { name: 'Front', exact: true }).click();
  await turnsTo('front', 'Front');
  for (const [words, side] of [["Oh also let's check out the bottom", 'bottom'], ["That's more the back", 'back'], ['This is the left side', 'left'], ['This is the right side', 'right'], ["Let's look at the top", 'top'], ['Here is the front', 'front']]) {
    await speak(words);
    await turnsTo(side, words);
    await reaches(words);
  }
});

test('words that show no side leave the view alone', async () => {
  for (const words of ['Right', 'the back hinge is loose', "That's the side profile", 'holes', 'next']) {
    await speak(words);
    await bench.page.waitForTimeout(700); // longer than a turn takes
    assert.equal(await seen(), LABELS.front, words);
  }
  await reaches('the back hinge is loose');
});

test('a side they name while dragging the model does not pull it away', async () => {
  await bench.page.hover('#view');
  await bench.page.mouse.down();
  await speak("Let's check out the bottom");
  await bench.page.waitForTimeout(700);
  assert.equal(await seen(), LABELS.front);
  await bench.page.mouse.up();
  await speak("Let's check out the bottom");
  await turnsTo('bottom', 'after letting go');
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
