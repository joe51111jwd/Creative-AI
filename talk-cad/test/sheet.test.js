// The picture of the model that Claude gets: a pocket in any side must show in it.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { hasInside } from '../src/model.js';
import { SHADES } from '../src/shades.js';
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
const mesh = (sides) => meshOf([
  { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 80, h: 40 } },
  ...sides.map((id) => ({ id, type: 'hole', d: 10, depth: 5, ...POCKETS[id] })),
]);

async function meshOf(features) {
  const kernel = await loadKernel();
  const out = kernel.build({ params: {}, features });
  assert.deepEqual(out.problems, []);
  return { inside: hasInside({ features }), vertices: [...out.vertices], normals: [...out.normals], triangles: [...out.triangles], lines: [...out.lines], box: out.box, groups: out.groups };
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

// Draws one sheet: where its cells begin, how much of each cell is orange (cut material) and grey (any other
// colour), and which shades cover more than a few pixels of it.
const drawn = (model) => bench.page.evaluate(async (m) => {
  const { createViewer } = await import('/src/viewer.js');
  const box = document.body.appendChild(document.createElement('div'));
  box.style.cssText = 'position:relative;width:400px;height:300px';
  const [canvas, ruler] = [0, 1].map(() => box.appendChild(document.createElement('canvas')));
  const viewer = createViewer({ canvas, ruler, labels: box.appendChild(document.createElement('div')) });
  viewer.show({ ...m, empty: false, vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), lines: new Float32Array(m.lines) });
  const blob = await viewer.sheet(m.inside);
  const map = await createImageBitmap(blob);
  const { width, height } = map;
  const g = new OffscreenCanvas(width, height).getContext('2d');
  g.drawImage(map, 0, 0);
  const { data } = g.getImageData(0, 0, width, height);
  const dark = (x, y) => data[(y * width + x) * 4] < 110;
  const isLine = (x) => Array.from({ length: height }, (_, y) => dark(x, y)).filter(Boolean).length > height * 0.95;
  const starts = Array.from({ length: width }, (_, x) => x).filter((x) => isLine(x) && (!x || !isLine(x - 1))).filter((x) => x < width - 5);
  // Light and shadow change how bright a colour is, but hardly its mix of red, green and blue.
  const { SHADES } = await import('/src/shades.js');
  const mix = (rgb) => rgb.map((v) => v / (rgb[0] + rgb[1] + rgb[2]));
  const known = SHADES.map(({ name, color }) => ({ name, mix: mix([1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))) }));
  const shadeOf = (rgb) => {
    const off = ({ mix: m }) => Math.hypot(...mix(rgb).map((v, i) => v - m[i]));
    return known.reduce((a, b) => (off(b) < off(a) ? b : a)).name;
  };
  const cells = [0, 390].flatMap((top) => starts.map((left, i) => {
    const count = { orange: 0, grey: 0, middle: 0, dark: 0 };
    const shades = {};
    const right = starts[i + 1] ?? width;
    for (let y = top + 40; y < top + 385; y++) {
      for (let x = left + 5; x < right - 5; x++) {
        const [r, green, b] = data.subarray((y * width + x) * 4);
        if (r - b > 100) {
          count.orange++;
          // The spring, away from the walls.
          if (Math.abs(x - (left + right) / 2) < 60 && Math.abs(y - top - 195) < 40) count.middle++;
        } else if (r < 245 && r > 60) {
          count.grey++;
          const name = shadeOf([r, green, b]);
          shades[name] = (shades[name] ?? 0) + 1;
        }
        if (r < 110) count.dark++;
      }
    }
    return { ...count, shades: Object.keys(shades).filter((name) => shades[name] > count.grey * 0.05).sort() };
  }));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { size: [width, height], cells, jpeg: btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')) };
}, model);

test('a closed hollow box with a spring inside is also shown cut open, and a plain block is not', async () => {
  const shape = { kind: 'rect', w: 60, h: 60 };
  const box = [
    { id: 'body', type: 'extrude', depth: 57, shape, hollow: { t: 3, open: ['+Z'] } },
    { id: 'lid', type: 'extrude', at: [0, 0, 57], depth: 3, shape },
  ];
  const spring = { id: 'coil', type: 'spring', at: [0, 0, 2.5], d: 24, wire: 4, h: 55, turns: 6 };
  const sheets = {};
  for (const [name, features] of Object.entries({
    plain: [{ id: 'body', type: 'extrude', depth: 60, shape }],
    empty: box,
    sprung: [...box, spring],
  })) sheets[name] = await drawn(await meshOf(features));
  if (process.env.SHOTS) for (const [name, { jpeg }] of Object.entries(sheets)) writeFileSync(`${process.env.SHOTS}/${name}.jpg`, jpeg, 'base64');

  assert.equal(sheets.plain.cells.length, 6);
  for (const { size, cells } of [sheets.empty, sheets.sprung]) {
    assert.deepEqual(size, [1560, 780]);
    assert.equal(cells.length, 8);
  }
  for (const { cells } of Object.values(sheets)) cells.slice(0, 6).forEach((c, i) => assert.equal(c.orange, 0, `view ${i + 1} is from outside`));
  for (const i of [6, 7]) {
    const [without, withSpring] = [sheets.empty.cells[i], sheets.sprung.cells[i]];
    assert.ok(without.orange > 2000, `the walls show in view ${i + 1}: ${without.orange} pixels`);
    assert.ok(without.grey > 2 * without.orange, `the space shows in view ${i + 1}: ${without.grey} pixels`);
    assert.equal(without.middle, 0, `nothing is in the middle of view ${i + 1}`);
    assert.ok(withSpring.middle > 100, `the spring shows in view ${i + 1}: ${withSpring.middle} pixels`);
  }
});

test('a ball, which has no edges, has a dark rim all round in every view', async () => {
  const ball = await meshOf([{ id: 'ball', type: 'sphere', d: 40 }]);
  assert.equal(ball.lines.length, 0);
  const { cells, jpeg } = await drawn(ball);
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/ball.jpg`, jpeg, 'base64');
  assert.equal(cells.length, 6);
  // Its outline is more than 700 pixels long.
  cells.forEach(({ dark }, i) => assert.ok(dark > 500 && dark < 3000, `view ${i + 1}: ${dark} dark pixels`));
});

test('each piece has its own shade in every view, also cut open, and a single body has one', async () => {
  const block = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 60 }, ...more });
  const box = block('box', 40, { hollow: { t: 3, open: ['+Z'] } });
  const lid = block('lid', 20, { group: 'lid', at: [0, 0, 40], hollow: { t: 3, open: ['-Z'] } });
  const lidded = await meshOf([box, lid]);
  const shades = async (model) => (await drawn(model)).cells.map((c) => c.shades);
  assert.deepEqual(await shades(await meshOf([block('box', 40)])), Array(6).fill(['grey']));
  // From above only the lid shows, and from below only the box.
  const both = ['blue', 'grey'];
  assert.deepEqual(await shades(lidded), [both, both, both, both, ['blue'], ['grey'], both, both]);
  assert.deepEqual(await shades({ ...lidded, groups: undefined }), Array(8).fill(['grey']), 'a mesh without groups is drawn in one colour');
});

test('the cut-open sheet is the same each time it is drawn from one viewer', async () => {
  const block = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 60 }, ...more });
  const box = block('box', 40, { hollow: { t: 3, open: ['+Z'] } });
  const lidded = await meshOf([box, block('lid', 3, { group: 'lid', at: [0, 0, 40] })]);
  const models = { single: await meshOf([box]), lidded, bare: { ...lidded, groups: undefined } };
  for (const [name, model] of Object.entries(models)) {
    const [first, ...again] = await bench.page.evaluate(async (m) => {
      const { createViewer } = await import('/src/viewer.js');
      const pane = document.body.appendChild(document.createElement('div'));
      pane.style.cssText = 'position:relative;width:400px;height:300px';
      const [canvas, ruler] = [0, 1].map(() => pane.appendChild(document.createElement('canvas')));
      const viewer = createViewer({ canvas, ruler, labels: pane.appendChild(document.createElement('div')) });
      viewer.show({ ...m, empty: false, vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), lines: new Float32Array(m.lines) });
      const counts = [];
      // The one from outside in between must not spoil the next one either.
      for (const inside of [true, true, false, true]) {
        const map = await createImageBitmap(await viewer.sheet(inside));
        const g = new OffscreenCanvas(map.width, map.height).getContext('2d');
        g.drawImage(map, 0, 0);
        const { data } = g.getImageData(0, 0, map.width, map.height);
        let orange = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] - data[i + 2] > 100) orange++;
        if (inside) counts.push(orange);
      }
      return counts;
    }, model);
    assert.ok(first > 2000, `${name}: ${first} pixels`);
    assert.deepEqual(again, [first, first], name);
  }
});

test('no shade looks like cut material', async () => {
  const row = SHADES.map((_, i) => ({ id: `s${i}`, type: 'extrude', depth: 20, at: [i * 20, 0, 0], shape: { kind: 'rect', w: 20, h: 40 }, ...(i && { group: `g${i}` }) }));
  const { cells } = await drawn(await meshOf(row));
  assert.deepEqual(cells[1].shades, SHADES.map((s) => s.name).sort());
  cells.forEach((c, i) => assert.equal(c.orange, 0, `view ${i + 1}`));
});
