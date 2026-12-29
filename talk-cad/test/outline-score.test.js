// The score of a model against the traced side of a real thing, tried on an invented box with a hinged lid.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from './part.js';
import { describe, hasPart, outlineScore, readAnswer } from '../scripts/outline-score.mjs';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const rect = (w, h) => ({ kind: 'rect', w, h });
const box = (height = 30) => ({ id: 'box', type: 'extrude', depth: height, shape: rect(100, 60), hollow: { t: 2, open: ['+Z'] } });
const lid = { id: 'lid', type: 'extrude', group: 'lid', at: [0, 0, 30], depth: 10, shape: rect(100, 50) };
const hinge = { id: 'lid_hinge', group: 'lid', axis: '-Y', at: [-50, 0, 30], min: 0, max: 100, now: 80 };
const part = (features, joints = []) => ({ name: 'Box', params: {}, features, joints, notes: [] });
const right = part([box(), lid], [hinge]);

// 4 pixels for each mm, in a picture where y runs downwards.
const outlines = {
  box: [[100, 300], [500, 300], [500, 420], [100, 420]],
  lid: [[100, 260], [500, 260], [500, 300], [100, 300]],
};
const answer = {
  outlines,
  tilt_deg: 0,
  width_over_length: { box: 0.6, lid: 0.5 },
  parts: [{ label: 'hollow box', hollow: true, moving: false }, { label: 'lid on a hinge', joint: 'hinge' }],
};
const score = (model, to = answer) => outlineScore(kernel, to, model);
const turn = (points, deg, [cx, cy]) => {
  const [c, s] = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
  return points.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
};

test('the right model scores near 100, a wrong height less, and one without its lid still less', () => {
  const good = score(right);
  assert.ok(good.total > 98, `${good.total}`);
  assert.deepEqual(good.missing, []);
  const high = score(part([box(45), { ...lid, at: [0, 0, 45] }], [{ ...hinge, at: [-50, 0, 45] }]));
  assert.ok(high.total < good.total - 5, `${high.total}`);
  const open = score(part([box()]));
  assert.ok(open.total < high.total - 5, `${open.total}`);
  assert.deepEqual(open.missing, ['lid', 'lid on a hinge']);
  assert.match(describe('open.json', open), /^open\.json: \d+ out of 100\n[^]*missing: lid, lid on a hinge$/);
});

test('an answer without parts, and with its outlines at the top level, works', () => {
  const plain = score(right, { what: 'a box', ...outlines });
  assert.ok(plain.total > 98);
  assert.equal(plain.parts, null);
  assert.deepEqual(plain.widths, {});
  assert.deepEqual(plain.views, {});
  assert.doesNotMatch(describe('box', plain), /parts|widths|views/);
});

test('size, direction, a tilted picture and a lid that rests a little open make no difference', () => {
  const wedge = { box: outlines.box, lid: [[100, 300], [100, 280], [500, 240], [500, 300]] };
  const shape = (points) => ({ kind: 'path', start: points[0], to: points.slice(1) });
  // Twice as large, the other way round, and along Y.
  const other = part([
    { id: 'a', type: 'extrude', depth: 60, shape: rect(120, 200) },
    { id: 'b', type: 'extrude', group: 'top', axis: '+X', both: true, depth: 100, shape: shape([[100, 60], [100, 70], [-100, 90], [-100, 60]]) },
  ]);
  const tilted = Object.fromEntries(Object.entries(wedge).map(([name, points]) => [name, turn(points, 5, [0, 0])]));
  assert.ok(score(other, { outlines: tilted, tilt_deg: 5, width_over_length: answer.width_over_length }).total > 98);

  const ajar = score(right, { ...answer, outlines: { ...outlines, lid: turn(outlines.lid, -6, [100, 300]) } });
  assert.deepEqual(ajar.angles, { lid_hinge: 6 });
  assert.ok(ajar.total > 97, `${ajar.total}`);
});

test('a width over 1 shows that the thing is seen across its short side', () => {
  const end = { outlines: { box: [[0, 0], [60, 0], [60, 30], [0, 30]] }, width_over_length: { box: 100 / 60 } };
  assert.ok(score(part([box()]), end).total > 98);
});

// A bar along `axis` with this outline across it: points to the side and upwards.
const bar = (points, axis = '+X') => part([{ id: 'bar', type: 'extrude', axis, both: true, depth: 100, shape: { kind: 'path', start: points[0], to: points.slice(1) } }]);
const side = { outlines: { bar: [[0, 0], [400, 0], [400, 160], [0, 160]] } };

test('a front view that narrows to the top tells a tapered body from a block, at any size, tilt and direction', () => {
  const block = bar([[-30, 0], [30, 0], [30, 40], [-30, 40]]);
  const tapered = [[-30, 0], [30, 0], [20, 40], [-5, 40]];
  const seen = [[0, 80], [120, 80], [100, 0], [50, 0]];
  const to = { ...side, views: { front: { outline: turn(seen, 7, [0, 0]), tilt_deg: 7 } } };
  assert.ok(Math.abs(score(block, side).total - score(bar(tapered), side).total) < 1e-9);
  for (const model of [bar(tapered), bar(tapered.map(([x, y]) => [-x, y])), bar(tapered, '+Y')]) {
    const good = score(model, to);
    assert.ok(good.views.front > 0.97, `${good.views.front}`);
    assert.ok(good.total > score(block, to).total + 5);
  }
  const plain = score(block, to);
  assert.ok(Math.abs(plain.total - 100 * (2 * plain.whole + plain.pieces.bar + plain.views.front) / 4) < 1e-9);
  assert.match(describe('block', plain), /\n  views: front \d\d\n/);
});

test('a view from above tells an L from a block, whichever way round it lies', () => {
  const corners = [[-50, -30], [50, -30], [50, 0], [-20, 0], [-20, 30], [-50, 30]];
  const flat = (points) => part([{ id: 'bar', type: 'extrude', depth: 40, shape: { kind: 'path', start: points[0], to: points.slice(1) } }]);
  const to = { ...side, views: { top: { outline: corners.map(([x, y]) => [2 * x, -2 * y]) } } };
  for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const { top } = score(flat(corners.map(([x, y]) => [a * x, b * y])), to).views;
    assert.ok(top > 0.97, `${a} ${b}: ${top}`);
  }
  assert.ok(score(flat(corners.map(([x, y]) => [-y, x])), to).views.top > 0.97);
  assert.ok(score(part([{ ...box(40), hollow: undefined }]), to).views.top < 0.7);
});

test('a model of which nothing can be built scores nothing for its shape', () => {
  const none = score(part([{ ...box(), depth: 'nowhere' }]));
  assert.equal(none.whole, 0);
  assert.deepEqual(score(part([{ ...box(), depth: 'nowhere' }]), { ...side, views: { top: { outline: side.outlines.bar } } }).views, { top: 0 });
  assert.deepEqual(none.missing, ['box', 'lid', 'lid on a hinge']);
  assert.ok(none.total < 20);
});

test('each test on the steps tells', () => {
  const model = part([
    box(),
    lid,
    { id: 'holes', type: 'hole', axis: 'x' },
    { id: 'slot', type: 'extrude', op: 'cut', group: 'tray' },
    { id: 'hidden', type: 'spring', off: true },
  ], [hinge, { id: 'tray_slide', type: 'slide', group: 'tray' }, { id: 'idle', type: 'slide', group: 'gone' }]);
  const cases = [
    [{ type: 'spring' }, false],
    [{ type: ['spring', 'hole'] }, true],
    [{ op: 'cut', at_least: 2 }, true],
    [{ op: 'cut', at_least: 3 }, false],
    [{ type: 'hole', axis: 'length' }, true],
    [{ type: 'hole', axis: 'width' }, false],
    [{ type: 'hole', axis: '-X' }, false],
    [{ axis: 'height', op: 'cut' }, true],
    [{ hollow: true, moving: true }, false],
    [{ hollow: false, moving: true, at_least: 2 }, true],
    [{ joint: 'slide' }, true],
    [{ joint: 'slide', at_least: 2 }, false],
    [{ joint: 'slide', op: 'cut' }, true],
    [{ joint: 'hinge', op: 'cut' }, false],
  ];
  for (const [entry, found] of cases) assert.equal(hasPart(model, entry), found, JSON.stringify(entry));
  assert.equal(hasPart(model, { type: 'hole', axis: 'width' }, 'Y'), true);
});

test('a slip in the answer is named', () => {
  assert.throws(() => readAnswer({ what: 'nothing' }), /no outlines/);
  assert.throws(() => readAnswer({ outlines: { box: [[0, 0]] } }), /"box" is not a list/);
  assert.throws(() => readAnswer({ outlines, width_over_length: { foot: 1 } }), /"foot", which has no outline/);
  assert.throws(() => readAnswer({ outlines, parts: [{ label: 'lid', holow: true }] }), /unknown test "holow"/);
  assert.throws(() => readAnswer({ outlines, parts: [{ label: 'lid' }] }), /has no test/);
  const views = (given) => () => readAnswer({ outlines, views: given });
  assert.throws(views([]), /views is not an object/);
  assert.throws(views({ back: { outline: outlines.box } }), /unknown view "back"/);
  assert.throws(views({ front: outlines.box }), /"front" is not an object with an "outline"/);
  assert.throws(views({ front: { outline: outlines.box, tilt: 2 } }), /"front" has an unknown field "tilt"/);
  assert.throws(views({ top: { outline: [[0, 0]] } }), /view "top" is not a list/);
  assert.throws(views({ top: { outline: outlines.box, tilt_deg: '2' } }), /tilt_deg of the view "top" is not a number/);
  assert.throws(() => score(right, { outlines, views: { top: { outline: [[0, 0], [1, 0], [2, 0]] } } }), /view "top" has no area/);
});

test('the command line prints a score for each file', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-outline-score-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = (name, data) => {
    writeFileSync(path.join(dir, name), JSON.stringify(data));
    return path.join(dir, name);
  };
  const script = path.join(import.meta.dirname, '../scripts/outline-score.mjs');
  const out = execFileSync(process.execPath, [script, file('answer.json', answer), file('right.json', { part: right }), file('open.json', part([box()]))], { encoding: 'utf8' });
  assert.match(out, /right\.json: (9[89]|100) out of 100/);
  assert.match(out, /open\.json: \d\d out of 100[^]*missing: lid, lid on a hinge/);
});
