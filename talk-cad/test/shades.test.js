// Each piece has its own shade in the 3D view.
import assert from 'node:assert/strict';
import { loadKernel } from './load-kernel.js';
import { bench, openPage, test } from './page.js';

openPage();

// A block 20 mm wide. With one at each end, a third in the middle leaves the view as it is.
const piece = (id, x, group) => ({ id, type: 'extrude', at: [x, 0, 0], depth: 10, shape: { kind: 'rect', w: 20, h: 40 }, ...(group && { group }) });
const [base, lid, pin] = [piece('base', -40), piece('lid', 40, 'lid'), piece('pin', 0, 'pin')];

async function meshOf(...features) {
  const out = (await loadKernel()).build({ params: {}, features });
  assert.deepEqual(out.problems.filter((p) => p.level === 'error'), []);
  return { vertices: [...out.vertices], normals: [...out.normals], triangles: [...out.triangles], lines: [...out.lines], box: out.box, groups: out.groups };
}

test('each group has its own light shade, and keeps it when another comes or goes', async () => {
  const two = await meshOf(base, lid);
  const three = await meshOf(base, pin, lid);
  const got = await bench.page.evaluate(async ({ two, three, plain }) => {
    const { createViewer } = await import('/src/viewer.js');
    const pane = document.body.appendChild(document.createElement('div'));
    pane.style.cssText = 'position:relative;width:400px;height:300px';
    const [canvas, ruler] = [0, 1].map(() => pane.appendChild(document.createElement('canvas')));
    const viewer = createViewer({ canvas, ruler, labels: pane.appendChild(document.createElement('div')) });
    const frame = () => new Promise((ok) => requestAnimationFrame(ok));
    // The colours of the left, middle and right block from above, in their front half.
    const seen = async (m) => {
      if (m) viewer.show({ ...m, empty: false, vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), lines: new Float32Array(m.lines) });
      viewer.look('top', true);
      await frame(); // the view is drawn just before this, and can only be read until the frame ends
      const g = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d');
      g.drawImage(canvas, 0, 0);
      return [-0.28, 0, 0.28].map((x) => [...g.getImageData(Math.round(canvas.width * (0.5 + x)), Math.round(canvas.height * 0.6), 1, 1).data]);
    };
    await seen(two);
    for (let i = 0; i < 5; i++) await frame();
    const out = { two: await seen(two), three: await seen(three), again: await seen(two), plain: await seen(plain) };
    await seen(two);
    viewer.setInside(true);
    out.cut = await seen();
    viewer.setInside(false);
    out.closed = await seen();
    return out;
  }, { two, three, plain: { ...two, groups: undefined } });

  const apart = (a, b) => Math.max(...[0, 1, 2].map((k) => Math.abs(a[k] - b[k])));
  const [grey, , shade] = got.two;
  assert.ok(apart(grey, shade) > 25, `two shades: ${JSON.stringify(got.two)}`);
  assert.deepEqual([got.three[0], got.three[2]], [grey, shade], 'both stay when a third comes');
  for (const other of [grey, shade]) assert.ok(apart(got.three[1], other) > 25, `a third shade: ${JSON.stringify(got.three)}`);
  for (const colour of got.three) assert.ok(colour[3] === 255 && Math.max(...colour.slice(0, 3)) > 150, `light: ${colour}`);
  assert.deepEqual(got.again, got.two, 'and when it goes');
  assert.deepEqual([got.plain[0], got.plain[2]], [grey, grey], 'one grey for a mesh that names no groups');
  assert.deepEqual(got.cut[0], got.cut[2], 'cut open, every piece shows the one colour of the cut');
  for (const whole of [grey, shade]) assert.ok(apart(got.cut[0], whole) > 25, `the colour of the cut: ${got.cut[0]}`);
  assert.deepEqual(got.closed, got.two);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
