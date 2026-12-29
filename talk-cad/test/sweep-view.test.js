// The live view fitted once around everything that the pieces pass through.
import assert from 'node:assert/strict';
import { mechanismOf, pointAt } from '../src/linkage.js';
import { loadKernel } from './load-kernel.js';
import { bench, openPage, test } from './page.js';

openPage();

const block = (id, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
const part = (now) => ({
  params: {},
  features: [block('box', 20), block('lid', 6, { group: 'lid', at: [0, 0, 20] })],
  joints: [{ id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now }],
});
const corners = [-30, 30].flatMap((x) => [-20, 20].flatMap((y) => [20, 26].map((z) => [x, y, z])));

test('the open and the closed lid both lie inside the canvas, and the view keeps its direction', async () => {
  const kernel = await loadKernel();
  const mechanism = mechanismOf(part(0));
  const points = [0, 110].flatMap((hinge) => corners.map((p) => pointAt(mechanism.joints, { hinge }, 'lid', p)));
  const models = [0, 70].map((now) => {
    const out = kernel.build(part(now));
    assert.deepEqual(out.problems, []);
    return { joints: part(now).joints, groups: out.groups, box: out.box, ...Object.fromEntries(['vertices', 'normals', 'triangles', 'lines'].map((k) => [k, [...out[k]]])) };
  });
  const got = await bench.page.evaluate(async ([models, mechanism, points]) => {
    const T = await import('/vendor/three.js');
    const { createViewer } = await import('/src/viewer.js');
    // The camera of a view is its own, so it is caught as it draws.
    let camera;
    const project = T.Vector3.prototype.project;
    T.Vector3.prototype.project = function (by) {
      camera = by;
      return project.call(this, by);
    };
    const frame = () => new Promise((ok) => requestAnimationFrame(ok));
    const seen = [];
    for (const m of models) {
      const pane = document.body.appendChild(document.createElement('div'));
      pane.style.cssText = 'position:relative;width:400px;height:300px';
      const [canvas, ruler] = [0, 1].map(() => pane.appendChild(document.createElement('canvas')));
      const viewer = createViewer({ canvas, ruler, labels: pane.appendChild(document.createElement('div')) });
      const [vertices, normals, lines] = [m.vertices, m.normals, m.lines].map((a) => new Float32Array(a));
      viewer.show({ ...m, empty: false, vertices, normals, lines, triangles: new Uint32Array(m.triangles) }, false, m.joints);
      for (let i = 0; i < 5; i++) await frame();
      const shot = async () => {
        viewer.redraw();
        // The app's own view may draw in the same frame, so only this one's pane counts.
        do await frame(); while (Math.abs((camera.right - camera.left) / (camera.top - camera.bottom) - 4 / 3) > 0.01);
        return { way: camera.getWorldDirection(new T.Vector3()).toArray(), zoom: camera.zoom, places: points.map((p) => project.call(new T.Vector3(...p), camera).toArray().slice(0, 2)) };
      };
      viewer.look('right', true);
      const before = await shot();
      viewer.lookAtMoves([{ t: 0, values: { hinge: 0 } }, { t: 2, values: { hinge: 110 } }], mechanism, true);
      const after = await shot();
      pane.style.width = '401px';
      for (let i = 0; i < 5; i++) await frame();
      const resized = await shot();
      viewer.look(null, true);
      seen.push({ before, after, resized, back: await shot() });
    }
    T.Vector3.prototype.project = project;
    return seen;
  }, [models, mechanism, points]);

  const inside = ({ places }) => places.every((p) => p.every((v) => Math.abs(v) < 1));
  const same = (a, b, off = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < off);
  const [closed, open] = got;
  assert.ok(!inside(closed.before), 'the open lid does not fit in the view of the closed one');
  for (const { before, after, resized, back } of got) {
    assert.ok(inside(after), `a corner lies outside: ${JSON.stringify(after.places)}`);
    assert.ok(same(before.way, after.way), 'it looks from the same direction');
    assert.ok(inside(resized) && Math.abs(resized.zoom / after.zoom - 1) < 0.02, 'a pane of another size keeps the room');
    assert.ok(Math.abs(back.zoom / before.zoom - 1) < 0.02, 'look() fits around the pose on screen again');
  }
  assert.ok(Math.abs(open.after.zoom / closed.after.zoom - 1) < 1e-3, 'the pose it was built in makes no difference');
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
