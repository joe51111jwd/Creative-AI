// The live camera: keeps a sharp picture of each side as the part is turned,
// and grabs the frame that goes with what was just said.

import { captions, inRows, pickMovement } from './movement.js';
import { plain } from './pieces.js';
import { keepFile, tally, trace } from './trace.js';

const SIG_W = 40;
const SIG_H = 30;
export const SIG_LENGTH = SIG_W * SIG_H;
const MOST_VIEWS = 40; // a whole session; each is only two JPEG files
const HOLE = 1.5; // times as long without a picture is too much to give for a sharper one
export const FADE = 0.8; // each look, so a change is down to a tenth after 2.6 seconds
const SAME = 8; // two pictures closer than this show the same scene; a small part held up can add as little as this
const MOVED = 6; // average change in the window; camera noise stays well below
const OTHER = 13; // two whole views further apart than this show different sides
const DETAIL = 12; // the same for the window around the part; held steady in a real session it stayed under 10.2
const GATHERED = 0.4; // share of all change that the window holds when one thing moved; spread evenly it is a quarter
const FAINT = 0.1; // of the strongest movement; a patch with less in all is noise or a shadow
const FILLS = 0.85; // of the frame; a box larger than this says nothing about where the part is
const HOLD = 1500; // ms the best picture of a moving scene waits for a better one
const CLEAR = 0.25; // of the sharpest seen lately; less is blurred
const LATELY = 12; // looks, about 3 seconds
const BETTER = 1.2; // times as sharp, to take the place of a picture that is as good as chosen
const SHARP_W = 320;
const FEW = 12; // cells of the 300 in the window; when fewer moved, they do not tell where the part is
const STANDS = 0.25; // of the cells a new box leaves out; when fewer changed, the thing still stands there
const GONE = 0.5; // of those cells; when more changed, it was moved away
const DARK = 20; // of 255; a black stapler's inside stayed under this for seconds on end, and never once a lamp was held to it
const AROUND = 0.15; // of a piece's size, left on each side of it in its own picture
const PIECE_MOST = 1600; // px, the longest side of that picture
const PART_LONG = 1500; // px, the longest side of a picture cut to the part
const PART_GROWS = 2.2; // most times it is enlarged for that; beyond it there is only blur
const REMEMBER = 8000; // ms of small frames, to show a movement from
const JUST = 30000; // ms a movement that has ended waits for a request to take it along
const FRAME = 480; // px, the longest side of one
const CAPTION = 32; // px, the strip above each in the picture of a movement

// Of the unsent pictures the camera took, the one that is missed least: of the two that follow each
// other fastest the less sharp one, unless that leaves a much larger hole than the other would. The
// first one is where the session starts, and the newest only counts as a neighbour.
function crowded(views) {
  const waits = (v) => !v.sent && !v.added;
  const row = views.filter(waits);
  const old = views.slice(0, -1).filter(waits).length;
  if (old < 2) return old ? row[0] : undefined;
  const hole = (i) => (i > 0 && i < row.length - 1 ? row[i + 1].kept - row[i - 1].kept : Infinity);
  const gap = (i) => row[i].kept - row[i - 1].kept;
  let i = 1;
  for (let j = 2; j < old; j++) if (gap(j) < gap(i)) i = j;
  const [a, b] = [hole(i - 1), hole(i)];
  if (a > b * HOLE) return row[i];
  if (b > a * HOLE) return row[i - 1];
  return row[i - 1].sharp < row[i].sharp ? row[i - 1] : row[i];
}

// Which picture to let go of for the newest. Of those Claude has seen, one whose side is shown
// by another too goes first, then one it did not place, then one that alone names a piece. Then
// one it has not seen, where the camera took them closest together, so that what stays spans the
// whole session. The only picture of a side goes last, the oldest first. -1 when only added photos
// are left that it has not seen.
export function leastNeeded(views) {
  const old = views.slice(0, -1);
  const sent = old.filter((v) => v.sent);
  const alike = ({ seen }) => views.filter((v) => v.seen?.side === seen.side && v.seen.open === seen.open).length;
  const names = (v) => (v.seen?.pieces ?? []).map(plain);
  const alone = (v) => names(v).some((name) => views.every((o) => o === v || !names(o).includes(name)));
  const spare = sent
    .filter((v) => v.seen && alike(v) > 1)
    .map((v) => ({ v, alone: alone(v), alike: alike(v), sure: Boolean(v.seen.sure), sharp: v.sharp ?? Number.MAX_VALUE })) // an added photo has no `sharp`, and was chosen by hand
    .sort((a, b) => a.alone - b.alone || b.alike - a.alike || a.sure - b.sure || a.sharp - b.sharp);
  const next = spare[0]?.alone === false ? spare[0].v : (sent.find((v) => !v.seen) ?? spare[0]?.v ?? crowded(views) ?? sent[0]);
  return views.indexOf(next);
}

// The kept picture that has taken the place of this one, or this one itself. Whoever holds on
// to a picture while the camera goes on (a request, a reminder) asks here for its side.
export function current(shot) {
  while (shot?.better) shot = shot.better;
  return shot;
}

// Where to cut the close-up: the half-width, half-height window holding the
// most change, as fractions of the frame. The middle when nothing moved much.
export function closeWindow(change, cols = SIG_W, rows = SIG_H) {
  const w = cols / 2;
  const h = rows / 2;
  const middle = { x: 0.25, y: 0.25 };
  if (!change) return middle;
  const windows = [];
  for (let y = 0; y <= rows - h; y++) {
    for (let x = 0; x <= cols - w; x++) {
      let sum = 0;
      let sx = 0;
      let sy = 0;
      for (let j = y; j < y + h; j++) {
        for (let i = x; i < x + w; i++) {
          const c = change[j * cols + i];
          sum += c;
          sx += c * (i + 0.5);
          sy += c * (j + 0.5);
        }
      }
      windows.push({ x, y, sum, cx: sx / sum - w / 2, cy: sy / sum - h / 2 });
    }
  }
  const nearest = (list, x, y) => list.reduce((a, b) => (Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a));
  const most = Math.max(...windows.map((v) => v.sum));
  if (!(most / (w * h) > MOVED)) return middle;
  // Many windows can hold a small part whole: take the one it sits in the middle of.
  const good = windows.filter((v) => v.sum >= most * 0.97);
  const { cx, cy } = nearest(good, cols / 4, rows / 4);
  const best = nearest(good, cx, cy);
  // Windows go cell by cell; settle the last half cell, but stay in the frame.
  const settle = (to, from, end) => Math.min(end, Math.max(0, from - 0.5, Math.min(from + 0.5, to)));
  return { x: settle(cx, best.x, cols - w) / cols, y: settle(cy, best.y, rows - h) / rows };
}

// How sharp a grey picture is: the variance of how much each pixel stands out from the four around it.
// With a `mask` only the pixels it marks count.
export function sharpness(grey, w, h, mask) {
  let sum = 0;
  let square = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (mask && !mask[i]) continue;
      n++;
      const edge = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w];
      sum += edge;
      square += edge * edge;
    }
  }
  return n ? square / n - (sum / n) ** 2 : 0;
}

export function greyOf(data) {
  const grey = new Float32Array(data.length / 4);
  for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
  return grey;
}

// The same window when it tells where the part is: null when nothing moved, or everything did.
export function partWindow(change, at = closeWindow(change)) {
  let inside = 0;
  eachCell(at, (i) => (inside += change[i]));
  const all = change.reduce((sum, c) => sum + c, 0);
  return inside / WINDOW > MOVED && inside / all >= GATHERED ? at : null;
}

const WINDOW = (SIG_W / 2) * (SIG_H / 2);
function eachCell(at, visit) {
  const x = Math.round(at.x * SIG_W);
  const y = Math.round(at.y * SIG_H);
  for (let j = y; j < y + SIG_H / 2; j++) for (let i = x; i < x + SIG_W / 2; i++) visit(j * SIG_W + i);
}

// The cells that moved clearly, in patches that hang together, as lists of indexes. What at least
// a quarter of the frame shares is a change of light, not a part. A cell on its own is noise.
function movedPatches(change) {
  const light = change.toSorted()[change.length >> 2];
  const left = new Set();
  change.forEach((c, i) => c - light > MOVED && left.add(i));
  const patches = [];
  for (const first of left) {
    const patch = [first];
    left.delete(first);
    for (const i of patch) {
      const x = i % SIG_W;
      for (let up = -SIG_W; up <= SIG_W; up += SIG_W) {
        for (let k = Math.max(0, x - 1); k <= Math.min(SIG_W - 1, x + 1); k++) {
          const next = i - x + up + k;
          if (left.delete(next)) patch.push(next);
        }
      }
    }
    if (patch.length > 1) patches.push(patch);
  }
  return patches;
}

// Whether a box of movement stands apart from the part as a piece held next to it does: straight above, below
// or beside it, and no further off than the part is long. Both are [x, y, w, h] in cells.
function heldApart(piece, part) {
  const gap = (k) => Math.max(piece[k] - part[k] - part[k + 2], part[k] - piece[k] - piece[k + 2]); // below 0 where they overlap
  return Math.min(gap(0), gap(1)) < 0 && Math.max(gap(0), gap(1)) <= Math.max(part[2], part[3]);
}

// The whole part, as [x, y, w, h] in fractions of the frame: a tight box around the patches of
// movement that reach into the window `at`, or without one, the window around the strongest patch,
// and around the pieces held apart from those. Null when nothing moved clearly, when the movement is
// spread over the frame, or when another clear patch may or may not be a piece: a cut could lose it.
export function partBox(change, at) {
  const weigh = (cells) => cells.reduce((sum, i) => sum + change[i], 0);
  const patches = movedPatches(change).map((cells) => ({ cells, sum: weigh(cells) }));
  if (!patches.length) return null;
  const main = patches.reduce((a, b) => (b.sum > a.sum ? b : a));
  const boxOf = (cells) => {
    const xs = cells.map((i) => i % SIG_W);
    const ys = cells.map((i) => Math.floor(i / SIG_W));
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return [x, y, Math.max(...xs) + 1 - x, Math.max(...ys) + 1 - y];
  };
  const around = ([x, y, w, h]) => {
    const start = (from, size, full) => Math.min(0.5, Math.max(0, (from + size / 2) / full - 0.25));
    return { x: start(x, w, SIG_W), y: start(y, h, SIG_H) };
  };
  const near = new Set();
  eachCell(at ?? around(boxOf(main.cells)), (i) => near.add(i));
  const clear = patches.filter((p) => p.sum >= main.sum * FAINT);
  const part = clear.filter((p) => p.cells.some((i) => near.has(i))).flatMap((p) => p.cells);
  if (!part.length) return null;
  let box = boxOf(part);
  const share = () => (box[2] * box[3]) / (SIG_W * SIG_H);
  const inside = weigh(part);
  const outside = patches.reduce((sum, p) => sum + p.sum, 0) - inside;
  const gathered = inside >= GATHERED * (inside + outside) && inside / share() > 2 * (outside / (1 - share())); // spread evenly, both are as dense
  if (!gathered) return null;
  const apart = clear.filter((p) => !p.cells.some((i) => near.has(i)));
  while (apart.length) {
    const next = apart.findIndex((p) => heldApart(boxOf(p.cells), box));
    if (next < 0) return null;
    part.push(...apart.splice(next, 1)[0].cells);
    box = boxOf(part);
  }
  return share() <= FILLS ? [box[0] / SIG_W, box[1] / SIG_H, box[2] / SIG_W, box[3] / SIG_H] : null;
}

// The box around everything that is there, when only a piece of it may have moved: `box` is what
// moved in the picture with signature `sig`, and `stood` is { box, sig } of the last time all of it
// was seen at rest. What the new box leaves out of that one still stands there when it looks as it
// did, so the box goes around both. When it changed, the thing was moved away and the new box counts
// alone. Null when that can't be told, or the two fill the frame, so that the whole picture is sent.
export function wholeBox(box, sig, stood) {
  if (!box || !stood) return box;
  const edges = ([x, y, w, h]) => [x * SIG_W, y * SIG_H, (x + w) * SIG_W, (y + h) * SIG_H].map(Math.round);
  const [now, old] = [edges(box), edges(stood.box)];
  const within = ([left, top, right, bottom], x, y) => x >= left && x < right && y >= top && y < bottom;
  const leftOut = [];
  const room = [];
  sig.forEach((v, i) => {
    const [x, y] = [i % SIG_W, Math.floor(i / SIG_W)];
    if (!within(now, x, y)) (within(old, x, y) ? leftOut : room).push(v - stood.sig[i]);
  });
  if (!leftOut.length) return box;
  if (!room.length) return null;
  const light = room.sort((a, b) => a - b)[room.length >> 1]; // what the room changed by is not the part
  const changed = leftOut.filter((d) => Math.abs(d - light) > MOVED).length / leftOut.length;
  if (changed > GONE) return box;
  if (changed > STANDS) return null;
  const [left, top] = [0, 1].map((k) => Math.min(now[k], old[k]));
  const [right, bottom] = [2, 3].map((k) => Math.max(now[k], old[k]));
  const both = [left / SIG_W, top / SIG_H, (right - left) / SIG_W, (bottom - top) / SIG_H];
  return both[2] * both[3] <= FILLS ? both : null;
}

// Whether more than a stray cell looks different.
const cellsDiffer = (a, b) => a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > MOVED), 0) > 1;

// The cells the part covers: those in the window that moved, and the ones next to them. When too
// few moved, as when it is held still, it is where it was the `last` time; null if it never moved.
// A part that gets lighter or darker shifts the mean, and with it every cell of the room: the
// quietest quarter of the frame tells by how much, and only what moved more than that counts.
export function partCells(change, at, last = null) {
  const cells = new Uint8Array(SIG_W * SIG_H);
  const room = change.slice().sort()[Math.floor(change.length / 4)];
  let moved = 0;
  eachCell(at, (i) => {
    if (!(change[i] - room > MOVED)) return;
    moved++;
    const x = i % SIG_W;
    const y = (i - x) / SIG_W;
    for (let j = Math.max(0, y - 1); j <= Math.min(SIG_H - 1, y + 1); j++) cells.fill(1, j * SIG_W + Math.max(0, x - 1), j * SIG_W + Math.min(SIG_W, x + 2));
  });
  return moved < FEW ? last : { at, cells };
}

// Which pixels of the window, drawn w by h, lie in those cells.
export function partMask({ at, cells }, w, h) {
  const mask = new Uint8Array(w * h);
  const cell = (from, k, size, count) => Math.min(count - 1, Math.floor(from * count + ((k + 0.5) / size) * (count / 2)));
  const cols = Array.from({ length: w }, (_, x) => cell(at.x, x, w, SIG_W));
  for (let y = 0; y < h; y++) {
    const row = cell(at.y, y, h, SIG_H) * SIG_W;
    for (let x = 0; x < w; x++) mask[y * w + x] = cells[row + cols[x]];
  }
  return mask;
}

// How light the darkest fifth of what moves in the window is, 0 to 255. Less than that would miss
// a narrow part, more would take in the wall behind it. A dark room that stands still does not count.
export function partLight(grey, change, at) {
  const moved = [];
  eachCell(at, (i) => change[i] > MOVED && moved.push(grey[i]));
  const darkest = moved.sort((a, b) => a - b).slice(0, Math.ceil(moved.length / 5));
  return darkest.reduce((sum, g) => sum + g, 0) / darkest.length;
}

function differ(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}

// Whether something changed around the part, however small it is in the whole view.
function detailDiffers(a, b, at) {
  let mean = 0;
  eachCell(at, (i) => (mean += (a[i] - b[i]) / WINDOW)); // ignore a change of light
  let s = 0;
  eachCell(at, (i) => (s += Math.abs(a[i] - b[i] - mean)));
  return s / WINDOW > DETAIL;
}

// Whether two signatures show different sides. Without a window only the whole view counts.
export const otherSide = (a, b, at) => differ(a, b) > OTHER || (!!at && detailDiffers(a, b, at));

const jpeg = (canvas, q = 0.88) => new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', q));

// Where the whole part is in a picture, as [x, y, w, h] in fractions: as the camera saw it, or else
// around the pieces Claude placed there. Null when it left one out, as a cut could then lose it.
export function boxToCut({ box, seen }) {
  if (box) return box;
  const boxes = Object.entries(seen?.boxes ?? {});
  const placed = new Set(boxes.map(([name]) => plain(name)));
  if (!boxes.length || !seen.pieces?.length || !seen.pieces.every((name) => placed.has(plain(name)))) return null;
  const [x, y] = [0, 1].map((k) => Math.min(...boxes.map(([, b]) => b[k])));
  const [right, bottom] = [0, 1].map((k) => Math.max(...boxes.map(([, b]) => b[k] + b[k + 2])));
  return [x, y, right - x, bottom - y];
}

// The pixels to cut for a box in a picture of this size, with some room around it: [left, top, width, height].
export function cutAround([x, y, w, h], width, height) {
  const span = (from, size, full) => {
    const start = Math.max(0, Math.round((from - size * AROUND) * full));
    return [start, Math.min(full, Math.round((from + size * (1 + AROUND)) * full)) - start];
  };
  const [left, wide] = span(x, w, width);
  const [top, high] = span(y, h, height);
  return [left, top, wide, high];
}

// How many times larger a cut of the part is drawn.
export const partScale = (width, height) => Math.min(PART_GROWS, PART_LONG / Math.max(width, height));

// A box in fractions of a cut, in fractions of the whole picture. `region` is where the cut was, in those too.
export const inWhole = ([x, y, w, h], [left, top, width, height]) => [left + x * width, top + y * height, w * width, h * height];

async function cutOut(shot, box, scale) {
  const bitmap = await createImageBitmap(shot.blob);
  const [left, top, width, height] = cutAround(box, bitmap.width, bitmap.height);
  const region = [left / bitmap.width, top / bitmap.height, width / bitmap.width, height / bitmap.height];
  const k = scale(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * k));
  canvas.height = Math.max(1, Math.round(height * k));
  canvas.getContext('2d').drawImage(bitmap, left, top, width, height, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { blob: await jpeg(canvas, 0.9), region };
}

// The part of a kept picture that shows one piece, as a JPEG. `box` is one of its `seen.boxes`:
// [x, y, w, h] in fractions. Null without a box, so that the whole picture is sent.
export async function cutPiece(shot, box) {
  return box ? (await cutOut(shot, box, (w, h) => Math.min(1, PIECE_MOST / Math.max(w, h)))).blob : null;
}

// The picture cut to the whole part, and the `region` of it that was cut. Null when nobody knows where the part is.
export async function cutPart(shot) {
  const box = boxToCut(shot);
  return box && cutOut(shot, box, partScale);
}

function paint(source, sw, sh, longest) {
  const k = Math.min(1, longest / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * k);
  c.height = Math.round(sh * k);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c;
}

// A frame as small as those a movement is shown with.
export const smallFrame = (source, width, height) => paint(source, width, height, FRAME);

// The frames of a movement as one JPEG, each under its number and time.
export function drawMovement(shown) {
  const width = Math.max(...shown.map((f) => f.canvas.width));
  const height = Math.max(...shown.map((f) => f.canvas.height)) + CAPTION;
  const places = inRows(shown.length);
  const [column, row] = places.reduce(([a, b], [x, y]) => [Math.max(a, x), Math.max(b, y)]);
  const sheet = Object.assign(document.createElement('canvas'), { width: width * (column + 1), height: height * (row + 1) });
  const g = sheet.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, sheet.width, sheet.height);
  g.fillStyle = '#000';
  g.font = `bold ${CAPTION * 0.7}px sans-serif`;
  g.textBaseline = 'middle';
  const texts = captions(shown);
  places.forEach(([x, y], i) => {
    g.fillText(texts[i], x * width + 8, y * height + CAPTION / 2);
    g.drawImage(shown[i].canvas, x * width, y * height + CAPTION);
  });
  return jpeg(sheet);
}

// iPhones save HEIC, which Chrome cannot read. The local server can turn it into a JPEG.
async function openPhoto(file) {
  const open = (blob) => createImageBitmap(blob, { imageOrientation: 'from-image' });
  try {
    return await open(file);
  } catch (err) {
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) throw err;
    if (!/^ftyp(hei|hev|mif1|msf1)/.test(await file.slice(4, 12).text())) throw err;
    const res = await fetch('/jpeg', { method: 'POST', body: file });
    if (!res.ok) throw err;
    return open(await res.blob());
  }
}

// What to say when the camera did not start, or nothing when `e` does not come from the camera or says no more than its
// own words. `again` is how to try again there, `refused` what to say there when it is not allowed, and `without` what works with no camera.
export function cameraProblem(e, { again, refused, without = '' }) {
  if (!e.camera) return '';
  if (e.name === 'NotFoundError') return `No camera was found. Connect one, then ${again}.${without && ` ${without}`}`;
  if (e.name === 'NotAllowedError') return refused ?? `The camera is not allowed. Click the camera icon in the address bar, allow it, then ${again}. On a Mac, also check System Settings, Privacy & Security, Camera.`;
  if (['NotReadableError', 'AbortError'].includes(e.name)) return `The camera could not start. Another app, such as a video call, may be using it. Close that app, then ${again}.`;
  return '';
}

// `onViews` is given the kept pictures at every change, and true when they were put back after a reload.
// `want` adds to what is asked of the camera (a device, a frame rate).
// `onDark` is called at every look for as long as the part has been too dark for about 3 seconds.
export function createCamera(video, { onViews = () => {}, onDark = () => {}, want = () => ({}) } = {}) {
  let stream = null;
  let facing = 'environment';
  let timer = 0;
  let views = [];
  let empty = []; // signatures of scenes known to show no part
  let previous = null;
  const change = new Float32Array(SIG_W * SIG_H); // how much each cell changed lately
  let box = null; // where the whole part was when something last moved
  let boxed = null; // what the picture looked like then
  let stood = null; // the last box that held everything, once at rest, and its picture: { box, sig }
  let still = 0;
  let rest = null; // what the picture looked like when it last came to a stop
  let restCut = null; // the close-up window then; with nothing moving it would go back to the middle
  let held = null; // the sharpest picture of the moving scene in view, not kept yet
  let dark = 0; // looks in a row at a part too dark to make out
  let recent = []; // how sharp the last looks were
  let part = null; // the cells it covered when it last moved
  let drawnAt = []; // when the last full-size pictures were drawn
  let frames = []; // the last seconds, small and not encoded: { canvas, sig, at }
  let ended = null; // the last movement that came to rest and was not sent: { shown, at }
  let used = 0; // until when what moved was sent already
  let using = false; // a movement was sent before it had ended, so the rest of it counts as sent too
  const coming = new Set(); // chosen, but still being turned into a JPEG
  let serial = 0;
  const small = document.createElement('canvas');
  small.width = SIG_W;
  small.height = SIG_H;
  const sg = small.getContext('2d', { willReadFrequently: true });

  const patch = document.createElement('canvas');
  const wg = patch.getContext('2d', { willReadFrequently: true });

  // A tiny grey copy: enough to tell one side of the part from another.
  function tiny(source) {
    sg.drawImage(source, 0, 0, SIG_W, SIG_H);
    return greyOf(sg.getImageData(0, 0, SIG_W, SIG_H).data);
  }
  function signature(source, grey = tiny(source)) {
    const mean = grey.reduce((a, b) => a + b, 0) / grey.length;
    return grey.map((g) => g - mean); // ignore exposure changes
  }

  const alike = (a, b) => differ(a.sig, b.sig) < SAME;
  // A picture does not stand for a kept side whose detail it lacks, or that side would never be sent.
  const same = (shot, side) => alike(shot, side) && !(side.at && detailDiffers(shot.sig, side.sig, side.at));

  // Neither shows a detail that the other lacks, so the sharper one can stand for both.
  const sameDetail = (a, b) => same(a, b) && same(b, a);

  function draw(source, sw, sh, at = closeWindow()) {
    const canvas = paint(source, sw, sh, 2400);
    // Pictures are shrunk to about 1.2 megapixels on the way to Claude, which
    // blurs small details and ruler ticks, so the part also travels at full
    // resolution. Both are drawn before waiting, or the video would move on.
    let cut = null;
    if (sw * sh > 1.6e6) {
      cut = document.createElement('canvas');
      cut.width = Math.round(sw / 2);
      cut.height = Math.round(sh / 2);
      cut.getContext('2d').drawImage(source, Math.round(sw * at.x), Math.round(sh * at.y), cut.width, cut.height, 0, 0, cut.width, cut.height);
    }
    return { canvas, cut, sig: signature(source) };
  }

  // `file` is the picture itself, where it is a JPEG already.
  async function encode({ canvas, cut, sig }, file) {
    const [blob, close] = await Promise.all([file ?? jpeg(canvas), cut && jpeg(cut, 0.9)]);
    return { id: ++serial, blob, close, sig, width: canvas.width, height: canvas.height, sent: false };
  }

  // The video keeps its last frame when the camera drops out, so ask the track too.
  // A phone used as the camera mutes its track when it pauses.
  const live = () => {
    const track = stream?.getVideoTracks()[0];
    return track?.readyState === 'live' && !track.muted && video.readyState >= 2 && video.videoWidth > 0;
  };
  const grab = async () => {
    if (!live()) return null;
    tally('pictures taken for modelling');
    const cut = closeWindow(change);
    const place = { at: partWindow(change, cut), box, sharp: sharpIn(cut) };
    return Object.assign(await encode(draw(video, video.videoWidth, video.videoHeight, cut)), place);
  };

  // Writes a kept picture into the recording, if one is running.
  const record = (shot, more) => {
    shot.event = trace('view', { view: shot.id, file: keepFile(`views/${String(shot.id).padStart(3, '0')}.jpg`, shot.blob), width: shot.width, height: shot.height, ...(shot.box && { box: shot.box }), ...more });
  };

  // `old` is the picture of the same side that this one takes the place of.
  function keep(shot, old) {
    shot.url = URL.createObjectURL(shot.blob);
    shot.kept = old?.kept ?? Date.now(); // a better picture does not make the side wait longer
    record(shot, old && { replaces: old.id });
    if (old) {
      // Claude knows this side already, so a better picture of it asks for no new look.
      Object.assign(shot, { sent: old.sent, seen: old.seen });
      old.better = shot;
      URL.revokeObjectURL(old.url);
      views[views.indexOf(old)] = shot;
    } else views.push(shot);
    while (views.length > MOST_VIEWS) {
      const i = leastNeeded(views);
      if (i < 0) break;
      URL.revokeObjectURL(views.splice(i, 1)[0].url);
    }
    onViews(views);
  }

  // The window of a picture as a small grey copy, and its height.
  function greyIn(source, w, h, at) {
    const height = Math.round((SHARP_W * h) / w);
    if (patch.width !== SHARP_W || patch.height !== height) Object.assign(patch, { width: SHARP_W, height });
    wg.drawImage(source, w * at.x, h * at.y, w / 2, h / 2, 0, 0, SHARP_W, height);
    return { grey: greyOf(wg.getImageData(0, 0, SHARP_W, height).data), height };
  }

  // How sharp the live picture is on the part, or in the whole window until something has moved.
  function sharpIn(cut) {
    const { grey, height } = greyIn(video, video.videoWidth, video.videoHeight, part?.at ?? cut);
    return sharpness(grey, SHARP_W, height, part && partMask(part, SHARP_W, height));
  }
  function sharpAt(cut) {
    const found = partCells(change, cut, part);
    if (found && !part) recent = []; // those were of the room, and say nothing about the part
    part = found;
    return sharpIn(cut);
  }

  const clear = (sharp) => sharp >= Math.max(...recent) * CLEAR;
  const isEmpty = (sig) => empty.some((e) => differ(e, sig) < SAME);

  // Where a picture would go: 'new' for a place of its own, the kept side it is a
  // sharper picture of, or null when it adds nothing. A changed detail makes a new side only
  // when held steady: while the part moves, every look differs around it.
  function placeFor({ sig, at, sharp }, steady) {
    if (isEmpty(sig)) return null;
    if ([...views, ...coming].every((v) => otherSide(sig, v.sig, steady && at))) return 'new';
    return views.find((v) => !v.added && sameDetail({ sig, at }, v) && sharp > v.sharp * BETTER) ?? null;
  }

  // A camera may find its focus only after the part was kept, and that alone hardly counts as movement.
  function cameIntoFocus(sig, at) {
    const place = placeFor({ sig, at, sharp: sharpIn(restCut) }, true);
    return !!place && place !== 'new'; // a side that was removed does not come back by itself
  }

  // Three full-size pictures a second at most. Moving scenes get two of them, so
  // that a part held still never has to wait.
  function hold(cut, look, most) {
    const now = Date.now();
    drawnAt = drawnAt.filter((t) => now - t < 1000);
    if (drawnAt.length >= most) return false;
    drawnAt.push(now);
    tally('pictures taken for modelling');
    held = { ...draw(video, video.videoWidth, video.videoHeight, cut), ...look, since: held?.since ?? now };
    return true;
  }

  // Lets go of the held picture, and keeps it if it is worth a place.
  function settle(steady) {
    const best = held;
    held = null;
    if (!best || !(steady || clear(best.sharp))) return;
    const place = placeFor(best, steady);
    if (place) save(best, place);
  }

  async function save(best, place) {
    coming.add(best);
    const shot = await encode(best);
    // A new part was begun, or the scene turned out to show no part.
    if (!coming.delete(best) || isEmpty(best.sig)) return;
    shot.sharp = best.sharp;
    shot.at = best.at ?? place.at;
    shot.box = best.box;
    if (place === 'new') keep(shot);
    else if (views.includes(place)) keep(shot, place);
  }

  const lately = () => frames.filter((f) => Date.now() - f.at <= REMEMBER);

  function forgetBox() {
    box = null;
    boxed = null;
    stood = null;
  }

  function forgetMovement() {
    previous = null;
    frames = [];
    ended = null;
    using = false;
    forgetBox();
    still = 0;
    rest = null;
    held = null;
    dark = 0;
    recent = [];
    part = null;
    change.fill(0);
  }

  const withTimes = async (shown) => Object.assign(await drawMovement(shown), { at: shown.map((f) => f.at) });

  // Several short movements with pauses between them become one, as long as none of them was sent.
  function noteMovement(now) {
    if (using) {
      used = now;
      using = still < 2;
    } else if (still === 2) {
      const shown = pickMovement(frames.filter((f) => f.at >= used));
      if (shown) ended = { shown, at: now };
    }
  }

  function watch() {
    if (!live()) return forgetMovement();
    if (document.hidden) return;
    tally('looks for a new side');
    const grey = tiny(video);
    const now = signature(video, grey);
    const first = !previous;
    if (previous) {
      still = differ(now, previous) < 3.5 ? still + 1 : 0;
      for (let i = 0; i < change.length; i++) change[i] = change[i] * FADE + Math.abs(now[i] - previous[i]);
    }
    previous = now;
    frames = [...lately(), { canvas: smallFrame(video, video.videoWidth, video.videoHeight), sig: now, at: Date.now() }];
    let cut = closeWindow(change);
    const at = partWindow(change, cut);
    // The movement fades once the part is still, so its box stays as it was until the picture changes.
    if (!boxed || cellsDiffer(now, boxed)) {
      box = wholeBox(partBox(change, at), now, stood);
      boxed = now;
    } else if (box) stood = { box, sig: boxed }; // only at rest: while it moves, a box also holds where it just was
    dark = at && partLight(grey, change, at) < DARK ? dark + 1 : 0;
    if (dark >= LATELY) onDark();
    if (held && (differ(held.sig, now) > OTHER || Date.now() - held.since >= HOLD)) settle();
    // Turned so slowly that each look seems still, it is another scene all the same.
    if (still > 2 && rest && differ(rest, now) >= SAME) still = 0;
    noteMovement(frames.at(-1).at);
    if (first || (still > 2 && !cameIntoFocus(now, at))) return;
    if (still > 2) cut = restCut;

    tally('candidates for a new side');
    const sharp = sharpAt(cut);
    const look = { sig: now, at, box, sharp };
    recent = [...recent, sharp].slice(-LATELY);
    const wanted = placeFor(look, still >= 2);
    if (still < 2) {
      if (wanted && clear(sharp) && (!held || sharp > held.sharp)) hold(cut, look, 2);
      return;
    }
    // Held steady for half a second: keep it now, unless a sharper one of this scene was caught on the way.
    const better = held && sameDetail(held, look) && held.sharp > sharp * BETTER;
    if (wanted && !better && !hold(cut, look, 3)) {
      still = 1; // too many just now, so the next look tries again
      return;
    }
    rest = now;
    restCut = cut;
    settle(!!wanted);
  }

  return {
    get live() {
      return live();
    },
    get stream() {
      return stream;
    },
    get views() {
      return views;
    },
    async start(wanted = facing) {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: wanted }, width: { ideal: 2560 }, height: { ideal: 1440 }, ...want() },
      }).catch((e) => {
        throw Object.assign(e, { camera: true }); // the same names are used for errors of other things, such as the disk
      });
      stream?.getTracks().forEach((t) => t.stop());
      facing = wanted;
      stream = next;
      forgetMovement();
      video.srcObject = stream;
      await video.play();
      clearInterval(timer);
      timer = setInterval(watch, 260);
    },
    stop() {
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
      forgetMovement();
    },
    flip() {
      return this.start(facing === 'environment' ? 'user' : 'environment');
    },
    grab,
    // What moved in the last seconds, as one JPEG of up to 6 numbered frames. Null when nothing did.
    // Its `at` holds when each frame was taken.
    async movement() {
      const shown = pickMovement(lately());
      if (!shown) return null;
      ended = null;
      used = Date.now();
      using = still < 2;
      return withTimes(shown);
    },
    // The movement that has just come to rest with the part in view, for a request without words.
    // It is given out once, unless that request fails and gives it back. Null when there is none.
    endedMovement() {
      const taken = ended;
      if (!taken || Date.now() - taken.at > JUST || [taken.shown.at(-1).sig, previous].some((sig) => sig && isEmpty(sig))) return null;
      ended = null;
      used = taken.at;
      return { picture: withTimes(taken.shown), giveBack: () => (ended ??= taken) };
    },
    async addPhoto(file) {
      const bitmap = await openPhoto(file);
      const shot = await encode(draw(bitmap, bitmap.width, bitmap.height));
      bitmap.close();
      shot.added = true;
      keep(shot);
      return shot;
    },
    // A picture from an earlier recording, ready for putBack(). Claude has had it, so it asks for no look.
    async reopen(file) {
      const bitmap = await createImageBitmap(file);
      const { width, height } = bitmap;
      const { grey, height: rows } = greyIn(bitmap, width, height, closeWindow());
      const shot = await encode(draw(bitmap, width, height), file);
      bitmap.close();
      return Object.assign(shot, { sharp: sharpness(grey, SHARP_W, rows), sent: true });
    },
    same,
    // As far as is known: only scenes Claude found no part in count as empty.
    shows: (shot) => !empty.some((sig) => differ(sig, shot.sig) < SAME),
    // The picture shows no part: its side goes, and the same scene is not kept again.
    // An added photo that only looks like it stays until Claude has seen it.
    drop(shot) {
      const gone = views.filter((v) => v === shot || ((!v.added || v.sent) && alike(v, shot)));
      empty.push(shot.sig, ...gone.map((v) => v.sig));
      if (!gone.length) return;
      gone.forEach((v) => URL.revokeObjectURL(v.url));
      views = views.filter((v) => !gone.includes(v));
      onViews(views);
    },
    // Pictures kept before a reload or before forget(), oldest first. Any added since then come after them.
    // One that was removed goes to the place `at` that it had.
    putBack(shots, at = 0) {
      if (!shots.length) return;
      // Those from before a reload have no address yet, and their numbers may be taken. The others got theirs here.
      const highest = shots.some((v) => !v.url) ? Math.max(...shots.map((v) => v.id)) : 0;
      views.forEach((v) => (v.id += highest));
      serial += highest;
      shots.forEach((v) => (v.url = URL.createObjectURL(v.blob)));
      views = views.toSpliced(at, 0, ...shots);
      onViews(views, true);
    },
    // Only this picture goes: others that look like it stay, and its scene may be kept again.
    remove(shot) {
      if (!views.includes(shot)) return;
      URL.revokeObjectURL(shot.url);
      views = views.filter((v) => v !== shot);
      onViews(views);
    },
    // A new recording goes on with the same part: it gets every kept picture too, with what is
    // known of it. The room may be another one, so its empty scenes are forgotten.
    keepAgain() {
      empty = [];
      for (const v of views) record(v, { again: true, ...(v.seen?.sure && { side: v.seen.side }) });
      onViews(views);
    },
    forget() {
      empty = [];
      frames = [];
      ended = null;
      held = null;
      forgetBox();
      coming.clear();
      views.forEach((v) => URL.revokeObjectURL(v.url));
      views = [];
      onViews(views);
    },
    // A part that has been held still since before forget() is kept again, though nothing moves.
    lookAnew() {
      still = 0;
      rest = null;
    },
  };
}
