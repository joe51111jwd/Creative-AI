// The accuracy check sends its drawn photos as the app would: whole, and brighter when dark. With --cut they are cut to the part.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import { promisify } from 'node:util';
import { CASES, standing } from '../scripts/eval-cases.mjs';
import { findPart, plainMesh, readyPicture } from '../scripts/sheet.mjs';
import { loadKernel } from './load-kernel.js';
import { bench, openPage, test } from './page.js';

openPage();
const out = mkdtempSync(path.join(tmpdir(), 'talk-cad-eval-pictures-'));
after(() => rmSync(out, { recursive: true, force: true }));

// How light the `region` of a picture is, 0 to 255.
const light = (data, region = [0, 0, 1, 1]) => bench.page.evaluate(async ([from, [x, y, w, h]]) => {
  const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${from}` });
  await image.decode();
  const g = Object.assign(document.createElement('canvas'), { width: 40, height: 30 }).getContext('2d');
  g.drawImage(image, x * image.width, y * image.height, w * image.width, h * image.height, 0, 0, 40, 30);
  const px = g.getImageData(0, 0, 40, 30).data;
  return px.reduce((sum, v, i) => sum + (i % 4 === 3 ? 0 : v), 0) / (px.length * 0.75);
}, [data, region]);

// The part's true place in the photo, [left, top, right, bottom] in fractions, from its corners.
const placeOf = (mesh, shot) => bench.page.evaluate(async ([vertices, { rot = [0, 0, 0], eye, look = [0, 0, 10], fov = 32 }]) => {
  const T = await import('/vendor/three.js');
  const turn = new T.Euler(...rot.map((d) => (d * Math.PI) / 180));
  const points = Array.from({ length: vertices.length / 3 }, (_, i) => new T.Vector3().fromArray(vertices, i * 3).applyEuler(turn));
  const floor = points.reduce((low, p) => Math.min(low, p.z), Infinity);
  const camera = new T.PerspectiveCamera(fov, 1280 / 960, 1, 3000);
  camera.up.set(0, 0, 1);
  camera.position.set(...eye);
  camera.lookAt(...look);
  camera.updateMatrixWorld();
  const box = new T.Box2();
  for (const p of points) {
    p.z -= floor;
    p.project(camera);
    box.expandByPoint(new T.Vector2((p.x + 1) / 2, (1 - p.y) / 2));
  }
  return [box.min.x, box.min.y, box.max.x, box.max.y].map((v) => Math.min(1, Math.max(0, v)));
}, [mesh.vertices, shot]);

test('a dark photo goes out brighter, and with a cut it holds the whole part', async () => {
  await bench.page.goto(new URL('/scripts/photo.html', bench.page.url()).href);
  await bench.page.waitForFunction(() => window.ready);
  const kernel = await loadKernel();
  const dark = CASES.flatMap((c) => c.turns.flatMap((t) => t.shots ?? []).filter((s) => s.light === 0.15).map((shot) => ({ c, shot })));
  assert.ok(dark.length);
  for (const { c, shot } of dark) {
    const mesh = plainMesh(kernel.build(standing(c.truth, shot), { fine: true }));
    await bench.page.evaluate((m) => window.setPart(m), { ...mesh, ...c.look });
    const [data, without] = await bench.page.evaluate((s) => [window.shoot(s), window.shoot({ ...s, without: true })], shot);
    const box = await findPart(bench.page, data, without);
    const whole = await readyPicture(bench.page, { data, box });
    assert.equal(whole.region, undefined);
    assert.ok((await light(whole.data)) > (await light(data)) + 5, `${c.name}: brighter when whole, too`);
    const sent = await readyPicture(bench.page, { data, box, cut: true });
    assert.ok(sent.region, `${c.name}: the part is found`);
    const [x, y, w, h] = sent.region;
    const place = await placeOf(mesh, shot);
    const about = `${c.name}: cut ${sent.region.map((v) => v.toFixed(2))}, the part is at ${place.map((v) => v.toFixed(2))}`;
    assert.ok(w * h < 0.8, about);
    assert.ok(x <= place[0] + 0.01 && y <= place[1] + 0.01 && x + w >= place[2] - 0.01 && y + h >= place[3] - 0.01, about);
    const [was, is] = [await light(data, sent.region), await light(sent.data)];
    assert.ok(is > was + 5, `${c.name}: ${was} became ${is}`);
  }
});

test('a photo in which the part is not found goes out whole', async () => {
  const data = readFileSync('example/1.jpg', 'base64');
  assert.equal(await findPart(bench.page, data, data), null);
  assert.deepEqual(await readyPicture(bench.page, { data, box: null, cut: true }), { data, region: undefined });
});

test('what is sent is kept beside the photo: whole and brighter, cut with --cut, and the photo itself with --whole', async () => {
  const [{ name, turn, at }] = CASES.flatMap((c) => c.turns.flatMap((t, turn) => (t.shots ?? []).map((s, at) => ({ name: c.name, turn, at, light: s.light })))).filter((s) => s.light === 0.15);
  const shots = (...more) => promisify(execFile)(process.execPath, ['scripts/eval.mjs', name, '--shots', '--out', out, ...more]);
  await Promise.all([shots(), shots('--cut'), shots('--whole')]);
  const picture = (file) => readFileSync(path.join(out, `${file}.jpg`));
  const size = (file) => bench.page.evaluate(async (from) => {
    const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${from}` });
    await image.decode();
    return [image.width, image.height];
  }, picture(file).toString('base64'));
  const [drawn, cut, whole] = ['', '-cut', '-whole'].map((kind) => `${name}${kind}-1-${turn}-${at}`);
  assert.ok(!picture(`${drawn}-look`).equals(picture(drawn)));
  assert.deepEqual(await size(`${drawn}-look`), await size(drawn));
  assert.notDeepEqual(await size(`${cut}-look`), await size(cut));
  assert.ok(picture(`${whole}-look`).equals(picture(whole)));
  assert.ok(picture(whole).equals(picture(drawn)), 'both begin with the same photo');
});
