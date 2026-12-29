// A model of several pieces taken apart and put together, by button and by voice.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage();

const CASE = [
  { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 60, h: 40 } },
  { id: 'space', type: 'extrude', op: 'cut', at: [0, 0, 3], depth: 27, shape: { kind: 'rect', w: 54, h: 34 } },
  { id: 'cover', type: 'extrude', group: 'lid', at: [0, 0, 30], depth: 4, shape: { kind: 'rect', w: 60, h: 40 } },
  { id: 'marble', type: 'sphere', group: 'ball', at: [0, 0, 15], d: 16 },
];
const wordsSent = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;
const pressed = (on) => until((want) => document.querySelector('#apart').getAttribute('aria-pressed') === want, String(on));
const sizesShown = () => bench.page.locator('.dim:visible').count();
const saved = () => bench.page.evaluate(() => JSON.stringify([JSON.parse(localStorage.getItem('talk-cad')).part, localStorage.getItem('talk-cad-undo'), document.querySelector('#undo').disabled, document.querySelector('#redo').disabled]));

// The boxes around the pieces as they are drawn, once they rest. Empty while the model is in one.
async function drawn() {
  const read = () => bench.page.evaluate(() => window.stage.children.filter((o) => o.isGroup && o.name && o.visible).map((o) => {
    const { geometry } = o.children[0];
    const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = geometry.drawRange.start; i < geometry.drawRange.start + geometry.drawRange.count; i++) {
      const at = geometry.index.getX(i);
      ['x', 'y', 'z'].forEach((k, n) => {
        const v = geometry.attributes.position.array[at * 3 + n] + o.position[k];
        box[0][n] = Math.min(box[0][n], v);
        box[1][n] = Math.max(box[1][n], v);
      });
    }
    return { name: o.name, box };
  }));
  for (let last = await read(), i = 0; i < 40; i++) {
    await wait(150);
    const now = await read();
    if (JSON.stringify(now) === JSON.stringify(last)) return now;
    last = now;
  }
  throw new Error('the pieces never came to rest');
}

async function isApart(...names) {
  await pressed(true);
  assert.equal(await bench.page.locator('#apart').textContent(), 'Put together');
  const pieces = await drawn();
  assert.deepEqual(pieces.map((p) => p.name).sort(), names.sort());
  pieces.forEach((a, i) => pieces.slice(i + 1).forEach((b) => {
    assert.ok([0, 1, 2].some((k) => a.box[1][k] < b.box[0][k] || b.box[1][k] < a.box[0][k]), `${a.name} and ${b.name} overlap`);
  }));
  assert.equal(await sizesShown(), 0);
  return pieces;
}
async function isTogether() {
  await pressed(false);
  assert.equal(await bench.page.locator('#apart').textContent(), 'Take apart');
  assert.deepEqual(await drawn(), []);
  assert.ok(await sizesShown() > 0);
}

test('a part in one piece has no button', async () => {
  // The scene of the page's own view, caught when something is next added to it.
  await bench.page.evaluate(async () => {
    const { Scene } = await import('/vendor/three.js');
    const proto = Object.getPrototypeOf(Scene.prototype);
    const { add } = proto;
    proto.add = function (...list) {
      if (this.isScene && this.environment) window.stage = this;
      return add.apply(this, list);
    };
  });
  bench.answers = [[{ say: 'A case.' }, ...CASE.slice(0, 2).map((feature) => ({ feature }))]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is an open case.');
  await dimsAre('60 mm', '40 mm', '30 mm');
  await idle();
  assert.equal(await bench.page.locator('#apart').isVisible(), false);
  for (const words of ['Exploded view', 'Put everything back together']) {
    const from = wordsSent();
    bench.answers = [[{ say: 'It is all one piece.' }]];
    await speak(words);
    for (let i = 0; i < 60 && wordsSent() === from; i++) await wait(150);
    assert.equal(wordsSent(), from + 1, `"${words}" goes to Claude`);
    await idle();
  }
  bench.answers = [[{ say: 'A lid and a ball.' }, ...CASE.slice(2).map((feature) => ({ feature }))]];
  await speak('It has a lid, and a ball in it.');
  await dimsAre('60 mm', '40 mm', '34 mm');
  await idle();
  await bench.page.locator('#apart').waitFor();
});

test('the button and each sentence take it apart and put it together, and nothing is stored', async () => {
  await wait(600);
  const [from, before] = [wordsSent(), await saved()];
  await bench.page.click('#apart');
  const pieces = await isApart('fixed', 'lid', 'ball');
  const low = (name) => pieces.find((p) => p.name === name).box[0][2];
  assert.ok(low('lid') > low('ball') && low('ball') > 30, 'the ball is above the case and the lid above the ball');
  if (process.env.SHOTS) await bench.page.screenshot({ path: `${process.env.SHOTS}/apart.png` });
  await bench.page.click('#apart');
  await isTogether();
  for (const [out, back] of [['Take it apart.', 'Put it together.'], ['Pull it apart', 'Put it back together'], ['Show me the pieces', 'Put it together'],
    ['Exploded view', 'Assemble it'], ['Show me an exploded view', 'Put it all together'], ['Explode it', 'Put everything back together'], ['Explode the model', 'Put the pieces back together'],
    ['Take the model apart', 'Assemble it'], ['Take everything apart', 'Put it all together'], ['Spread the pieces out', 'Put everything back together'], ['Disassemble it', 'Put the pieces back together']]) {
    await speak(out);
    await isApart('fixed', 'lid', 'ball');
    await speak(back);
    await isTogether();
  }
  assert.equal(await saved(), before);
  assert.equal(wordsSent(), from, 'none of it went to Claude');
});

test('it stays apart through a rebuild, and "put it back" is still redo', async () => {
  await bench.page.click('#apart');
  await isApart('fixed', 'lid', 'ball');
  bench.answers = [[{ say: 'A bigger ball.' }, { feature: { ...CASE[3], d: 24 } }]];
  await speak('The ball is twenty four across.');
  const wide = async () => {
    const { box } = (await isApart('fixed', 'lid', 'ball')).find((p) => p.name === 'ball');
    return Math.round(box[1][2] - box[0][2]);
  };
  await until(() => window.stage.children.some((o) => o.name === 'ball' && o.children[0].geometry.attributes.position.array.some((v, i) => i % 3 === 0 && Math.abs(v) > 11 && Math.abs(v) < 13)));
  await idle();
  assert.equal(await wide(), 24);
  await speak('Undo');
  await wait(800);
  assert.equal(await wide(), 16);
  await speak('Put it back');
  await wait(800);
  assert.equal(await wide(), 24);
});

test('Inside puts it together first, and taking it apart closes the cut', async () => {
  const inside = () => bench.page.getAttribute('#inside', 'aria-pressed');
  await bench.page.click('#inside');
  await isTogether();
  assert.equal(await inside(), 'true');
  await bench.page.click('#apart');
  await isApart('fixed', 'lid', 'ball');
  assert.equal(await inside(), 'false');
});

test('it goes together when one group is left, and for a new part', async () => {
  await bench.page.evaluate(() => (document.querySelector('#steps-box').open = true));
  const hide = (id) => bench.page.locator(`#steps li[data-step="${id}"]`).getByRole('button', { name: 'Hide', exact: true }).click();
  await hide('marble');
  await until(() => !window.stage.children.some((o) => o.name === 'ball'));
  await isApart('fixed', 'lid');
  await hide('cover');
  await bench.page.locator('#apart').waitFor({ state: 'hidden' });
  await isTogether();
  await bench.page.click('#undo');
  await bench.page.locator('#apart').waitFor();
  await isTogether();
  await bench.page.click('#apart');
  await pressed(true);
  await bench.page.click('#new');
  await pressed(false);
  await bench.page.locator('#apart').waitFor({ state: 'hidden' });
});

test('without motion the pieces are there at once', async () => {
  await bench.page.emulateMedia({ reducedMotion: 'reduce' });
  await bench.page.click('#undo');
  await bench.page.locator('#apart').waitFor();
  const at = await bench.page.evaluate(() => {
    document.querySelector('#apart').click();
    return window.stage.children.find((o) => o.name === 'lid').position.z;
  });
  assert.ok(at > 0);
  await isApart('fixed', 'lid');
  assert.equal(await bench.page.evaluate(() => window.stage.children.find((o) => o.name === 'lid').position.z), at);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
