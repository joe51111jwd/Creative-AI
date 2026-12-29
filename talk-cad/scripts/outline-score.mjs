// How close a model is to the traced side of a real thing, out of 100. Makes no Claude calls.
//   node scripts/outline-score.mjs <answer.json> <part.json>...
// A part file is a project.json or one of the models of a recording. The files are only read.
//
// The answer file describes the real thing, for a box with a lid for example:
//   {
//     "tilt_deg": 1.5,
//     "outlines": { "box": [[100, 300], [500, 300], [500, 420], [100, 420]], "lid": [[100, 260], ...] },
//     "width_over_length": { "box": 0.5, "lid": 0.5 },
//     "views": { "front": { "outline": [[80, 90], [280, 90], [300, 250], [60, 250]], "tilt_deg": 0 }, "top": { ... } },
//     "parts": [
//       { "label": "hollow lid", "hollow": true, "moving": true },
//       { "label": "lid on a hinge", "joint": "hinge" },
//       { "label": "holes in the bottom", "type": "hole", "axis": "height", "at_least": 2 }
//     ]
//   }
// outlines           Each piece as seen from the side, at rest, as [x, y] points in the pixels of one picture, y
//                    downwards. They may also stand at the top level of the file, without "outlines" around them.
// tilt_deg           How far the thing slopes down to the right in that picture. 0 when left out.
// width_over_length  For any of those pieces, its size across the view divided by the length of the whole outline.
//                    The model is seen across its longer horizontal side, or its shorter one when a width is over 1.
// views              The whole thing from the front, from above ("top"), or both, each traced in a picture of its own and
//                    with a tilt_deg of its own. Front is along the length seen from the side, from either end. From above
//                    the length runs from left to right, whichever long side is at the bottom. May be left out.
// parts              What a good model has. An entry is found when at least `at_least` steps (1 when left out) pass
//                    all its tests. Hidden steps don't count, and a repeated step counts once. The tests:
//   type, op   as in the step, or a list of which one will do; a hole and a pocket have the op "cut"
//   axis       "length", "width" or "height" of the model as it is seen, or X, Y, Z, or with a direction such as "+Z"
//   hollow     true or false; a shell counts as hollow
//   moving     true or false: whether the step is in a group that a joint moves
//   joint      "hinge" or "slide": the joint that moves the group. As the only test, it counts joints and not steps.
//
// The model is built with its joints at rest, seen from both directions, scaled to the length of the outline and set
// on the same ground. Hinged groups may turn a little, as the real thing rarely rests exactly as drawn. Each piece is
// compared with one group of the model, whatever the names. The total is the mean of the whole outline (twice), each
// piece, each width, each of the views, and the share of parts found (twice, or not at all without `parts`).
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { workingJoints } from '../src/model.js';
import { loadKernel } from '../test/load-kernel.js';
import { readPart } from './build-time.mjs';

const CELLS = 400; // along the longer side of the real outline
const TALLEST = 3; // a model this many times as high as the real thing is cut off there
const TURNS = [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10, 12, -12]; // degrees; the first of equals is kept
const ROUNDS = 3; // over all hinges, as turning one can change what is best for another

const mean = (list) => list.reduce((sum, x) => sum + x, 0) / list.length;
const isPoints = (v) => Array.isArray(v) && v.length > 2 && v.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const VIEWS = ['front', 'top'];
const TESTS = ['type', 'op', 'axis', 'hollow', 'moving', 'joint'];

/** The answer with its outlines in one place, checked, so that a slip in it doesn't pass for a bad model. */
export function readAnswer(data) {
  const outlines = data.outlines ?? Object.fromEntries(Object.entries(data).filter(([, v]) => isPoints(v)));
  const { tilt_deg: tilt = 0, width_over_length: widths = {}, views = {}, parts = [] } = data;
  if (!Object.keys(outlines).length) throw new Error('The answer has no outlines');
  for (const [name, points] of Object.entries(outlines)) if (!isPoints(points)) throw new Error(`The outline "${name}" is not a list of at least three [x, y] points`);
  if (!Number.isFinite(tilt)) throw new Error('tilt_deg is not a number');
  for (const [name, width] of Object.entries(widths)) {
    if (!Object.hasOwn(outlines, name)) throw new Error(`width_over_length names "${name}", which has no outline`);
    if (!(width > 0)) throw new Error(`The width of "${name}" is not a number above 0`);
  }
  if (!isObject(views)) throw new Error('views is not an object with "front" or "top"');
  for (const [name, view] of Object.entries(views)) {
    if (!VIEWS.includes(name)) throw new Error(`views has an unknown view "${name}"; it takes "front" and "top"`);
    if (!isObject(view)) throw new Error(`The view "${name}" is not an object with an "outline"`);
    const unknown = Object.keys(view).find((key) => !['outline', 'tilt_deg'].includes(key));
    if (unknown) throw new Error(`The view "${name}" has an unknown field "${unknown}"`);
    if (!isPoints(view.outline)) throw new Error(`The outline of the view "${name}" is not a list of at least three [x, y] points`);
    if (!Number.isFinite(view.tilt_deg ?? 0)) throw new Error(`tilt_deg of the view "${name}" is not a number`);
  }
  for (const { label, at_least: least = 1, ...tests } of parts) {
    if (!label) throw new Error('An entry of parts has no label');
    const unknown = Object.keys(tests).find((key) => !TESTS.includes(key));
    if (unknown) throw new Error(`The part "${label}" has an unknown test "${unknown}"`);
    if (!Object.keys(tests).length) throw new Error(`The part "${label}" has no test`);
    if (!(least >= 1)) throw new Error(`"at_least" of the part "${label}" is not a number from 1`);
  }
  return { outlines, tilt, widths, views, parts };
}

// The outlines turned level, y upwards, with length 1 and standing on 0.
function level({ outlines, tilt }, what = 'The outlines have') {
  const [c, s] = [Math.cos(tilt * Math.PI / 180), Math.sin(tilt * Math.PI / 180)];
  const turned = Object.entries(outlines).map(([name, points]) => [name, points.map(([x, y]) => [x * c + y * s, x * s - y * c])]);
  const all = turned.flatMap(([, points]) => points);
  const [left, right] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  const [low, high] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  if (!(right > left && high > low)) throw new Error(`${what} no area`);
  const length = right - left;
  return { height: (high - low) / length, pieces: turned.map(([name, points]) => [name, points.map(([x, y]) => [(x - left) / length, (y - low) / length])]) };
}

// Pictures of cells from the ground up, all with the same number of columns.
function canvas(height) {
  const cell = Math.max(1, height) / CELLS;
  const columns = Math.ceil(1 / cell);
  const rows = Math.ceil(TALLEST * height / cell);
  return {
    blank: () => new Uint8Array(columns * rows),
    fill(grid, polygon) {
      const ys = polygon.map((p) => p[1] / cell - 0.5);
      const last = Math.min(rows - 1, Math.floor(Math.max(...ys)));
      for (let j = Math.max(0, Math.ceil(Math.min(...ys))); j <= last; j++) {
        const xs = [];
        for (let i = 0; i < polygon.length; i++) {
          const k = (i + 1) % polygon.length;
          if ((ys[i] > j) !== (ys[k] > j)) xs.push((polygon[i][0] + (j - ys[i]) * (polygon[k][0] - polygon[i][0]) / (ys[k] - ys[i])) / cell - 0.5);
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const [from, to] = [Math.max(0, Math.ceil(xs[i])), Math.min(columns - 1, Math.floor(xs[i + 1]))];
          if (from <= to) grid.fill(1, j * columns + from, j * columns + to + 1);
        }
      }
      return grid;
    },
  };
}

function overlap(a, b) {
  let [both, any] = [0, 0];
  for (let i = 0; i < a.length; i++) {
    both += a[i] & b[i];
    any += a[i] | b[i];
  }
  return any ? both / any : 0;
}

// The model as the kernel shows it with its hinges at these angles, and its slides at rest.
function poser(kernel, part) {
  const known = new Map();
  return (angles) => {
    const key = angles.join();
    if (!known.has(key)) {
      const turned = new Map(workingJoints(part).filter((j) => j.type !== 'slide').map((j, i) => [j.id, angles[i]]));
      const joints = (part.joints ?? []).map((j) => ({ ...j, min: -90, max: 90, now: turned.get(j.id) ?? 0 }));
      known.set(key, kernel.build({ ...part, joints }, { later: true }));
    }
    return known.get(key);
  };
}

// Draws a model, or only one of its groups, with the axis `along` from left to right and the axis `up` upwards, to the
// length of the real thing. `flip` swaps left and right, `over` top and bottom.
function draw(sheet, { vertices, triangles, box }, { along, up = 2, flip = false, over = false }, group) {
  const length = box[1][along] - box[0][along];
  const x = (i) => (vertices[i * 3 + along] - box[0][along]) / length;
  const y = (i) => (over ? box[1][up] - vertices[i * 3 + up] : vertices[i * 3 + up] - box[0][up]) / length;
  const corner = (i) => [flip ? 1 - x(i) : x(i), y(i)];
  const [first, count] = group?.triangles ?? [0, triangles.length / 3];
  const grid = sheet.blank();
  for (let t = first * 3; t < (first + count) * 3; t += 3) sheet.fill(grid, [corner(triangles[t]), corner(triangles[t + 1]), corner(triangles[t + 2])]);
  return grid;
}

// The box of what the mesh holds, without the margin of the box the kernel gives.
const tight = (model) => ({
  ...model,
  box: [Math.min, Math.max].map((pick, side) => [0, 1, 2].map((k) => pick(...model.groups.map((g) => g.box[side][k])))),
});

// The direction and the angles of the hinges with which the whole outline fits best.
function bestView(sheet, real, pose, hinges, along) {
  let best = { whole: -1 };
  for (const flip of [false, true]) {
    const look = (angles) => {
      const model = tight(pose(angles));
      return { whole: overlap(draw(sheet, model, { along, flip }), real), flip, angles, model };
    };
    let here = look(Array(hinges).fill(0));
    for (let round = 0, moved = hinges > 0; moved && round < ROUNDS; round++) {
      moved = false;
      for (let i = 0; i < hinges; i++) {
        for (const angle of TURNS) {
          if (angle === here.angles[i]) continue;
          const next = look(here.angles.with(i, angle));
          if (next.whole > here.whole) [here, moved] = [next, true];
        }
      }
    }
    if (here.whole > best.whole) best = here;
  }
  return best;
}

// How well the model fits the outline of one view, whichever end or long side of the thing the picture shows.
function viewScore({ outline, tilt_deg: tilt = 0 }, name, model, along) {
  const { height, pieces: [[, polygon]] } = level({ outlines: { [name]: outline }, tilt }, `The view "${name}" has`);
  if (!model) return 0;
  const sheet = canvas(height);
  const real = sheet.fill(sheet.blank(), polygon);
  const axes = name === 'front' ? { along: 1 - along, up: 2 } : { along, up: 1 - along };
  const ways = [false, true].flatMap((flip) => (name === 'front' ? [false] : [false, true]).map((over) => ({ ...axes, flip, over })));
  return Math.max(...ways.map((way) => overlap(draw(sheet, model, way), real)));
}

// The best pairs first, and every group for one piece only: { piece: { score, group } }.
function pairUp(pieces, groups) {
  const pairs = pieces.flatMap(([name, grid]) => groups.map((g) => ({ name, group: g, score: overlap(grid, g.grid) })));
  const out = {};
  const used = new Set();
  for (const { name, group, score } of pairs.sort((a, b) => b.score - a.score)) {
    if (!score || out[name] || used.has(group)) continue;
    out[name] = { score, group };
    used.add(group);
  }
  return out;
}

const OPS = { hole: 'cut', pocket: 'cut' };
const NO_AXIS = ['tube', 'sweep', 'sphere', 'copy', 'fillet', 'chamfer', 'shell'];

/** Whether the part has what an entry of `parts` asks for. `long` is the axis its length runs along, X or Y. */
export function hasPart(part, { type, op, axis, hollow, moving, joint, at_least: least = 1 }, long = 'X') {
  const oneOf = (want, have) => want === undefined || [want].flat().includes(have);
  const joints = new Map(workingJoints(part).map((j) => [j.group, j.type ?? 'hinge']));
  if (joint !== undefined && [type, op, axis, hollow, moving].every((x) => x === undefined)) {
    return [...joints.values()].filter((have) => oneOf(joint, have)).length >= least;
  }
  const wanted = { length: long, width: long === 'X' ? 'Y' : 'X', height: 'Z' }[axis] ?? axis?.toUpperCase();
  const runsAlong = (f) => {
    if (wanted === undefined) return true;
    if (!f.axis && NO_AXIS.includes(f.type)) return false;
    const have = (f.axis ?? (OPS[f.type] ? '-Z' : '+Z')).toUpperCase().padStart(2, '+');
    return wanted.length === 1 ? have.endsWith(wanted) : have === wanted;
  };
  return part.features.filter((f) => !f.off
    && oneOf(type, f.type)
    && oneOf(op, OPS[f.type] ?? f.op ?? 'add')
    && runsAlong(f)
    && (hollow === undefined || hollow === Boolean(f.hollow || f.type === 'shell'))
    && (moving === undefined || moving === joints.has(f.group))
    && oneOf(joint, joints.get(f.group))).length >= least;
}

/**
 * Scores a part against an answer, everything from 0 to 1 but the total:
 * { total, whole, pieces, widths, views, parts, missing, angles }. `views` holds only the views the answer gives,
 * `parts` is null when the answer has none, `missing`
 * holds the pieces that no group stands for and the labels of the parts not found, and `angles` how far the
 * hinges were turned to fit, by joint.
 */
export function outlineScore(kernel, answer, part) {
  const { widths: realWidths, views: realViews, parts, ...outlines } = readAnswer(answer);
  const { height, pieces: polygons } = level(outlines);
  const sheet = canvas(height);
  const drawn = polygons.map(([name, polygon]) => [name, sheet.fill(sheet.blank(), polygon)]);
  const real = sheet.blank().map((_, i) => (drawn.some(([, grid]) => grid[i]) ? 1 : 0));
  const hinges = workingJoints(part).filter((j) => j.type !== 'slide');
  const pose = poser(kernel, part);
  const rest = pose(hinges.map(() => 0));

  let [best, pairs, along, length] = [{ whole: 0, angles: [] }, {}, 0, 1];
  if (!rest.empty) {
    const [x, y] = [0, 1].map((k) => tight(rest).box[1][k] - tight(rest).box[0][k]);
    along = (x >= y) === Object.values(realWidths).every((w) => w <= 1) ? 0 : 1;
    best = bestView(sheet, real, pose, hinges.length, along);
    const { model, flip } = best;
    length = model.box[1][along] - model.box[0][along];
    pairs = pairUp(drawn, model.groups.map((g) => ({ ...g, grid: draw(sheet, model, { along, flip }, g) })));
  }
  const pieces = Object.fromEntries(drawn.map(([name]) => [name, pairs[name]?.score ?? 0]));
  const widths = Object.fromEntries(Object.entries(realWidths).map(([name, wanted]) => {
    const box = pairs[name]?.group.box;
    const width = box ? (box[1][1 - along] - box[0][1 - along]) / length : 0;
    return [name, Math.min(width / wanted, wanted / width)];
  }));
  const views = Object.fromEntries(Object.entries(realViews).map(([name, view]) => [name, viewScore(view, name, best.model, along)]));
  const lost = parts.filter((p) => !hasPart(part, p, 'XY'[along])).map((p) => p.label);
  const found = parts.length ? 1 - lost.length / parts.length : null;
  const marks = [best.whole, best.whole, ...Object.values(pieces), ...Object.values(widths), ...Object.values(views), ...(parts.length ? [found, found] : [])];
  return {
    total: 100 * mean(marks),
    whole: best.whole,
    pieces,
    widths,
    views,
    parts: found,
    missing: [...drawn.map(([name]) => name).filter((name) => !pairs[name]), ...lost],
    angles: Object.fromEntries(hinges.map((j, i) => [j.id, best.angles[i] ?? 0])),
  };
}

export function describe(name, { total, whole, pieces, widths, views, parts, missing, angles }) {
  const of100 = (x) => Math.round(100 * x);
  const list = (scores) => Object.entries(scores).map(([key, x]) => `${key} ${of100(x)}`).join(', ');
  const turned = Object.entries(angles).filter(([, a]) => a).map(([id, a]) => `${id} by ${a}°`);
  return [
    `${name}: ${Math.round(total)} out of 100`,
    `  whole outline ${of100(whole)}`,
    `  pieces: ${list(pieces)}`,
    ...(Object.keys(widths).length ? [`  widths: ${list(widths)}`] : []),
    ...(Object.keys(views).length ? [`  views: ${list(views)}`] : []),
    ...(parts === null ? [] : [`  parts found: ${of100(parts)}`]),
    ...(turned.length ? [`  turned to fit: ${turned.join(', ')}`] : []),
    `  missing: ${missing.join(', ') || 'nothing'}`,
  ].join('\n');
}

async function main() {
  const [answerFile, ...files] = process.argv.slice(2);
  if (!files.length) throw new Error('Usage: node scripts/outline-score.mjs <answer.json> <part.json>...');
  const answer = JSON.parse(readFileSync(answerFile, 'utf8'));
  readAnswer(answer);
  const kernel = await loadKernel();
  for (const file of files) console.log(describe(file, outlineScore(kernel, answer, readPart(file))));
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
