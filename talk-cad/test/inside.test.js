// The model cut open through its middle, by button and by voice.
import assert from 'node:assert/strict';
import { loadKernel } from './load-kernel.js';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage();

const BOX = [
  { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 60, h: 40 } },
  { id: 'space', type: 'extrude', op: 'cut', at: [0, 0, 3], depth: 24, shape: { kind: 'rect', w: 54, h: 34 } },
  { id: 'rod', type: 'extrude', at: [0, 8, 2], depth: 26, shape: { kind: 'circle', d: 8 } },
];

const pressed = (on) => until((want) => document.querySelector('#inside').getAttribute('aria-pressed') === want, String(on));
const press = (name) => bench.page.locator('#steps li[data-step="rod"]').getByRole('button', { name, exact: true }).click();

// The 3D view once nothing in it moves or fades any more.
async function picture() {
  await wait(300);
  const { x, y, width, height } = await bench.page.locator('#pane').boundingBox();
  const clip = { x: x + 4, y, width: width - 8, height }; // without the edge of the camera picture beside it
  for (let last = null, i = 0; i < 40; i++) {
    const now = await bench.page.screenshot({ clip });
    if (last?.equals(now)) return now.toString('base64');
    last = now;
    await wait(200);
  }
  throw new Error('the view never came to rest');
}
const pixels = (...pictures) => bench.page.evaluateHandle((pictures) => Promise.all(pictures.map(async (data) => {
  const map = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
  const g = new OffscreenCanvas(map.width, map.height).getContext('2d');
  g.drawImage(map, 0, 0);
  return g.getImageData(0, 0, map.width, map.height).data;
})), pictures);
const differing = async (a, b) => (await pixels(a, b)).evaluate(([p, q]) => {
  let n = 0;
  for (let i = 0; i < p.length; i += 4) if ([0, 1, 2].some((k) => Math.abs(p[i + k] - q[i + k]) > 30)) n++;
  return n;
});
// How much of a picture has the orange of the cut.
const orange = async (a) => (await pixels(a)).evaluate(([p]) => {
  let n = 0;
  for (let i = 0; i < p.length; i += 4) if (p[i] > 180 && p[i] - p[i + 1] > 30 && p[i + 1] - p[i + 2] > 40) n++;
  return n;
});

test('"show me the inside" shows the rod in a closed box, and "close the cut" hides it again', async () => {
  bench.answers = [[{ say: 'A closed box.' }, ...BOX.map((feature) => ({ feature }))]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a closed box with a rod in it.');
  await dimsAre('60 mm', '40 mm', '30 mm');
  await idle();
  await bench.page.evaluate(() => (document.querySelector('#steps-box').open = true));
  const closed = await picture();
  await press('Hide');
  assert.ok(await differing(closed, await picture()) < 20, 'closed, the rod does not show');

  const from = bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;
  await speak('Show me the inside.');
  await pressed(true);
  const hollow = await picture();
  assert.ok(await differing(closed, hollow) > 2000, 'the box is open');
  await press('Show');
  const open = await picture();
  if (process.env.SHOTS) await bench.page.screenshot({ path: `${process.env.SHOTS}/inside.png` });
  assert.ok(await differing(hollow, open) > 500, 'the rod shows, and the cut stayed through a rebuild');

  await speak('Close the cut.');
  await pressed(false);
  assert.ok(await differing(closed, await picture()) < 20, 'closed as before');
  assert.equal(bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length, from, 'none of it went to Claude');
});

test('the half nearest to the eye is cut away, from whichever side it is seen', async () => {
  const turn = (view) => bench.page.click(`[data-view="${view}"]`);
  const inside = async (on) => {
    await bench.page.click('#inside');
    await pressed(on);
  };
  for (const view of ['back', 'left', 'top', 'front']) {
    await turn(view);
    const closed = await picture();
    await inside(true);
    const [before, after] = [await orange(closed), await orange(await picture())];
    assert.ok(after - before > 500, `${view}: the cut shows (${before} to ${after})`);
    await inside(false);
    assert.ok(await differing(closed, await picture()) < 20, `${view}: closed as before`);
  }

  await turn('iso');
  const none = await orange(await picture());
  await inside(true);
  const corner = await picture();
  await turn('back');
  assert.ok(await orange(await picture()) - none > 500, 'the cut follows a turn');

  const { x, y, width, height } = await bench.page.locator('#pane canvas').first().boundingBox();
  const [midX, midY] = [x + width / 2, y + height / 2];
  await bench.page.mouse.move(midX - height / 4, midY);
  await bench.page.mouse.down();
  await bench.page.mouse.move(midX + height / 4, midY, { steps: 8 }); // half way round
  assert.ok(await orange(await picture()) - none < 100, 'the cut stays where it is during a drag');
  await bench.page.mouse.up();
  assert.ok(await orange(await picture()) - none > 500, 'and follows when the drag ends');

  await turn('iso');
  assert.ok(await differing(corner, await picture()) < 20, 'the corner view is as it was');
  await inside(false);
});

test('the button and the other phrases do the same, and a new part is closed', async () => {
  await bench.page.click('#inside');
  await pressed(true);
  await bench.page.click('#inside');
  await pressed(false);
  for (const words of ['Cut it open', 'Show me the inside of the model']) {
    await speak(words);
    await pressed(true);
    await speak('Close the cut');
    await pressed(false);
  }
  const from = bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;
  await bench.page.click('#inside');
  await speak('Close it.');
  await pressed(false);
  await wait(1500); // longer than it waits before asking about words
  assert.equal(bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length, from, 'nothing moves on this part, so it closes the cut');
  await bench.page.click('#inside');
  await bench.page.click('#new');
  await pressed(false);
});

test('"look inside" presses the Inside button and sends nothing to Claude', async () => {
  const from = bench.asked.length;
  await pressed(false);
  await speak('Look inside.');
  await pressed(true);
  await wait(1500); // longer than it waits before asking about words
  assert.equal(bench.asked.length, from);
  await bench.page.click('#inside');
  await pressed(false);
});

test('the cut moves along with the model, and the picture for Claude stays whole', async () => {
  const kernel = await loadKernel();
  const [here, there] = [0, 100].map((y) => {
    const out = kernel.build({ params: {}, features: BOX.map((f) => ({ ...f, at: [0, y + (f.at?.[1] ?? 0), f.at?.[2] ?? 0] })) });
    assert.deepEqual(out.problems, []);
    return { vertices: [...out.vertices], normals: [...out.normals], triangles: [...out.triangles], lines: [...out.lines], box: out.box };
  });
  const got = await bench.page.evaluate(async (models) => {
    const { createViewer } = await import('/src/viewer.js');
    const pane = document.body.appendChild(document.createElement('div'));
    pane.style.cssText = 'position:relative;width:400px;height:300px';
    const [canvas, ruler] = [0, 1].map(() => pane.appendChild(document.createElement('canvas')));
    const viewer = createViewer({ canvas, ruler, labels: pane.appendChild(document.createElement('div')) });
    const frame = () => new Promise((ok) => requestAnimationFrame(ok));
    const base64 = async (blob) => btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (b) => String.fromCharCode(b)).join(''));
    const show = (m) => viewer.show({ ...m, empty: false, vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), lines: new Float32Array(m.lines) });
    const seen = async () => {
      viewer.look('iso', true);
      await frame(); // the view is drawn just before this, and can only be read until the frame ends
      const copy = new OffscreenCanvas(canvas.width, canvas.height);
      copy.getContext('2d').drawImage(canvas, 0, 0);
      return base64(await copy.convertToBlob());
    };
    show(models[0]);
    for (let i = 0; i < 5; i++) await frame();
    const whole = await seen();
    const before = await base64(await viewer.sheet());
    viewer.setInside(true);
    const after = await base64(await viewer.sheet());
    const cut = await seen();
    show(models[1]);
    return { whole, before, after, cut, moved: await seen() };
  }, [here, there]);
  assert.equal(got.after, got.before);
  assert.ok(await differing(got.whole, got.cut) > 1000, 'it is cut');
  assert.ok(await differing(got.cut, got.moved) < 100, 'it is cut in the same place after moving');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
