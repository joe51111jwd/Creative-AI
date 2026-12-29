// The model drawn at any moment of a movement, on a canvas of its own beside the live view.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { mechanismOf } from '../src/linkage.js';
import { loadKernel } from './load-kernel.js';
import { bench, openPage, test } from './page.js';

openPage();

const block = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
const part = {
  params: {},
  features: [block('box', 20), block('lid', 6, { group: 'lid', at: [0, 0, 20] })],
  joints: [{ id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 160, now: 0 }],
};

test('a lid is drawn all along its way, inside the picture, and the live view stays as it was', async () => {
  const kernel = await loadKernel();
  const out = kernel.build(part);
  assert.deepEqual(out.problems, []);
  const model = { groups: out.groups, box: out.box, ...Object.fromEntries(['vertices', 'normals', 'triangles', 'lines'].map((k) => [k, [...out[k]]])) };
  const got = await bench.page.evaluate(async ([m, mechanism]) => {
    const T = await import('/vendor/three.js');
    const { createViewer } = await import('/src/viewer.js');
    const pane = document.body.appendChild(document.createElement('div'));
    pane.style.cssText = 'position:relative;width:400px;height:300px';
    const [canvas, ruler] = [0, 1].map(() => pane.appendChild(document.createElement('canvas')));
    const labels = pane.appendChild(document.createElement('div'));
    const viewer = createViewer({ canvas, ruler, labels });
    const [vertices, normals, lines] = [m.vertices, m.normals, m.lines].map((a) => new Float32Array(a));
    const triangles = new Uint32Array(m.triangles);
    viewer.show({ ...m, empty: false, vertices, normals, triangles, lines });
    const frame = () => new Promise((ok) => requestAnimationFrame(ok));
    const pixels = (from) => {
      const g = new OffscreenCanvas(from.width, from.height).getContext('2d');
      g.drawImage(from, 0, 0);
      return g.getImageData(0, 0, from.width, from.height).data;
    };
    const live = async () => {
      viewer.redraw();
      await frame(); // the view is drawn just before this, and can only be read until the frame ends
      return { data: pixels(canvas), dims: [...labels.children].map((d) => d.style.transform) };
    };
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    for (let i = 0; i < 5; i++) await frame();
    viewer.look('iso', true);
    const before = await live();

    // The pieces apart, each with only its own points.
    const pieces = m.groups.map(({ name, triangles: [start, count] }) => {
      const own = [...triangles.subarray(start * 3, (start + count) * 3)];
      const pick = (a) => Float32Array.from(own.flatMap((i) => [...a.subarray(i * 3, i * 3 + 3)]));
      return { name, color: name ? '#3060ff' : '#cfd6dc', mesh: { vertices: pick(vertices), normals: pick(normals), triangles: Uint32Array.from(own, (_, i) => i) } };
    });
    const [width, height] = [480, 270];
    const film = (moments) => viewer.movie(pieces, mechanism, moments, { width, height });
    const at = (t, hinge) => ({ t, values: { hinge } });

    // Where the lid is, how far the drawing reaches, and whether it touches the border.
    const measure = (from) => {
      const data = pixels(from);
      const lid = [0, 0, 0];
      const reach = [width, height, 0, 0];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const [r, g, b] = data.subarray((y * width + x) * 4);
          if (r > 250 && g > 250 && b > 250) continue;
          [reach[0], reach[1], reach[2], reach[3]] = [Math.min(reach[0], x), Math.min(reach[1], y), Math.max(reach[2], x), Math.max(reach[3], y)];
          if (b - r > 90) [lid[0], lid[1], lid[2]] = [lid[0] + x, lid[1] + y, lid[2] + 1];
        }
      }
      return { lid: [lid[0] / lid[2], lid[1] / lid[2]], count: lid[2], reach };
    };
    const movie = film([at(0, 0), at(2, 160)]);
    movie.drawAt(0);
    const start = pixels(movie.canvas);

    let uploads = 0;
    const real = WebGL2RenderingContext.prototype.bufferData;
    WebGL2RenderingContext.prototype.bufferData = function (...args) {
      uploads++;
      return real.apply(this, args);
    };
    const id = new T.BufferGeometry().id;
    const shots = [];
    for (let i = 0; i <= 20; i++) {
      movie.drawAt(i / 10);
      shots.push(measure(movie.canvas));
    }
    const made = new T.BufferGeometry().id - id - 1;
    WebGL2RenderingContext.prototype.bufferData = real;
    movie.drawAt(1);
    const middle = movie.canvas.toDataURL();

    // With a moment of its own the middle must look as it does in between.
    const other = film([at(0, 0), at(1, 80), at(2, 160)]);
    other.drawAt(1);
    const told = measure(other.canvas);
    other.dispose();
    const after = await live();

    viewer.look('front', true);
    movie.drawAt(-1);
    const kept = same(start, pixels(movie.canvas));
    movie.drawAt(9);
    const end = measure(movie.canvas);
    const front = film([]);
    front.drawAt(0);
    const turned = !same(start, pixels(front.canvas));
    front.dispose();
    movie.dispose();
    // More than a browser keeps at once: the live view must not be the one it drops.
    for (let i = 0; i < 20; i++) film([]).dispose();
    return { shots, made, uploads, middle, told, kept, end, turned, lost: canvas.getContext('webgl2').isContextLost(), live: same(before.data, after.data) && same(before.dims, after.dims), drawn: before.data.some((v) => v) };
  }, [model, mechanismOf(part)]);
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/film.png`, got.middle.split(',')[1], 'base64');

  const far = (a, b) => Math.hypot(a.lid[0] - b.lid[0], a.lid[1] - b.lid[1]);
  const [start, middle, end] = [0, 10, 20].map((i) => got.shots[i]);
  for (const shot of [start, middle, end]) assert.ok(shot.count > 500, `the lid shows: ${shot.count} pixels`);
  for (const [a, b] of [[start, middle], [middle, end], [start, end]]) assert.ok(far(a, b) > 15, `the lid moved ${far(a, b)} pixels`);
  assert.ok(far(middle, got.told) < 2, `half way it stands at half the angle, ${far(middle, got.told)} pixels off`);
  assert.deepEqual(got.end, end, 'after the last moment it stays there');

  const reach = got.shots.map((s) => s.reach);
  const [left, top] = [0, 1].map((k) => Math.min(...reach.map((r) => r[k])));
  const [right, bottom] = [2, 3].map((k) => Math.max(...reach.map((r) => r[k])));
  assert.ok(left > 0 && top > 0 && right < 479 && bottom < 269, `it touches the border: ${[left, top, right, bottom]}`);
  assert.ok(Math.max((right - left) / 480, (bottom - top) / 270) > 0.85, `it fills the picture: ${[left, top, right, bottom]}`);

  assert.equal(got.made, 0, 'no new geometry');
  assert.equal(got.uploads, 0, 'no points are sent to the graphics card again');
  assert.ok(got.kept, 'it keeps the direction it began with');
  assert.ok(got.turned, 'a new one takes the direction of the live view');
  assert.ok(got.drawn && got.live, 'the live view and its camera are as they were');
  assert.equal(got.lost, false, 'the live view keeps its context');
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});

// A plate that slides up from a box, with a spring in between that is wider than both.
const sprung = {
  params: {},
  features: [
    { id: 'box', type: 'extrude', depth: 4.5, shape: { kind: 'rect', w: 20, h: 20 } },
    { id: 'plate', type: 'extrude', depth: 3, shape: { kind: 'rect', w: 20, h: 20 }, group: 'plate', at: [0, 0, 20] },
    { id: 'coil', type: 'spring', at: [0, 0, 4], d: 60, wire: 1, h: 16, turns: 5.5, to: 'plate' },
  ],
  joints: [{ id: 'lift', type: 'slide', group: 'plate', axis: '+Z', min: 0, max: 14, now: 0 }],
};

test('a spring between two pieces reaches from one to the other all along the movement', async () => {
  const kernel = await loadKernel();
  const out = kernel.build(sprung);
  const { pieces, springs, mechanism } = kernel.moving(sprung);
  const plain = (mesh) => Object.fromEntries(['vertices', 'normals', 'triangles', 'lines'].map((k) => [k, [...mesh[k]]]));
  const shots = await bench.page.evaluate(async ([m, parts, springs, mechanism]) => {
    const { createViewer } = await import('/src/viewer.js');
    const typed = (mesh) => ({ ...mesh, ...Object.fromEntries(['vertices', 'normals', 'lines'].map((k) => [k, new Float32Array(mesh[k])])), triangles: new Uint32Array(mesh.triangles) });
    const pane = document.body.appendChild(document.createElement('div'));
    pane.style.cssText = 'position:relative;width:400px;height:300px';
    const [canvas, ruler] = [0, 1].map(() => pane.appendChild(document.createElement('canvas')));
    const viewer = createViewer({ canvas, ruler, labels: pane.appendChild(document.createElement('div')) });
    viewer.show({ ...typed(m), empty: false });
    viewer.look('front', true);
    const [width, height] = [480, 270];
    const pieces = parts.map(({ name, mesh }) => ({ name, color: name ? '#20c020' : '#3060ff', mesh: typed(mesh) }));
    const movie = viewer.movie(pieces, mechanism, [{ t: 0, values: { lift: 0 } }, { t: 2, values: { lift: 14 } }], { width, height, springs: springs.map((s) => ({ ...s, color: '#ff2020' })) });
    // The box around all that is drawn in the colour of each: [left, top, right, bottom].
    const shots = [0, 1, 2, 0].map((t) => {
      movie.drawAt(t);
      const g = new OffscreenCanvas(width, height).getContext('2d');
      g.drawImage(movie.canvas, 0, 0);
      const { data } = g.getImageData(0, 0, width, height);
      const found = ['spring', 'plate', 'box'].map(() => [width, height, 0, 0]);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const rgb = [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
          const most = rgb.indexOf(Math.max(...rgb));
          if (rgb[most] - Math.min(...rgb) < 90) continue;
          const b = found[most];
          found[most] = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
        }
      }
      return found;
    });
    const picture = movie.canvas.toDataURL();
    movie.dispose();
    return { shots, picture };
  }, [{ ...plain(out), groups: out.groups, box: out.box }, pieces.map(({ name, mesh }) => ({ name, mesh: plain(mesh) })), springs, mechanism]);
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/film-spring.png`, shots.picture.split(',')[1], 'base64');

  const perMm = (([, plate]) => (plate[2] - plate[0] + 1) / 20)(shots.shots[0]);
  for (const [spring, plate, box] of shots.shots) {
    assert.ok(Math.abs(spring[1] - plate[3]) < perMm, `its top at ${spring[1]} meets the plate at ${plate[3]}`);
    assert.ok(Math.abs(spring[3] - box[1]) < perMm, `its foot at ${spring[3]} meets the box at ${box[1]}`);
    assert.ok(spring[0] > 0 && spring[2] < 479, `all of it is in the picture: ${spring}`);
  }
  const tall = shots.shots.map(([spring]) => (spring[3] - spring[1]) / perMm);
  assert.ok(Math.abs(tall[2] - tall[0] - 14) < 1, `it got ${tall[2] - tall[0]} mm longer`);
  assert.deepEqual(shots.shots[3], shots.shots[0], 'and it comes back');
});

// A bar on a hinge at its left end, on a spring near its right end.
const hinged = (now) => ({
  params: {},
  features: [
    { id: 'base', type: 'extrude', depth: 4.5, shape: { kind: 'rect', w: 60, h: 20 } },
    { id: 'bar', type: 'extrude', depth: 3, shape: { kind: 'rect', w: 60, h: 12 }, group: 'lever', at: [0, 0, 20] },
    { id: 'coil', type: 'spring', at: [20, 0, 4], d: 8, wire: 1, h: 16, turns: 5.5, to: 'lever' },
  ],
  joints: [{ id: 'pivot', type: 'hinge', group: 'lever', axis: '-Y', at: [-30, 0, 20], min: -20, max: 60, now }],
});
const slid = (now) => ({ ...sprung, joints: [{ ...sprung.joints[0], now }] });

test('in the live view a spring between two pieces follows them without a new build, and can be clicked', async () => {
  const kernel = await loadKernel();
  const plain = (out) => ({ groups: out.groups, box: out.box, springs: out.springs, ...Object.fromEntries(['vertices', 'normals', 'triangles', 'lines'].map((k) => [k, [...out[k]]])) });
  for (const [make, from, to] of [[hinged, 0, 30], [slid, 2, 12]]) {
    const [after, before] = [make(to), make(from)];
    const want = plain(kernel.build(after));
    const model = plain(kernel.build(before)); // the last one, so that pick() is about it
    const got = await bench.page.evaluate(async ([m, part, id, to]) => {
      const T = await import('/vendor/three.js');
      const { createViewer } = await import('/src/viewer.js');
      const { jointsOf } = await import('/src/linkage.js');
      let scene, camera;
      const { add } = T.Object3D.prototype;
      T.Object3D.prototype.add = function (...args) {
        if (this.isScene) scene = this;
        return add.apply(this, args);
      };
      const { project } = T.Vector3.prototype;
      T.Vector3.prototype.project = function (by) {
        camera = by;
        return project.call(this, by);
      };
      const pane = document.body.appendChild(document.createElement('div'));
      pane.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px;z-index:9999';
      const [canvas, ruler] = [0, 1].map(() => pane.appendChild(document.createElement('canvas')));
      canvas.style.cssText = 'width:600px;height:400px';
      window.picked = null;
      const viewer = createViewer({ canvas, ruler, labels: pane.appendChild(document.createElement('div')), onPick: (hit) => (window.picked = hit) });
      const frame = () => new Promise((ok) => requestAnimationFrame(ok));
      for (let i = 0; i < 5; i++) await frame();
      viewer.show({ ...m, empty: false, vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), lines: new Float32Array(m.lines), triangles: new Uint32Array(m.triangles) }, false, part.joints, []);
      viewer.look('front', true);
      viewer.pose(jointsOf(part), { [id]: to }, []);
      for (let i = 0; i < 3; i++) await frame();
      T.Object3D.prototype.add = add;
      T.Vector3.prototype.project = project;

      // Every corner that is drawn, piece by piece, where it stands.
      const skins = scene.children.filter((o) => o.isGroup && o.visible).map(({ children: [skin] }) => {
        const { index, attributes: { position }, drawRange: { start, count } } = skin.geometry;
        const corners = [...index.array.slice(start, Math.min(start + count, index.count))];
        return { name: skin.parent.name, corners: corners.flatMap((i) => new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.matrixWorld).toArray()) };
      });
      const spring = skins.at(-1).corners;
      let nearest = 0;
      for (let i = 0; i < spring.length; i += 3) if (spring[i + 1] < spring[nearest + 1]) nearest = i;
      const at = new T.Vector3(...spring.slice(nearest, nearest + 3)).project(camera);
      const { left, top, width, height } = canvas.getBoundingClientRect();
      window.done = () => pane.remove();
      return { skins, spot: [left + ((at.x + 1) / 2) * width, top + ((1 - at.y) / 2) * height] };
    }, [model, before, before.joints[0].id, to]);

    const cornersOf = (out, [first, count]) => out.triangles.slice(first * 3, (first + count) * 3).flatMap((i) => out.vertices.slice(i * 3, i * 3 + 3));
    const [{ triangles }] = want.springs;
    assert.equal(got.skins.length, 3, 'two pieces and the spring');
    assert.deepEqual(got.skins.slice(0, 2).map((s) => s.corners.length / 9), [12, 12], 'the stiff spring is gone');
    const [drawn, rebuilt] = [got.skins[2].corners, cornersOf(want, triangles)];
    assert.equal(drawn.length, rebuilt.length);
    assert.ok(drawn.every((v, i) => Math.abs(v - rebuilt[i]) < 1e-3), 'the spring is the one of a full build');

    await bench.page.mouse.click(...got.spot);
    const hit = await bench.page.evaluate(() => {
      window.done();
      return window.picked;
    });
    assert.equal(hit?.group, '');
    assert.equal(kernel.pick(hit.group, hit.point), 'coil');
  }
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
