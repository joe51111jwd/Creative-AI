// The picture of the model that Claude gets: a pocket in any side must show in it.
import assert from 'node:assert/strict';
import { loadKernel } from './load-kernel.js';
import { bench, openPage, test } from './page.js';

openPage();

const CELLS = ['iso', 'front', 'back', 'left', 'top', 'bottom'];
const POCKETS = {
  front: { axis: '+Y', at: [-20, -20, 8] },
  back: { axis: '-Y', at: [20, 20, 22] },
  left: { axis: '+X', at: [-40, 10, 8] },
  right: { axis: '-X', at: [40, -10, 22] },
  top: { axis: '-Z', at: [-25, 10, 30] },
  bottom: { axis: '+Z', at: [25, -10, 0] },
};

// A block with a pocket in each of the given sides, none of them in the middle.
async function mesh(sides) {
  const kernel = await loadKernel();
  const out = kernel.build({
    params: {},
    features: [
      { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 80, h: 40 } },
      ...sides.map((id) => ({ id, type: 'hole', d: 10, depth: 5, ...POCKETS[id] })),
    ],
  });
  assert.deepEqual(out.problems, []);
  return { vertices: [...out.vertices], normals: [...out.normals], triangles: [...out.triangles], lines: [...out.lines], box: out.box };
}

// Takes the sheet of each model, and counts how many pixels of each cell differ from the first one.
const compare = (models) => bench.page.evaluate(async ([models, names]) => {
  const { createViewer } = await import('/src/viewer.js');
  const box = document.body.appendChild(document.createElement('div'));
  box.style.cssText = 'position:relative;width:400px;height:300px';
  const [canvas, ruler] = [0, 1].map(() => box.appendChild(document.createElement('canvas')));
  const viewer = createViewer({ canvas, ruler, labels: box.appendChild(document.createElement('div')) });
  const sheets = [];
  for (const m of models) {
    viewer.show({ ...m, empty: false, vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), lines: new Float32Array(m.lines) });
    const map = await createImageBitmap(await viewer.sheet());
    const g = new OffscreenCanvas(map.width, map.height).getContext('2d');
    g.drawImage(map, 0, 0);
    sheets.push(g.getImageData(0, 0, map.width, map.height));
  }
  const [{ width, height, data: first }, ...others] = sheets;
  return {
    size: [width, height],
    changed: others.map(({ data }) => {
      const cells = Object.fromEntries(names.map((n) => [n, 0]));
      for (let i = 0; i < first.length; i += 4) {
        const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
        if (Math.abs(first[i] - data[i]) > 60) cells[names[Math.floor(y / 390) * 3 + Math.floor(x / 520)]]++;
      }
      return cells;
    }),
  };
}, [models, CELLS]);

test('a pocket in any side of the block shows in the sheet, in the cell for that side', async () => {
  const all = Object.keys(POCKETS);
  const { size, changed } = await compare([await mesh(all), ...(await Promise.all(all.map((side) => mesh(all.filter((s) => s !== side)))))]);
  assert.deepEqual(size, [1560, 780]);
  all.forEach((side, i) => {
    // The right side is the one seen in the view from front right above.
    const seen = { front: ['iso', 'front'], right: ['iso'], top: ['iso', 'top'] }[side] ?? [side];
    for (const cell of CELLS) {
      const n = changed[i][cell];
      assert.ok(seen.includes(cell) ? n > 100 : n < 20, `${side} pocket in ${cell}: ${n} pixels`);
    }
  });
});
