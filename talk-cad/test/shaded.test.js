// Each piece in a shade of its own in the 3D view, whole and cut open.
import assert from 'node:assert/strict';
import { loadKernel } from './load-kernel.js';
import { bench, openPage, test } from './page.js';

openPage();

const block = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
const BOX = block('box', 20);
const LID = block('lid', 6, { group: 'lid', at: [0, 0, 20] });

test('a box with a lid shows two colours, also cut open, and a single body one', async () => {
  const kernel = await loadKernel();
  const [single, lidded] = [[BOX], [BOX, LID]].map((features) => {
    const out = kernel.build({ params: {}, features, joints: features.includes(LID) ? [{ id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 45 }] : [] });
    assert.deepEqual(out.problems, []);
    return { groups: out.groups, box: out.box, ...Object.fromEntries(['vertices', 'normals', 'triangles', 'lines'].map((k) => [k, [...out[k]]])) };
  });
  const got = await bench.page.evaluate(async ([single, lidded]) => {
    const { createViewer } = await import('/src/viewer.js');
    const { SHADES } = await import('/src/shades.js');
    const pane = document.body.appendChild(document.createElement('div'));
    pane.style.cssText = 'position:relative;width:400px;height:300px';
    const [canvas, ruler] = [0, 1].map(() => pane.appendChild(document.createElement('canvas')));
    const viewer = createViewer({ canvas, ruler, labels: pane.appendChild(document.createElement('div')) });
    const frame = () => new Promise((ok) => requestAnimationFrame(ok));
    // Light and shadow change how bright a colour is, but hardly its mix of red, green and blue.
    const mix = (rgb) => rgb.map((v) => v / (rgb[0] + rgb[1] + rgb[2]));
    const known = [...SHADES, { name: 'cut', color: '#e0a458' }].map(({ name, color }) => ({ name, mix: mix([1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))) }));
    // How many pixels are of each colour, without the few on the edges.
    const colours = async (m, inside) => {
      viewer.setInside(inside);
      viewer.show({ ...m, empty: false, vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), lines: new Float32Array(m.lines) });
      for (let i = 0; i < 5; i++) await frame();
      viewer.look('iso', true);
      await frame(); // the view is drawn just before this, and can only be read until the frame ends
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
      return Object.fromEntries(Object.entries(count).filter(([, n]) => n > all * 0.03));
    };
    return {
      single: await colours(single, false),
      cut: await colours(lidded, true),
      whole: await colours(lidded, false),
      bare: await colours({ ...lidded, groups: undefined }, false),
    };
  }, [single, lidded]);
  const names = (count) => Object.keys(count).sort();
  assert.deepEqual(names(got.single), ['grey']);
  assert.deepEqual(names(got.whole), ['blue', 'grey']);
  assert.deepEqual(names(got.cut), ['blue', 'cut', 'grey']);
  assert.ok(got.cut.blue < got.whole.blue * 0.8, `the lid is cut too: ${JSON.stringify(got)}`);
  assert.deepEqual(names(got.bare), ['grey'], 'a mesh without groups stays as it was');
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
