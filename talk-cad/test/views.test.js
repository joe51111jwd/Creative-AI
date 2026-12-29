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

test('"show me the other side" goes to the opposite side and back, also after a turn by hand', async () => {
  await press('Front');
  await turnsTo('front', 'Front');
  const from = bench.asked.length;
  for (const [words, side] of [['Show me the other side.', 'back'], ['Show me the other side.', 'front'], ['Look at it from the top.', 'top'], ['Turn the model around.', 'bottom'], ['Flip the model over.', 'top'], ['Turn the model upside down.', 'bottom'], ['Show me the front.', 'front'], ['Show me underneath.', 'bottom'], ['Go back to the normal view.', null], ['Show me the other side.', 'back']]) {
    await speak(words);
    if (side) await turnsTo(side, words);
  }
  await bench.page.waitForTimeout(700); // longer than a turn takes
  await bench.page.hover('#view');
  await bench.page.mouse.down();
  const { x, y } = await bench.page.locator('#view').evaluate((el) => (({ left, top, width, height }) => ({ x: left + width / 2, y: top + height / 2 }))(el.getBoundingClientRect()));
  await bench.page.mouse.move(x + 30, y, { steps: 5 });
  await bench.page.mouse.up();
  assert.notEqual(await seen(), LABELS.back, 'turned by hand');
  await speak('Show me the other side.');
  await turnsTo('front', 'after a turn by hand');
  await bench.page.waitForTimeout(1500); // longer than it waits before asking about words
  await idle();
  assert.equal(bench.asked.length, from);
});

test('"show me the right" turns it without a request to Claude', async () => {
  await press('Front');
  await turnsTo('front', 'Front');
  const from = bench.asked.length;
  await speak('Show me the right.');
  await turnsTo('right', 'Show me the right.');
  await bench.page.waitForTimeout(1500); // longer than it waits before asking about words
  await idle();
  assert.equal(bench.asked.length, from);
});

const sent = (words) => bench.asked.some((a) => a.prompt.split('NEW words:\n')[1]?.includes(words));
async function reaches(words) {
  const end = Date.now() + 9000;
  while (!sent(words) && Date.now() < end) await bench.page.waitForTimeout(50);
  assert.ok(sent(words), `${words} went to Claude`);
  await idle();
}

const press = (name) => bench.page.locator('#angles').getByRole('button', { name, exact: true }).click();
const sees = (side, ...more) => [{ say: 'Noted.' }, { seen: [{ picture: 1, side, open: false, pieces: ['body'], sure: true }] }, ...more];
async function answered(words, answer) {
  bench.answers = [answer];
  await speak(words);
  await reaches(words);
  assert.equal(bench.answers.length, 0, 'the answer was given');
  await bench.page.waitForTimeout(700); // longer than a turn takes
}
// How far the height label stands from the middle: it grows with the part only while the zoom stays.
const reach = () => bench.page.evaluate(() => {
  const [pane, label] = ['#pane', '.dim:nth-child(3)'].map((sel) => document.querySelector(sel).getBoundingClientRect());
  return Math.abs(label.left + label.width / 2 - pane.left - pane.width / 2);
});

test('a side seen in a picture and a rebuild leave the view alone after a button was pressed', async () => {
  await press('Back');
  await turnsTo('back', 'Back');
  await bench.page.waitForTimeout(700);
  const before = await reach();
  await answered('that corner is a bit rounder', sees('front', { param: 'w', value: 120, source: 'guess' }));
  await dimsAre('120 mm', '40 mm', '30 mm');
  await bench.page.waitForTimeout(700);
  assert.equal(await seen(), LABELS.back);
  const after = await reach();
  assert.ok(after > before * 1.5, `the zoom stayed: ${before} to ${after}`);
});

test('after the wait a side seen in a picture turns it again', async () => {
  await bench.page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 20000;
  });
  await answered('the other corner is rounder too', sees('front'));
  await turnsTo('front', 'after the wait');
});

test('naming the side that is shown turns it at once and ends the wait', async () => {
  await press('Back');
  await turnsTo('back', 'Back');
  await speak("Here's the front");
  await turnsTo('front', "Here's the front");
  await reaches("Here's the front");
  await bench.page.evaluate(() => (window.side = 1));
  await bench.page.waitForTimeout(300);
  await answered('this corner is a bit flatter', sees('left'));
  await turnsTo('left', 'seen in the next picture');
});

test('zooming with the mouse holds the view too', async () => {
  await bench.page.hover('#view');
  await bench.page.mouse.wheel(0, -200);
  await answered('that corner is a bit sharper', sees('back'));
  assert.equal(await seen(), LABELS.left);
});

test('"zoom in" and "zoom out" change the size of the view and nothing else, without a request to Claude', async () => {
  await press('Front');
  await turnsTo('front', 'Front');
  await bench.page.waitForTimeout(700);
  const whole = await reach();
  const from = bench.asked.length;
  const shows = async (times, how) => {
    await bench.page.waitForTimeout(700); // longer than a glide takes
    const now = (await reach()) / whole;
    assert.ok(Math.abs(now / times - 1) < 0.03, `${how}: ${now} times as large, not ${times}`);
    assert.equal(await seen(), LABELS.front, how);
  };
  for (const [words, times] of [['Zoom in.', 1.5], ['Zoom out.', 1], ['Zoom in a bit.', 1.2], ['Zoom out a bit.', 1], ['Closer.', 1.5], ['Zoom in more.', 2.25], ['Zoom out a lot.', 2 / 3], ['Zoom in a lot.', 2.25], ['Zoom way out.', 2 / 3], ['Zoom way in.', 2.25]]) {
    await speak(words);
    await shows(times, words);
  }
  await speak('Zoom out.');
  await speak('Zoom out.');
  await shows(1, 'two in quick succession');
  for (let i = 0; i < 12; i++) await speak('Zoom out.');
  await shows(1 / 4, 'the far end');
  for (let i = 0; i < 12; i++) await speak('Zoom in.');
  await shows(16, 'the near end');
  await speak('Show me the front.');
  await shows(1, 'the whole front');

  await speak('Reset the view.');
  await bench.page.waitForTimeout(700);
  const corner = await reach();
  await speak('Zoom in.');
  await bench.page.waitForTimeout(700);
  assert.ok((await reach()) > corner * 1.4);
  await speak('Reset the view.');
  await bench.page.waitForTimeout(1500); // longer than it waits before asking about words
  assert.ok(Math.abs((await reach()) / corner - 1) < 0.03, 'the whole part again');
  await idle();
  assert.equal(bench.asked.length, from);
});

test('a spoken zoom holds the view like one by hand', async () => {
  await press('Left');
  await turnsTo('left', 'Left');
  await bench.page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 20000;
  });
  await speak('Zoom in.');
  await answered('that corner is a bit softer', sees('back'));
  assert.equal(await seen(), LABELS.left);
});

const focus = () => bench.page.focus('#view');
const settled = () => bench.page.waitForTimeout(700); // longer than a turn takes
const key = async (name, times = 1) => {
  for (let i = 0; i < times; i++) await bench.page.keyboard.press(name);
};
const labels = () => bench.page.evaluate(() => [...document.querySelectorAll('.dim')].map((el) => el.style.transform).join());

test('the arrow keys turn the view like a drag, + and - zoom it, and 0 goes back to the corner view', async () => {
  assert.match(await bench.page.getAttribute('#view', 'aria-label'), /Drag or use the arrow keys to turn it\./);
  await press('From the corner');
  await settled();
  const corner = await labels();
  // The bottom view has the back edge at the top, so it is reached upright from the back.
  for (const [from, name, side] of [['Front', 'ArrowLeft', 'right'], ['Front', 'ArrowRight', 'left'], ['Back', 'ArrowUp', 'bottom'], ['Front', 'ArrowDown', 'top']]) {
    await press(from);
    await settled();
    const before = await labels();
    await focus();
    await key(name);
    await settled();
    assert.notEqual(await labels(), before, `one ${name}`);
    await key(name, 8);
    await turnsTo(side, `nine times ${name}`);
  }
  await key('ArrowDown', 3);
  await settled();
  assert.equal(await seen(), LABELS.top, 'it does not go over the top');

  await press('Front');
  await settled();
  await focus();
  const whole = await reach();
  for (const [name, times] of [['+', 1.2], ['=', 1.44], ['-', 1.2], ['-', 1]]) {
    await key(name);
    await settled();
    const now = (await reach()) / whole;
    assert.ok(Math.abs(now / times - 1) < 0.03, `${name}: ${now} times as large, not ${times}`);
  }
  await key('0');
  await settled();
  assert.equal(await labels(), corner);
});

test('only the keys the view uses are kept from the page, and Ctrl and Z still undoes', async () => {
  const before = await labels();
  const kept = (names, held = {}) => bench.page.evaluate(([names, held]) => names.filter((key) => !document.querySelector('#view').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held }))), [names, held]);
  const used = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '0'];
  for (const held of ['ctrlKey', 'metaKey', 'altKey']) assert.deepEqual(await kept(used, { [held]: true }), [], held);
  assert.deepEqual(await kept(['Tab', ' ', 'PageDown', 'a', '1']), []);
  await settled();
  assert.equal(await labels(), before);
  assert.deepEqual(await kept(used), used);

  const sizes = await bench.page.locator('.dim').allTextContents();
  await focus();
  await key('Control+z');
  await until(() => !document.querySelector('#redo').disabled);
  await key('Control+Shift+z');
  await until(() => document.querySelector('#redo').disabled);
  await dimsAre(...sizes);
});

test('a turn with the keys holds the view like one by hand', async () => {
  await press('Front');
  await turnsTo('front', 'Front');
  await settled();
  await bench.page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 20000;
  });
  await focus();
  await key('ArrowLeft');
  await key('ArrowRight');
  await settled();
  const before = await reach();
  await answered('that corner is a bit wider', sees('back', { param: 'w', value: 240, source: 'guess' }));
  await dimsAre('240 mm', '40 mm', '30 mm');
  await settled();
  assert.equal(await seen(), LABELS.front);
  assert.ok((await reach()) > before * 1.5, 'the zoom stayed');
});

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
    await bench.page.locator('#angles').evaluate((el) => el.querySelectorAll('button').forEach((b) => (b.hidden = false)));
    const { model, buttons, wide } = await bench.page.evaluate(() => {
      const box = (el) => (({ left, right, top, bottom }) => ({ left, right, top, bottom, name: el.textContent }))(el.getBoundingClientRect());
      return { model: box(document.querySelector('#model')), buttons: [...document.querySelectorAll('#angles button')].map(box), wide: document.documentElement.scrollWidth };
    });
    assert.ok(wide <= width, `the page is ${wide} wide in ${width}`);
    assert.equal(buttons.length, 12);
    for (const b of buttons) {
      assert.ok(b.left >= model.left && b.right <= model.right && b.top >= model.top && b.bottom <= model.bottom, `${b.name} is cut off at ${width}`);
      assert.ok(b.right - b.left >= 44 && b.bottom - b.top >= 44, `${b.name} is small at ${width}`);
    }
    if (process.env.SHOTS) await bench.page.screenshot({ path: `${process.env.SHOTS}/${width}.png` });
  }
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
