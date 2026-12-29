// The steps and the sliders show the shade that their piece has in the 3D view.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, test, text, until } from './page.js';

openPage();

const block = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
const features = [block('box', 20), block('drawer', 8, { group: 'low_tray', at: [0, 0, -30] }), block('cover', 6, { group: 'top_lid', at: [0, 0, 20] }), block('rim', 3, { group: 'top_lid', at: [0, 0, 26] })];
const joints = [{ id: 'hinge', group: 'top_lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 45 }];
const open = (part) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: { params: {}, joints: [], notes: [], ...part } })) });
const built = (count) => until((n) => document.querySelectorAll('#steps li').length === n && !document.querySelector('#engine').textContent, count);
const press = (id, name) => bench.page.locator(`#steps li[data-step="${id}"]`).getByRole('button', { name, exact: true }).click();

// The name of the shade in each row, null without a swatch, with the piece that the row and its title name.
const rows = () => bench.page.evaluate(async () => {
  const { SHADES } = await import('/src/shades.js');
  const paint = document.createElement('i');
  const css = (color) => ((paint.style.background = color), paint.style.background);
  return Object.fromEntries([...document.querySelectorAll('#steps li, #joints li')].map((row) => {
    const swatch = row.querySelector('.swatch');
    const seen = swatch.getClientRects().length > 0;
    const shade = SHADES.find((s) => css(s.color) === swatch.style.background)?.name;
    return [row.dataset.step ?? row.dataset.joint, seen ? [shade, swatch.title, row.innerText.includes(swatch.title)] : null];
  }));
});

// The shades nearest to the colours in the 3D view, without the few pixels on the edges.
const inView = () => bench.page.evaluate(async () => {
  const { SHADES } = await import('/src/shades.js');
  // Light and shadow change how bright a colour is, but hardly its mix of red, green and blue.
  const mix = (rgb) => rgb.map((v) => v / (rgb[0] + rgb[1] + rgb[2]));
  const known = SHADES.map(({ name, color }) => ({ name, mix: mix([1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))) }));
  const canvas = document.querySelector('#view');
  document.querySelector('[data-view=iso]').click();
  await new Promise((ok) => requestAnimationFrame(ok)); // the view is drawn just before this, and can only be read until the frame ends
  const g = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d');
  g.drawImage(canvas, 0, 0);
  const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
  const count = {};
  let all = 0;
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [...data.subarray(i, i + 3)];
    if (data[i + 3] < 255 || Math.max(...rgb) < 100) continue;
    const off = (k) => Math.hypot(...mix(rgb).map((v, j) => v - k.mix[j]));
    const { name } = known.reduce((a, b) => (off(b) < off(a) ? b : a));
    count[name] = (count[name] ?? 0) + 1;
    all++;
  }
  return Object.keys(count).filter((name) => count[name] > all * 0.03).sort();
});
const viewShows = async (...want) => {
  let got;
  for (let i = 0; i < 40; i++) {
    got = await inView();
    if (got.join() === want.join()) return;
    await bench.page.waitForTimeout(100);
  }
  assert.deepEqual(got, want);
};

test('the slider and the steps of a lid have its colour in the 3D view, and the box another', async () => {
  await until(() => !document.querySelector('#engine').textContent);
  await bench.page.evaluate(() => (document.querySelector('#steps-box').open = true));
  await open({ name: 'Case', features: [features[0], ...features.slice(2)], joints });
  await built(3);
  await viewShows('blue', 'grey');
  const lid = ['blue', 'top lid', true];
  assert.deepEqual(await rows(), { hinge: lid, box: ['grey', 'fixed body', true], cover: lid, rim: lid });
  const slider = bench.page.getByRole('slider', { name: 'hinge', exact: true });
  assert.equal(await slider.evaluate((input) => document.getElementById(input.getAttribute('aria-describedby')).textContent), 'top lid');
});

test('a piece keeps its colour in both when another one goes', async () => {
  await bench.page.click('#new');
  await until(() => !document.querySelector('#steps li') && document.querySelector('#engine').textContent);
  await open({ name: 'Case', features, joints });
  await built(4);
  await viewShows('blue', 'green', 'grey');
  const lid = ['green', 'top lid', true];
  const box = ['grey', 'fixed body', true];
  assert.deepEqual(await rows(), { hinge: lid, box, drawer: ['blue', 'low tray', true], cover: lid, rim: lid });
  await press('drawer', 'Remove');
  await built(3);
  await viewShows('green', 'grey');
  assert.deepEqual(await rows(), { hinge: lid, box, cover: lid, rim: lid });
});

test('the swatches go and come back in the kept rows with the second piece', async () => {
  await bench.page.evaluate(() => (window.kept = document.querySelector('#joints [type=range]')));
  const before = await rows();
  await press('box', 'Hide');
  assert.deepEqual(await rows(), { hinge: null, box: null, cover: null, rim: null });
  await press('box', 'Show');
  assert.deepEqual(await rows(), before);
  assert.ok(await bench.page.evaluate(() => window.kept === document.querySelector('#joints [type=range]')), 'the slider is the same one');
});

const lidWithPost = (y, now) => ({
  name: 'Case', joints: [{ ...joints[0], max: 170, now }],
  features: [features[0], features[2], block('foot', 5, { at: [0, 45, 0], shape: { kind: 'rect', w: 10, h: 60 } }), block('stand', 35, { group: 'post', at: [0, y, 5], shape: { kind: 'rect', w: 10, h: 6 } })],
});
const told = () => until(() => /^The top lid runs into the post at \d+ degrees, its joint allows 170$/.test(document.querySelector('#joints em')?.textContent));
// Typed words are taken as spoken ones are.
const tell = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
const stopButton = () => bench.page.getByRole('button', { name: 'Stop it there' });
const slider = () => bench.page.locator('#joints [type=range]').evaluate((i) => ({ max: Number(i.max), now: Number(i.value) }));

test('a piece that runs into another says so beside its slider, and not in the steps', async () => {
  await open(lidWithPost(45, 150));
  await built(4);
  await told();
  assert.equal(await bench.page.locator('#joints em').isVisible(), true);
  assert.equal(await bench.page.locator('#steps em').count(), 0);
});

test('the place where it runs into the other becomes the end of its joint, by the button or in words, as one undo step', async () => {
  const at = Number(/at (\d+)/.exec(await text('#joints em'))[1]);
  const ways = [() => stopButton().click(), () => tell('stop it there')];
  for (const way of ways) {
    assert.deepEqual(await slider(), { max: 170, now: 150 });
    await way();
    await until((max) => Number(document.querySelector('#joints [type=range]').max) === max, at);
    assert.deepEqual(await slider(), { max: at, now: at });
    assert.equal(await bench.page.locator('#joints em').count(), 0, 'the message goes');
    assert.equal(await stopButton().count(), 0);
    assert.match(await text('#said'), new RegExp(`^The top lid now stops at ${at}`));
    await bench.page.click('#undo');
    await told();
  }
  assert.deepEqual(await slider(), { max: 170, now: 150 });
});

test('an answer that was under way does not take the new end away, whether the piece stood past it or not', async () => {
  for (const now of [0, 150]) {
    const part = lidWithPost(45, now);
    await open(part);
    await until((v) => Number(document.querySelector('#joints [type=range]').value) === v, now);
    await told();
    const held = gate();
    bench.answers.push([{ say: 'The lid gets a new pivot.' }, { wait: held.opened }, { joint: { ...part.joints[0], at: [0, 20, 19] } }, { note: 'The pivot sits lower.' }]);
    const at = Number(/at (\d+)/.exec(await text('#joints em'))[1]);
    await tell('the pivot of the lid sits a little lower');
    await until(() => document.querySelector('#said').textContent === 'The lid gets a new pivot.');
    await stopButton().click();
    held.open();
    await until(() => /sits lower/.test(document.querySelector('#notes').textContent));
    await idle();
    assert.deepEqual(await slider(), { max: at, now: Math.min(now, at) });
  }
});

test('pieces that are in each other from the start get no button', async () => {
  await open(lidWithPost(22, 0));
  await until(() => document.querySelector('#joints [type=range]').value === '0' && !document.querySelector('#joints em'));
  await told();
  assert.equal(await stopButton().count(), 0);
});

test('a single body has no swatches', async () => {
  await open({ name: 'Block', features: [features[0], block('foot', 5, { at: [0, 0, -5] })] });
  await built(2);
  await viewShows('grey');
  assert.deepEqual(await rows(), { box: null, foot: null });
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
