// The proportion of a part, measured in pictures drawn pixel by pixel.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { proportion } from '../src/proportion.js';

const [W, H] = [640, 480];
const TABLE = [205, 180, 140];
const PART = [120, 130, 150];
const dim = (colour, k) => colour.map((v) => v * k);

/** The RGBA pixels of a picture; `colourAt` gives the colour at a point. Each pixel is the mean of four points, as in a photo. */
function draw(colourAt) {
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let i = 0; i < W * H; i++) {
    const [x, y] = [i % W, Math.floor(i / W)];
    const four = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([a, b]) => colourAt(x + a, y + b));
    for (let c = 0; c < 3; c++) data[i * 4 + c] = four.reduce((sum, colour) => sum + colour[c], 0) / 4;
  }
  return data;
}
const measure = (inside, { table = () => TABLE, part = () => PART } = {}) => proportion(draw((x, y) => (inside(x, y) ? part(x, y) : table(x, y))), W, H);

const turned = (shape, degrees, [cx, cy] = [W / 2, H / 2]) => {
  const [c, s] = [Math.cos, Math.sin].map((f) => f((degrees * Math.PI) / 180));
  return (x, y) => shape((x - cx) * c + (y - cy) * s, (y - cy) * c - (x - cx) * s);
};
const rounded = (w, h, r) => (x, y) => Math.hypot(Math.max(0, Math.abs(x) - w / 2 + r), Math.max(0, Math.abs(y) - h / 2 + r)) <= r;
const ellipse = (w, h) => (x, y) => Math.hypot(x / (w / 2), y / (h / 2)) <= 1;
const near = (found, ratio, sure) => {
  assert.ok(found, 'nothing was measured');
  assert.ok(Math.abs(found.ratio / ratio - 1) < 0.01, `${found.ratio} instead of ${ratio}`);
  assert.equal(found.sure, sure);
};

test('a rounded rectangle is measured to 1 percent, however it is turned', () => {
  for (const degrees of [0, 17, 45, 90, 118]) near(measure(turned(rounded(330, 231, 24), degrees)), 0.7, true);
  near(measure(turned(rounded(400, 150, 10), 8)), 0.375, true);
});

test('an ellipse is measured too, but it can be a disc seen at a slant', () => {
  for (const degrees of [0, 30]) near(measure(turned(ellipse(380, 250), degrees)), 250 / 380, false);
});

test('a shadow, loose specks, grain in the table, a hole and a small notch change nothing', () => {
  const body = turned(rounded(330, 231, 24), 0);
  const inside = (x, y) => (body(x, y) && Math.hypot(x - 300, y - 240) > 30 && !(x > 475 && Math.abs(y - 240) < 25)) || Math.hypot(x - 80, y - 70) < 4;
  const table = (x, y) => dim(TABLE, (body(x - 40, y + 30) ? 0.8 : 1) * (1 + 0.03 * Math.sin(y / 5)));
  near(measure(inside, { table }), 0.7, true);
});

test('a dark, a pale and a coloured part are all found', () => {
  for (const colour of [[20, 20, 22], [250, 250, 250], [30, 60, 160]]) near(measure(turned(rounded(330, 231, 24), 10), { part: () => colour }), 0.7, true);
});

test('nothing for a part seen at a slant', () => {
  const trapezoid = (taper) => turned((x, y) => Math.abs(y) < 115 && Math.abs(x) < 165 * (1 + (taper * y) / 230), 0);
  for (const taper of [0.05, 0.1, 0.3]) assert.equal(measure(trapezoid(taper)), null);
  assert.equal(measure(turned((x, y) => Math.abs(y) < 115 && Math.abs(x - y * 0.1) < 165, 0)), null, 'leaning over');
  assert.equal(measure(turned((x, y) => Math.abs(y) < 115 && Math.abs(x) < 165 - Math.abs(y) * 0.06, 0)), null, 'the top and the front of a box');
  assert.equal(measure(turned((x, y) => Math.abs(y) < 115 && Math.abs(x) < 150 + Math.abs(y) * 0.13, 0)), null, 'the two legs of a bracket');
});

test('nothing without an even background', () => {
  const busy = (x, y) => ((Math.floor(x / 40) + Math.floor(y / 40)) % 2 ? TABLE : [70, 90, 60]);
  assert.equal(measure(turned(rounded(330, 231, 24), 0), { table: busy }), null);
});

test('nothing for a part that touches the border of the cut', () => {
  assert.equal(measure(turned(rounded(330, 231, 24), 0, [160, 240])), null);
  assert.equal(measure(turned(rounded(330, 231, 24), 0, [320, 114])), null);
});

test('nothing when a hand holds the part, or a second thing lies beside it', () => {
  const body = turned(rounded(330, 200, 24), 0);
  const thumb = turned(rounded(60, 110, 28), 20, [300, 360]);
  const other = turned(rounded(330, 40, 4), 0, [320, 420]);
  assert.equal(measure((x, y) => body(x, y) || thumb(x, y), { part: (x, y) => (body(x, y) ? PART : [215, 150, 125]) }), null);
  assert.equal(measure((x, y) => body(x, y) || other(x, y)), null);
});

test('nothing when only a label on the part differs from the background', () => {
  const [body, label] = [turned(rounded(400, 300, 24), 0), turned(rounded(220, 130, 5), 0)];
  const white = [230, 230, 230];
  assert.equal(measure(body, { table: () => white, part: (x, y) => (label(x, y) ? [190, 40, 40] : dim(white, 0.7)) }), null);
});

test('nothing for an empty picture or a part too small to measure', () => {
  assert.equal(measure(() => false), null);
  assert.equal(measure(turned(rounded(110, 77, 8), 0)), null);
});
