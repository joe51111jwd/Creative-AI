// The part as data: named sizes, an ordered list of CAD steps, the joints
// that groups of steps turn on, and the ties that make joints move together.
// Everything here is plain logic with no DOM and no CAD kernel, so the page,
// the worker and the tests share it.

import { beltBox } from './belt.js';
import { kindOf, toBuy } from './bought.js';
import { gearAcross, rackLong } from './gear.js';
import { rackAside, rackSize } from './gear-tooth.js';
import { shadesOf } from './shades.js';

export const MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
export const UNITS = ['mm', 'cm', 'in', 'deg', ''];

// Where a size came from. A weaker source never overwrites a stronger one.
//   guess: Claude judged it by eye    ruler: Claude read a ruler in the picture
//   tap:   measured on a frozen photo said:  spoken    typed: typed in the list
export const RANK = { guess: 0, ruler: 1, tap: 2, said: 3, typed: 3 };

export const TYPES = ['extrude', 'revolve', 'cylinder', 'sphere', 'hole', 'tube', 'spring', 'thread', 'gear', 'cam', 'rack', 'bought', 'loft', 'sweep', 'sheet', 'flow', 'copy', 'fillet', 'chamfer', 'shell', 'pocket'];

// What a picture can show, in the frame of the model.
const SEEN_SIDES = ['front', 'back', 'left', 'right', 'top', 'bottom', 'inside'];

export function emptyPart() {
  return { name: 'Untitled part', params: {}, features: [], joints: [], notes: [] };
}

export const clone = (v) => JSON.parse(JSON.stringify(v));
// A mark counts only after a letter or digit, so what is left of an emoji is no name.
export const fileName = (part, format) => `${(part?.name ?? '').toLowerCase().normalize('NFC').match(/[\p{L}\p{Nd}][\p{L}\p{M}\p{Nd}]*/gu)?.join('-') ?? 'part'}.${format}`;

// ---------- expressions ----------
// Sizes in a step may be numbers (mm) or strings such as "width/2 - wall".

const FN = {
  min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt,
  sin: (d) => Math.sin((d * Math.PI) / 180),
  cos: (d) => Math.cos((d * Math.PI) / 180),
  tan: (d) => Math.tan((d * Math.PI) / 180),
};
const CONST = { pi: Math.PI, mm: 1, cm: 10, in: 25.4 };
const WORDS = /\d+\.?\d*(?:e[+-]?\d+)?|[A-Za-z_]\w*/g; // the numbers and names in an expression
const TOKENS = /\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[A-Za-z_]\w*|[-+*/(),]|\S/g;

export function evaluate(expr, scope = {}) {
  if (typeof expr === 'number') {
    if (!Number.isFinite(expr)) throw new Error('not a finite number');
    return expr;
  }
  if (typeof expr !== 'string') throw Object.assign(new Error(`expected a size, got ${JSON.stringify(expr)}`), { got: expr }); // fields.js finds its name
  const tokens = expr.match(TOKENS) || [];
  let i = 0;
  const peek = () => tokens[i];
  const eat = (t) => {
    if (tokens[i] !== t) throw new Error(`"${expr}": expected ${t}`);
    i++;
  };
  function atom() {
    const t = tokens[i++];
    if (t === undefined) throw new Error(`"${expr}" ends early`);
    if (t === '-') return -atom();
    if (t === '+') return atom();
    if (t === '(') {
      const v = sum();
      eat(')');
      return v;
    }
    if (/^[\d.]/.test(t)) return parseFloat(t);
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() === '(' && Object.hasOwn(FN, t)) {
        i++;
        const args = [sum()];
        while (peek() === ',') {
          i++;
          args.push(sum());
        }
        eat(')');
        return FN[t](...args);
      }
      if (Object.hasOwn(scope, t)) return scope[t];
      if (Object.hasOwn(CONST, t)) return CONST[t];
      throw new Error(`"${expr}" uses an unknown size "${t}"`);
    }
    throw new Error(`"${expr}": unexpected ${t}`);
  }
  function product() {
    let v = atom();
    while (peek() === '*' || peek() === '/') v = tokens[i++] === '*' ? v * atom() : v / atom();
    return v;
  }
  function sum() {
    let v = product();
    while (peek() === '+' || peek() === '-') v = tokens[i++] === '+' ? v + product() : v - product();
    return v;
  }
  const v = sum();
  if (i < tokens.length) throw new Error(`"${expr}": unexpected ${tokens[i]}`);
  if (!Number.isFinite(v)) throw new Error(`"${expr}" is not a finite number`);
  return v;
}

export const toBase = (value, unit) => value * (MM[unit] ?? 1);
// Not an angle or a count.
export const isLength = (p) => Object.hasOwn(MM, p.unit);

// What to say when `unit` is of another kind than the size `p`, or null when it fits.
export function wrongKind(p, unit) {
  const kind = (u) => (isLength({ unit: u }) ? 'a length. Type it in mm or inches.' : u === 'deg' ? 'an angle. Type it in degrees.' : 'a number. Type it without a unit.');
  return kind(unit) === kind(p.unit) ? null : `${p.label} is ${kind(p.unit)}`;
}

export function scopeOf(part) {
  const scope = {};
  for (const [name, p] of Object.entries(part.params)) scope[name] = toBase(p.value, p.unit);
  return scope;
}

// The "to" of a spring is the name of a group, and that of a curve in a path is a point. The "tie" of a cam is the id of one.
const namesOther = (key, value) => ['to', 'tie'].includes(key) && typeof value === 'string';

// Names of the sizes a step depends on.
export function paramsUsed(feature, part) {
  const used = new Set();
  const walk = (v) => {
    if (typeof v === 'string') {
      for (const w of v.match(/[A-Za-z_]\w*/g) || []) if (Object.hasOwn(part.params, w)) used.add(w);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['id', 'label', 'group', 'groups', 'joints', 'on', 'of', 'for', 'outside', 'side', 'text', 'case', 'part'].includes(k) && !(k === 'along' && !Array.isArray(x)) && !namesOther(k, x)) walk(x);
  };
  walk(feature);
  return used;
}

// What a plain number in a step is called. The two sketch directions of a shape lie flat for a Z axis; otherwise the second one stands up.
const WALL = 'wall thickness';
const STEP_LABELS = { d: 'diameter', h: 'height', depth: 'depth', t: WALL, r: 'radius' };
const OWN_LABELS = {
  cylinder: { depth: 'height' },
  spring: { h: 'length' },
  thread: { h: 'length', depth: 'ridge height' },
  gear: { teeth: 'number of teeth', module: 'module', od: 'outer diameter', bore: 'bore', play: 'play' },
  cam: { d: 'smallest diameter', h: 'thickness', roller: 'roller diameter' },
  rack: { teeth: 'number of teeth', module: 'module', w: 'width', back: 'back height', play: 'play' },
  sheet: { t: 'thickness' },
  fillet: { d: 'radius' },
  chamfer: { r: 'width', d: 'width' },
};
const SHAPE_LABELS = { len: 'length', w: 'width', d: 'diameter', module: 'module', r: 'corner radius' };
const shapeLabel = (f, key) => {
  if (key === 'd' && f.shape.kind === 'polygon') return 'width across corners';
  if (key === 't') return 'belt thickness';
  if (key !== 'h') return SHAPE_LABELS[key];
  if (f.shape.kind === 'text') return 'letter height';
  if (f.shape.kind === 'rack') return 'bar height';
  return /[XY]/.test(f.axis) && !f.shape.angle && !f.rot ? 'height' : 'length';
};

const TOOTHED = { gear: ['teeth', 'module', 'od', 'h', 'bore', 'play'], rack: ['teeth', 'module', 'w', 'back', 'play'] };

// The main dimensions of a step, the most telling first: [{ path, label, value, unit }]. A `value` may also be the name of a size, a sum or "through".
function mainSizes(feature) {
  const { shape, hollow, type } = feature;
  const ofShape = (key) => [['shape', key], shape && shapeLabel(feature, key), shape?.[key]];
  const ofStep = (key) => [[key], OWN_LABELS[type]?.[key] ?? STEP_LABELS[key], feature[key]];
  return [...['len', 'w', 'h', 'd', 'module'].map(ofShape), ...(TOOTHED[type] ?? ['d', 'h', 'depth', 't', 'r', 'roller']).map(ofStep), [['hollow', 't'], WALL, hollow?.t], ofShape('r'), ...(shape?.kind === 'belt' ? [ofShape('t')] : [])]
    .filter(([, , value]) => (Number.isFinite(value) && value > 0) || typeof value === 'string')
    .map(([path, label, value]) => ({ path, label, value, ...(path[0] === 'teeth' ? { unit: '' } : {}) }));
}

// Those that are plain numbers, not named sizes or sums. They are in mm, and only a count has a `unit`, which is ''.
export const plainSizes = (feature) => mainSizes(feature).filter(({ value }) => Number.isFinite(value));

// The step with `value` in the field at `path`, or the step itself when it has no such field.
function withField(step, path, value) {
  const [key, ...rest] = path;
  if (!step || typeof step !== 'object' || !Object.hasOwn(step, key)) return step;
  return { ...step, [key]: rest.length ? withField(step[key], rest, value) : value };
}

// A name for the size that a plain number of a step becomes, such as "feet_diameter", which nothing in the part has yet.
function freeSizeName(part, id, label) {
  const name = `${id.slice(0, 36 - label.length)}_${label.replaceAll(' ', '_')}`;
  const things = [part.features, part.joints ?? [], part.ties ?? [], part.motion ?? []].flat();
  const taken = (n) => Object.hasOwn(part.params, n) || things.some((v) => v.id === n);
  let free = name;
  for (let i = 2; taken(free); i++) free = `${name}_${i}`;
  return free;
}

// Makes the plain number at `path` in the step `id` follow the size `p`, under `name` or a free one.
// Returns the name, or null when no plain number is there.
export function nameSize(part, { id, path }, p, name = null) {
  const at = part.features.findIndex((f) => f.id === id);
  const plain = at >= 0 && plainSizes(part.features[at]).find((size) => String(size.path) === String(path));
  if (!plain) return null;
  const free = name ?? freeSizeName(part, id, plain.label);
  part.params[free] = p;
  part.features[at] = withField(part.features[at], path, free);
  return free;
}

// What people call the plain sizes of a step, by the way it stands, as [{ path, kind, value }]. The two directions of a
// shape that lies flat go by which is longer, and what may be either is left out: a cone has two diameters.
function spokenSizes(f) {
  const { shape, type } = f;
  const stands = !/[XY]/.test(f.axis) && !f.rot;
  const kindOf = ({ path, label }) => {
    const key = path.at(-1);
    if (type === 'cylinder' && ['h', 'depth'].includes(key)) return stands ? 'height' : 'length';
    if (type === 'extrude' && path[0] === 'depth' && stands && f.op !== 'cut') return 'height';
    if (key === 'd' && f.d2 !== undefined) return null;
    if (path[0] === 'shape' && ['w', 'h'].includes(key) && label !== 'height' && Number.isFinite(shape.h) && !(shape.h > shape.w)) return null;
    return label;
  };
  return plainSizes(f).filter((size) => size.unit === undefined).map((size) => ({ path: size.path, kind: kindOf(size), value: size.value })).filter(({ kind }) => kind);
}

// The one step that a sentence names after "the", as { name, step }, or null when it names none, several or one of several alike.
function plainStepNamed(w, part) {
  const found = new Map();
  w.forEach((word, i) => {
    if (word !== 'the') return;
    for (let end = Math.min(i + 5, w.length); end > i + 1; end--) {
      const name = w.slice(i + 1, end);
      const steps = stepsNamed(name.join(' '), part);
      if (steps.length) return steps.forEach((step) => found.set(step.id, { name, step }));
    }
  });
  if (found.size !== 1) return null;
  const [{ name, step }] = found.values();
  const isHole = name.length === 1 && sameButPlural(name[0], 'hole');
  const isAlike = (f) => f !== step && (nameEndsIn(f, name) || (isHole && f.type === 'hole'));
  return step.off || part.features.some(isAlike) ? null : { name, step };
}

// "Make the feet 10 mm tall" or "make the table holes 6 mm" when that is a plain number of the step, as { id, path, value, unit, label },
// for nameSize(). Read by quickEdits() as if each plain number had a name already, such as "feet height".
// Null when that is not clear: several steps or sizes fit, a named size does, or, but for a hole, no kind of size is said.
export function plainEdit(said, part, fallbackUnit = 'mm', question = '') {
  const w = words(said);
  if (said.includes('?') && !REQUEST.test(bareSentence(w))) return null;
  const { name, step } = plainStepNamed(w, part) ?? {};
  if (!step) return null;
  const rest = w.join(' ').replace(name.join(' '), '').split(' ');
  const saysKind = rest.some((t) => SIZE_KINDS.has(t) || Object.hasOwn(DESCRIBES, t) || KIND_TABLES.some((table) => Object.hasOwn(table, t) && table[t].length));
  if (step.type !== 'hole' && !saysKind) return null;

  const known = clone(part);
  const plain = new Map(spokenSizes(step).map(({ path, kind, value }) => [nameSize(known, { id: step.id, path }, { label: `${name.join(' ')} ${kind}`, value, unit: 'mm', source: 'guess' }), { path, kind }]));
  const lines = quickEdits(said, known, fallbackUnit, [], question);
  const found = lines?.length === 1 && plain.get(lines[0].param);
  if (!found) return null;
  const has = (label, t) => label.some((other) => sameButPlural(other, t));
  if (labelled(part).some(([, , label]) => [...name, ...found.kind.split(' ')].every((t) => has(label, t)))) return null;
  const { value, unit, label } = lines[0];
  return { id: step.id, path: found.path, value, unit, label };
}

// The step as an answer sends it, with the sizes in `typed`, by name, still in the fields where they were typed.
export function withTyped(step, typed, part) {
  return [...typed].filter(([name, { id }]) => id === step.id && Object.hasOwn(part.params, name)).reduce((f, [name, { path }]) => withField(f, path, name), step);
}

const isUsed = (part, name) => [...part.features, ...(part.joints ?? []), ...(part.ties ?? [])].some((f) => paramsUsed(f, part).has(name));

// The guesses worth measuring, as [name, size]: those a step, joint or tie uses.
export const openGuesses = (part) => Object.entries(part.params).filter(([name, p]) => p.source === 'guess' && isUsed(part, name));

// Which sizes are still guesses, as one short sentence to be read or heard, or '' when none is.
export function guessesText(part) {
  const labels = openGuesses(part).map(([, p]) => p.label.toLowerCase());
  if (!labels.length) return '';
  const names = labels.slice(0, 2);
  const others = labels.length - names.length;
  if (others) names.push(`${others} other${others > 1 ? 's' : ''}`);
  const last = names.pop();
  const text = names.length ? `${names.join(', ')} and ${last} are still guesses.` : `${last} is still a guess.`;
  return text[0].toUpperCase() + text.slice(1);
}

// Takes out those of the named sizes that are guesses nothing uses any more, and returns their names.
export function dropGuesses(part, names) {
  const gone = [...names].filter((name) => part.params[name]?.source === 'guess' && !isUsed(part, name));
  for (const name of gone) delete part.params[name];
  return gone;
}

// ---------- patches ----------
// Claude answers with one JSON object per line. Each line is applied the
// moment it arrives, so the model grows while the answer is still streaming.

const NAME = /^[a-z][a-z0-9_]{0,39}$/i;
const isName = (v) => typeof v === 'string' && NAME.test(v);

// Takes out notes the person says are wrong. Their text is kept, so that no answer can put them back.
export function forgetNotes(part, texts = []) {
  if (!texts.length) return;
  part.forgotten = [...new Set([...(part.forgotten ?? []), ...texts])];
  part.notes = part.notes.filter((n) => !texts.includes(n));
}

export function applyLine(part, line) {
  if (!line || typeof line !== 'object' || Array.isArray(line)) return { kind: 'ignored' };
  if (typeof line.param === 'string') {
    const res = applyParam(part, line);
    if (res.changed) fitLimits(part);
    return res;
  }
  if (line.feature && typeof line.feature === 'object') return applyFeature(part, line);
  if (line.joint && typeof line.joint === 'object') return applyJoint(part, line.joint);
  if (line.tie && typeof line.tie === 'object') return applyTie(part, line.tie);
  if (line.motion && typeof line.motion === 'object') return applyMotion(part, line.motion);
  if (typeof line.remove === 'string') return applyRemove(part, line.remove);
  if (typeof line.rename === 'string') {
    part.name = line.rename.slice(0, 80);
    return { kind: 'rename', changed: true };
  }
  if (typeof line.note === 'string') {
    const text = line.note.slice(0, 300);
    if (part.notes.includes(text) || part.forgotten?.includes(text)) return { kind: 'note', changed: false };
    part.notes.push(text);
    if (part.notes.length > 24) part.notes.splice(0, part.notes.length - 24);
    return { kind: 'note', changed: true };
  }
  if (typeof line.ask === 'string') {
    return { kind: 'ask', text: line.ask.slice(0, 240), params: Array.isArray(line.params) ? line.params.map(String) : [] };
  }
  if (typeof line.say === 'string') return { kind: 'say', text: line.say.slice(0, 400) };
  if (typeof line.stop === 'string') return { kind: 'stop', text: line.stop.slice(0, 400) };
  // Pictures without the part, by number. Nothing in the part changes.
  if (Array.isArray(line.empty)) return { kind: 'empty', numbers: line.empty.filter((n) => Number.isInteger(n) && n > 0) };
  if (Array.isArray(line.seen)) return { kind: 'seen', pictures: line.seen.filter(isSeen).map(({ picture, side, open, pieces, sure = false, boxes }) => ({ picture, side, open, pieces, sure, ...goodBoxes(boxes) })) };
  return { kind: 'ignored' };
}

// An entry that leaves out `sure` still names a side, and counts as not sure.
const isSeen = (p) => Number.isInteger(p?.picture) && p.picture > 0 && SEEN_SIDES.includes(p.side) &&
  typeof p.open === 'boolean' && ['boolean', 'undefined'].includes(typeof p.sure) && Array.isArray(p.pieces) && p.pieces.every((name) => typeof name === 'string');

// Where pieces are in a picture, as [x, y, w, h] in fractions of it. Broken boxes are left out, and `boxes` itself when none is good.
function goodBoxes(boxes) {
  if (!boxes || typeof boxes !== 'object' || Array.isArray(boxes)) return {};
  const good = Object.entries(boxes).filter(([, box]) => isBox(box));
  return good.length ? { boxes: Object.fromEntries(good) } : {};
}

const TINY = 0.01; // of the picture; less is a slip, not a piece
const EDGE = 1 + 1e-9; // fractions that add up to 1 can come out a hair above it
const isBox = (box) => Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) &&
  box[0] >= 0 && box[1] >= 0 && box[2] >= TINY && box[3] >= TINY && box[0] + box[2] <= EDGE && box[1] + box[3] <= EDGE;

// Whether two readings are about the same: within 1 mm or 2 percent for a length, 2 percent for anything else.
function aboutSame(a, b) {
  if (isLength(a) !== isLength(b) || (!isLength(a) && a.unit !== b.unit)) return false;
  const [x, y] = [toBase(a.value, a.unit), toBase(b.value, b.unit)];
  return Math.abs(x - y) <= Math.max(isLength(a) ? 1 : 0, 0.02 * Math.abs(y)) + 1e-9;
}

// The person's own size `p` stands. The reading that differs is kept in `refused`, so that it is not brought up again.
export function keepOwn(p) {
  if (!p.conflict) return;
  const { value, unit } = p.conflict;
  p.refused = [...(p.refused ?? []), { value, unit }];
  delete p.conflict;
}

const LONGEST_LABEL = 60;

// The label without the screw that screwHole() put behind it, which is no part of the name and only true of that size.
const withoutScrew = (label) => label?.replace(/ \(M\d+(?:\.\d+)?\)$/, '');

function applyParam(part, line) {
  const name = line.param;
  if (!NAME.test(name) || Object.hasOwn(CONST, name) || Object.hasOwn(FN, name)) {
    return { kind: 'error', text: `"${name}" cannot be used as a size name` };
  }
  const old = Object.hasOwn(part.params, name) ? part.params[name] : null;
  const value = Number(line.value ?? old?.value);
  if (!Number.isFinite(value)) return { kind: 'error', text: `size "${name}" has no number` };
  const unit = UNITS.includes(line.unit) ? line.unit : (old?.unit ?? 'mm');
  const source = Object.hasOwn(RANK, line.source) ? line.source : 'guess';
  const kept = old && (toBase(old.value, old.unit) === toBase(value, unit) ? old.label : withoutScrew(old.label));
  const label = String(line.label ?? kept ?? name.replaceAll('_', ' ')).slice(0, LONGEST_LABEL);
  let refused; // stays as long as the size does
  if (old) {
    const before = toBase(old.value, old.unit);
    const after = toBase(value, unit);
    const same = Math.abs(before - after) < 1e-6;
    const hadConflict = Boolean(old.conflict);
    if (RANK[source] < RANK[old.source] && !same) {
      // Keep the better measurement, but let the person see the disagreement
      // when the ruler in the picture says something different.
      old.label = label;
      const differs = source !== 'guess' && !old.refused?.some((r) => aboutSame({ value, unit }, r));
      if (differs) old.conflict = { value, unit, source };
      return { kind: 'param', name, kept: true, changed: differs };
    }
    if (same && RANK[source] >= RANK[old.source]) keepOwn(old);
    if (same && RANK[source] <= RANK[old.source]) {
      const changed = old.label !== label || hadConflict !== Boolean(old.conflict);
      old.label = label;
      return { kind: 'param', name, changed };
    }
    if (same && old.refused) refused = old.refused;
  }
  part.params[name] = { label, value, unit, source, ...(refused && { refused }) };
  return { kind: 'param', name, changed: true, isNew: !old };
}

// The line of an answer that nobody said anything new for. A size that was measured or given, and keeps its value, also
// keeps its label: under another one, such as "Height, lid closed", the same number would come to mean something else.
export function withOwnLabel(line, part) {
  const old = typeof line?.param === 'string' && Object.hasOwn(part.params, line.param) ? part.params[line.param] : null;
  if (!old || old.source === 'guess' || line.label === undefined) return line;
  const unit = UNITS.includes(line.unit) ? line.unit : old.unit;
  const same = Math.abs(toBase(Number(line.value ?? old.value), unit) - toBase(old.value, old.unit)) < 1e-6;
  const stands = same || (RANK[line.source] ?? RANK.guess) < RANK[old.source]; // applyParam() keeps the better value
  return stands ? { ...line, label: old.label } : line;
}

// The longest outside length of what was built, in mm: 0 while there is nothing.
export const longestSide = (report) => (report?.box ? Math.max(...report.box[1].map((v, k) => v - report.box[0][k])) : 0);

// How many times as big scaleGuesses() makes what is still guessed, or null when it leaves all as it is.
export function guessRatio(part, name, old, longest, together = new Set()) {
  const given = part.params[name];
  if (old?.source !== 'guess' || !given || given.source === 'guess' || !isLength(old) || !isLength(given)) return null;
  const before = toBase(old.value, old.unit);
  const ratio = toBase(given.value, given.unit) / before;
  if (!(longest > 0 && before >= 0.4 * longest && ratio > 0) || Math.abs(ratio - 1) < 1e-6) return null;
  return Object.entries(part.params).some(([n, p]) => n !== name && isLength(p) && p.source !== 'guess' && !together.has(n)) ? null : ratio;
}

// The first real length sets the scale: the lengths that are still guesses keep
// their proportion to it. `old` is what that size was before, `longest` is in mm.
// Only a guess that was a good part of the longest side counts, never a thin wall.
// The plain lengths in the steps, joints and ties go along, also how far a slide moves, by itself
// and in the motion. Sizes in `keep`, and what is named in `keepSteps`, stay as they are. Returns the names of
// the sizes it changed. `together` holds the guesses that got their size in the same breath.
// The joints whose ends follow a size are fitted either way, so a size may also be set without applyLine().
export function scaleGuesses(part, ...how) {
  const scaled = scaleByFirst(part, ...how);
  fitLimits(part);
  return scaled;
}

function scaleByFirst(part, name, old, longest, keep = new Set(), keepSteps = new Set(), together = new Set()) {
  const ratio = guessRatio(part, name, old, longest, together);
  if (!ratio) return [];
  const others = Object.entries(part.params).filter(([n, p]) => n !== name && isLength(p));
  const scaled = others.filter(([n]) => !keep.has(n));
  const scale = (v) => +(v * ratio).toFixed(3);
  for (const [, p] of scaled) p.value = scale(p.value);
  const lengths = lengthsOf(part);
  scaleSteps(part, ratio, scale, (expr) => scaleExpression(expr, ratio, lengths), keepSteps);
  return scaled.map(([n]) => n);
}

const lengthsOf = (part) => new Set(Object.keys(part.params).filter((n) => isLength(part.params[n])));

// The lengths in the steps, joints, motion and ties times `ratio`: `scale` does it for how far a slide moves, `inText` for an expression.
function scaleSteps(part, ratio, scale, inText, keepSteps = new Set()) {
  part.features = part.features.map((f) => (keepSteps.has(f.id) ? f : scalePlain(f, ratio, inText)));
  const scope = scopeOf(part);
  const longer = new Map(); // each slide that is scaled -> where a place on its way goes
  part.joints = part.joints?.map((old) => {
    if (isFixed(old)) return old;
    if (keepSteps.has(old.id)) return fitJoint(old, scope);
    const j = mixesLengths(old.axis, part) ? { ...old, axis: scalePlain(old.axis, ratio, inText) } : old;
    if (j.type !== 'slide') return fitJoint({ ...j, at: scalePlain(j.at, ratio, inText), ...(j.rise !== undefined && { rise: scalePlain(j.rise, ratio, inText) }) }, scope); // a hinge turns in degrees, so only its pivot and its rise
    // An end that follows a size has gone along with it, so only the plain lengths in it are left to scale.
    const end = (k) => (j.ends?.[k] === undefined ? scale(j[k]) : j[k]);
    const next = fitJoint({ ...j, min: end('min'), max: end('max'), ...(j.ends && { ends: scalePlain(j.ends, ratio, inText) }) }, scope);
    const place = (v) => (v === j.max ? next.max : v === j.min ? next.min : between(scale(v), next)); // what stands at an end stays there
    longer.set(j.id, place);
    return { ...next, now: place(j.now) };
  });
  if (part.motion && !keepSteps.has(part.motion.id)) part.motion = mapMoves(part.motion, (m) => (longer.has(m.joint) ? [{ ...m, to: longer.get(m.joint)(m.to) }] : [m]));
  fitMotion(part);
  if (part.ties) part.ties = part.ties.map((t) => (keepSteps.has(t.id) ? t : scaleTie(part, t, ratio, inText)));
}

// Whether the direction of a joint or slot has sizes that are lengths beside plain ones, as ["reach", 0, 40] does: only then it
// turns when those sizes grow alone. One such as [1, 1, 0] or ["reach", 0, "height"] keeps pointing the same way.
function mixesLengths(axis, part) {
  if (!Array.isArray(axis)) return false;
  const scope = scopeOf(part);
  const grown = { ...scope };
  for (const name of lengthsOf(part)) grown[name] *= 2;
  try {
    const [a, b] = [scope, grown].map((sizes) => jointAxis(axis, sizes));
    return a.some((v, k) => Math.abs(v - b[k]) > 1e-9);
  } catch {
    return false; // the engine reports it
  }
}

// Makes the whole part `ratio` times as big: every length, whatever its source, and no angle or count.
// Returns the names of the sizes it changed. The size in `line` was said, so it becomes just that and no rounded result.
export function scaleWhole(part, ratio, line = null) {
  const lengths = lengthsOf(part);
  const before = scopeOf(part);
  const scale = (v) => timesRatio(v, ratio);
  for (const name of lengths) {
    const p = part.params[name];
    p.value = scale(p.value);
    p.label = withoutScrew(p.label);
    if (p.conflict) p.conflict = { ...p.conflict, value: scale(p.conflict.value) };
    if (p.refused) p.refused = p.refused.map((r) => ({ ...r, value: scale(r.value) }));
  }
  if (line) part.params[line.param] = { label: line.label, value: line.value, unit: line.unit, source: line.source };
  const after = scopeOf(part);
  scaleSteps(part, ratio, scale, (expr) => scaleExactly(expr, ratio, lengths, before, after));
  return [...lengths];
}

// scaleExpression() leaves what may be a factor, such as the 20 in "20*(holes-1)". Where the result is
// then not `ratio` times what it was, the whole expression is multiplied, with the sizes in it as they were.
function scaleExactly(expr, ratio, lengths, before, after) {
  if (PLAIN_VALUES.includes(expr)) return expr;
  const text = scaleExpression(expr, ratio, lengths);
  try {
    const want = evaluate(expr, before) * ratio;
    if (Math.abs(evaluate(text, after) - want) <= 1e-5 + 1e-6 * Math.abs(want)) return text;
  } catch {
    return text;
  }
  const by = +ratio.toPrecision(12);
  return `(${expr.replace(WORDS, (word) => (lengths.has(word) ? `(${word}/${by})` : word))})*${by}`;
}

// Whether these lines give each of two sizes just what the other one has now, as swappedSizes() does.
function isSwap(params, lines) {
  if (lines.length !== 2) return false;
  const [a, b] = lines;
  const takes = (line, other) => ['value', 'unit', 'source'].every((k) => line[k] === params[other.param]?.[k]);
  return a.param !== b.param && takes(a, b) && takes(b, a);
}

// Sets all the sizes of one sentence, and then scales the other guesses once, by the longest
// of the guesses that it settled. Returns the names of the sizes that were scaled.
export function applySizes(part, lines, longest) {
  const old = { ...part.params };
  if (isSwap(old, lines)) {
    // Neither size is newly measured, so a guess may take the place of a size they gave, and the other guesses keep their scale.
    for (const { param, value, unit, source, label } of lines) part.params[param] = { label, value, unit, source };
    fitLimits(part);
    return [];
  }
  for (const line of lines) applyParam(part, line);
  const names = lines.map((l) => l.param);
  const guessed = names.filter((n) => old[n].source === 'guess');
  const length = (n) => toBase(old[n].value, old[n].unit);
  const [first] = guessed.filter((n) => isLength(old[n]) && part.params[n].source !== 'guess').sort((a, b) => length(b) - length(a));
  const scaled = first ? scaleGuesses(part, first, old[first], longest, new Set(names), new Set(), new Set(guessed)) : [];
  fitLimits(part); // only now that all the sizes are in, so that none is judged beside an old one
  return scaled;
}

// The ratio of a tie holds a length only between a hinge and a slide: mm for each degree, or
// degrees for each mm. One worked out from a size that is a length has changed along with that size.
// In a table each column of a slide holds lengths.
function scaleTie(part, t, ratio, inText) {
  if (t.groups) return { ...t, at: scalePlain(t.at, ratio, inText), ...(mixesLengths(t.along, part) && { along: scalePlain(t.along, ratio, inText) }) };
  const slides = (id) => part.joints?.find((j) => j.id === id)?.type === 'slide';
  const [first, second] = [slides(t.joints[0]), slides(movedBy(t))];
  if (t.follows) return { ...t, follows: t.follows.map(([a, b]) => [first ? scalePlain(a, ratio, inText) : a, second ? scalePlain(b, ratio, inText) : b]) };
  // Not rounded to a fixed place: a fine thread moves a few thousandths of a mm for each degree.
  const exact = (v) => +v.toPrecision(9);
  const by = second ? ratio : 1 / ratio;
  const scaled = (v, id) => {
    const used = [...paramsUsed([v], part)];
    if (slides(id) === second || used.some((n) => isLength(part.params[n]))) return v;
    if (typeof v === 'number') return exact(v * by);
    return used.length ? `(${v})*${exact(by)}` : evaluate(v) * by;
  };
  return { ...t, ...(t.ratios ? { ratios: t.ratios.map((v, i) => scaled(v, t.joints[i])) } : { ratio: scaled(t.ratio, t.joints[0]) }) };
}

// A step, or a value in it, with its plain lengths times `ratio`. `inText` does that for an expression.
function scalePlain(v, ratio, inText) {
  if (typeof v === 'number') return timesRatio(v, ratio);
  if (typeof v === 'string') return inText(v);
  if (Array.isArray(v)) return v.map((x) => scalePlain(x, ratio, inText));
  if (!v || typeof v !== 'object') return v;
  const isPlace = (k) => k === 't' && v.shape; // how far along a sweep a section is; elsewhere "t" is a wall
  const isReal = (k) => ['gap', 'len'].includes(k) && v.type === 'bought'; // the part keeps its size, and so does the room around it
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, PLAIN_KEYS.includes(k) || NOT_LENGTHS.includes(k) || isPlace(k) || isReal(k) || namesOther(k, x) ? x : scalePlain(x, ratio, inText)]));
}

// Finer than the sizes people see, so that faces which met still meet.
const timesRatio = (v, ratio) => +(v * ratio).toFixed(6);

// Only a number that stands alone or is added or subtracted is a length: the 7 in
// "length/2-7", nothing in "length*0.4". A sum in brackets that multiplies a length is
// a factor, so nothing in "length*(1-0.4)" either. What cannot be read stays as it is.
function scaleExpression(expr, ratio, lengths) {
  const tokens = [...expr.matchAll(TOKENS)];
  let i = 0;
  const is = (...options) => options.includes(tokens[i]?.[0]);
  // Each part of the expression is { plain: its tokens to scale, length: whether it
  // has a length in it, named: whether it has any size in it }.
  const join = (parts) => ({ plain: parts.flatMap((p) => p.plain), length: parts.some((p) => p.length), named: parts.some((p) => p.named) });
  function list(next, ...between) {
    const parts = [next()];
    while (is(...between)) {
      i++;
      parts.push(next());
    }
    return parts;
  }
  function atom() {
    while (is('-', '+')) i++;
    const token = tokens[i++];
    const word = token?.[0] ?? '';
    if (/^[\d.]/.test(word)) return { plain: [token], number: true };
    if (word !== '(' && !is('(')) return { plain: [], length: lengths.has(word), named: !Object.hasOwn(CONST, word) };
    if (word !== '(') i++;
    const inside = list(sum, ',');
    i++;
    if (word === '(') return inside[0];
    const all = join(inside);
    return ['min', 'max', 'abs'].includes(word) ? all : { ...all, plain: [] };
  }
  function product() {
    const factors = list(atom, '*', '/');
    if (factors.length === 1) return factors[0];
    const all = join(factors);
    return { ...all, plain: factors.flatMap((f) => (!f.number && (f.length || !all.named) ? f.plain : [])) };
  }
  function sum() {
    const terms = list(product, '+', '-');
    return terms.length === 1 ? terms[0] : join(terms);
  }
  const { plain } = sum();
  if (i !== tokens.length) return expr;
  return plain.reduceRight((text, { 0: number, index }) => text.slice(0, index) + timesRatio(+number, ratio) + text.slice(index + number.length), expr);
}

function applyFeature(part, line) {
  let f = line.feature;
  if (typeof f.id !== 'string' || !NAME.test(f.id)) return { kind: 'error', text: 'a step has no usable id' };
  if (!TYPES.includes(f.type)) return { kind: 'error', text: `step "${f.id}" has unknown type "${f.type}"` };
  if (f.group !== undefined && !isName(f.group)) return { kind: 'error', text: `step "${f.id}" has no usable group name` };
  if (f.type === 'copy' && !isName(f.of)) return { kind: 'error', text: `step "${f.id}" has no usable group name in "of"` };
  const at = part.features.findIndex((x) => x.id === f.id);
  if (at >= 0) {
    if (part.features[at].off && f.off === undefined) f = { ...f, off: true }; // they hid it, so new sizes do not show it
    if (JSON.stringify(part.features[at]) === JSON.stringify(f)) return { kind: 'feature', id: f.id, changed: false };
    part.features[at] = f;
    return { kind: 'feature', id: f.id, changed: true };
  }
  const anchor = typeof line.before === 'string' ? part.features.findIndex((x) => x.id === line.before) : -1;
  if (anchor >= 0) part.features.splice(anchor, 0, f);
  else part.features.push(f);
  return { kind: 'feature', id: f.id, changed: true, isNew: true };
}

const between = (v, { min, max }) => Math.min(Math.max(v, min), max);

// The ends of a joint as numbers, where `ends` holds those that are expressions of the sizes. Throws when they make no sense.
function endsOf({ type, min, max, ends }, scope) {
  const end = (key, plain) => {
    if (ends?.[key] === undefined) return plain;
    try {
      return +evaluate(ends[key], scope).toFixed(6);
    } catch (err) {
      throw new Error(`has a mistake in "${key}": ${err.message}`);
    }
  };
  const at = { min: end('min', min), max: end('max', max) };
  if (![at.min, at.max].every(Number.isFinite) || at.min > at.max) throw new Error(`needs min, max and now in ${type === 'slide' ? 'mm' : 'degrees'}, with min below max`);
  return at;
}

// The joint with its ends as the sizes are now. It keeps the last ones that made sense; the engine reports it.
function fitJoint(j, scope) {
  if (!j.ends) return j;
  try {
    const at = endsOf(j, scope);
    return { ...j, ...at, now: between(j.now, at) };
  } catch {
    return j;
  }
}

// Works out again how far the joints go whose ends follow a size.
export function fitLimits(part) {
  if (!part.joints?.some((j) => j.ends)) return;
  const scope = scopeOf(part);
  part.joints = part.joints.map((j) => fitJoint(j, scope));
  fitMotion(part);
}

// What is wrong with the ends of a joint at the sizes as they are now, or null.
export function limitFault(j, scope) {
  try {
    endsOf(j, scope);
    return null;
  } catch (err) {
    return err.message;
  }
}

// Whether a joint only fastens its group to the one that carries it, without a movement of its own.
export const isFixed = (j) => j.type === 'fixed';

// The group that a group moves as one with: itself, or the one that it is fastened to by fixed joints.
export function fastenedTo(joints, group) {
  const met = new Set(); // so that a circle does no harm
  for (let j; (j = joints.find((x) => x.group === group && isFixed(x))) && !met.has(j); group = j.on) met.add(j);
  return group;
}

// The groups that a pin in `group` moves: the one that it moves as one with, and the helpers without steps that carry that one,
// as in a ball joint, which is several hinges through one point. A carrier with steps of its own is a piece that moves by itself.
export function groupsAtPin({ joints = [], features = [] }, group) {
  const hasSteps = (name) => features.some((f) => f.group === name);
  const met = [fastenedTo(joints, group)];
  if (!hasSteps(met[0])) return met;
  for (let on; (on = joints.find((j) => j.group === met.at(-1))?.on) && !met.includes(on) && hasJoint(joints, on) && !hasSteps(on);) met.push(on);
  return met;
}

// The joint as Claude writes it: an end that follows a size as its expression, and none for one that is fixed.
export function asWritten({ ends, ...j }) {
  if (!isFixed(j)) return { ...j, ...ends };
  const { min, max, now, ...fixed } = j;
  return fixed;
}

// The line for a joint of the part as it is, with only how far it goes and where it stands taken from `line`.
// An end that is where it was keeps following its size. Null when the part has no such joint.
export function reachLine(line, part) {
  const own = part.joints?.find((j) => j.id === line.joint?.id);
  if (!own) return null;
  const given = ['min', 'max', 'now'].filter((key) => (line.joint[key] ?? own[key]) !== own[key]);
  return { joint: { ...asWritten(own), ...Object.fromEntries(given.map((key) => [key, line.joint[key]])) } };
}

// The line that gives a piece its first joint, under `id` and closed, made from that of a quick answer.
// Null when there is no such piece, when it has a joint already, or when the line makes no sense.
export function firstJointLine(line, part, id) {
  const { type, group, axis, at, min, max } = line.joint ?? {};
  if (!group || !part.features.some((f) => f.group === group && !f.off) || hasJoint(part.joints ?? [], group)) return null;
  const first = { joint: { id, ...(type && { type }), group, axis, ...(at && { at }), min: min ?? 0, max, now: 0 } };
  return applyJoint(clone(part), first.joint).kind === 'joint' ? first : null;
}

// A hinge: the body of `group` turns about `axis` through `at`, in degrees.
// A slide: it moves along `axis`, in mm.
// A fixed one only goes along with the group in `on`. Its ends are 0, so that it stands at 0 wherever joints are gone through.
// A hinge is kept without its type.
// A hinge with `rise` also moves along its axis, that many mm for each full turn, as a screw does; it may be an expression.
// `axis` is a letter with a sign, or for a slanted one a direction [x, y, z] of any length, see jointAxis().
// `on` names the group that carries this one along when it moves itself.
// `min` and `max` are always numbers; `ends` keeps the expressions of those that follow a size.
function applyJoint(part, j) {
  if (!isName(j.id)) return { kind: 'error', text: 'a joint has no usable id' };
  const bad = (text) => ({ kind: 'error', text: `joint "${j.id}" ${text}` });
  const type = j.type ?? 'hinge';
  if (!['hinge', 'slide', 'fixed'].includes(type)) return bad(`has unknown type "${type}": leave it out for a hinge, or use "slide" or "fixed"`);
  const slides = type === 'slide';
  if (!isName(j.group)) return bad('has no usable group name');
  if (type === 'fixed') {
    if (j.on === undefined || j.on === null) return bad(`needs "on": the name of the group that "${j.group}" is fastened to`);
    return putJoint(part, j, { type, min: 0, max: 0, now: 0 });
  }
  if (Array.isArray(j.axis)) {
    try {
      jointAxis(j.axis, scopeOf(part));
    } catch (err) {
      return bad(`has a mistake in "axis": ${err.message}`);
    }
  } else if (!/^[+-]?[XYZ]$/i.test(j.axis)) return bad(`has unknown axis "${j.axis}"`);
  if (!slides && (!Array.isArray(j.at) || j.at.length !== 3 || !j.at.every((v) => Number.isFinite(v) || typeof v === 'string'))) return bad('needs "at" as [x, y, z]');
  const rise = j.rise ?? 0;
  if (slides && rise !== 0) return bad('has a "rise", which is only for a hinge: a slide moves along its axis already');
  try {
    evaluate(rise, scopeOf(part));
  } catch (err) {
    return bad(`has a mistake in "rise": ${err.message}`);
  }
  const given = { min: j.min ?? 0, max: j.max ?? (slides ? NaN : 90) };
  const written = Object.fromEntries(Object.entries(given).filter(([, v]) => typeof v === 'string' && Number.isNaN(Number(v))));
  const now = Number(j.now ?? 0);
  let at;
  try {
    at = endsOf({ type, min: Number(given.min), max: Number(given.max), ends: written }, scopeOf(part));
  } catch (err) {
    return bad(err.message);
  }
  if (!Number.isFinite(now)) return bad(`needs min, max and now in ${slides ? 'mm' : 'degrees'}, with min below max`);
  const ends = Object.fromEntries(Object.entries(written).filter(([, v]) => paramsUsed(v, part).size)); // "3/8*in" is only a number
  return putJoint(part, j, { ...(slides && { type }), axis: j.axis, ...(!slides && { at: j.at }), ...(rise !== 0 && { rise }), ...at, now: between(now, at), ...(Object.keys(ends).length && { ends }) });
}

// Puts a joint in the part, with `how` it moves, when its group can be on the one that is to carry it.
function putJoint(part, j, { type, ...how }) {
  const bad = (text) => ({ kind: 'error', text: `joint "${j.id}" ${text}` });
  const joints = (part.joints ??= []); // parts saved before there were joints have none
  const other = joints.find((x) => x.group === j.group && x.id !== j.id);
  if (other) return bad(`cannot move "${j.group}": joint "${other.id}" already does`);
  const on = j.on ?? undefined;
  if (on !== undefined && !isName(on)) return bad('has no usable group name in "on"');
  if (on === j.group) return bad(`cannot have "${on}" carry itself: "on" names another group`);
  const carrier = (group) => joints.find((x) => x.group === group && x.id !== j.id)?.on;
  for (let g = carrier(on); g; g = carrier(g)) {
    if (g === j.group) return bad(`cannot put "${g}" on "${on}": "${on}" is itself carried by "${g}", so they would carry each other in a circle`);
  }
  const joint = { id: j.id, ...(type && { type }), group: j.group, ...(on && { on }), ...how };
  const i = joints.findIndex((x) => x.id === j.id);
  if (i < 0) joints.push(joint);
  else if (JSON.stringify(joints[i]) === JSON.stringify(joint)) return { kind: 'joint', id: j.id, changed: false };
  else joints[i] = joint;
  if (isFixed(joint)) keepTies(part, (t) => !t.joints?.includes(j.id)); // it has no movement left to share
  fitMotion(part);
  return { kind: 'joint', id: j.id, changed: true, isNew: i < 0 };
}

// The table of a tie worked out: [place of the first joint, place of the second] for each point.
export function tableOf(follows, scope) {
  const table = follows.map((pair) => pair.map((v) => evaluate(v, scope)));
  const back = table.findIndex(([at], i) => i && at <= table[i - 1][0]);
  if (back > 0) throw new Error(`the places of the first joint must rise, but ${table[back][0]} comes after ${table[back - 1][0]}`);
  return table;
}

// Of a tie of joints, the one that is moved and those that it follows: one, or two that add up.
export const movedBy = (tie) => tie.joints.at(-1);
export const leadersOf = (tie) => tie.joints.slice(0, -1);

// The tie `t` with its joints moving as in `from`, be that a ratio, two of them or a table.
export function tiedAs({ ratio, ratios, follows, ...t }, from) {
  if (from.follows) return { ...t, follows: from.follows };
  return { ...t, ...(from.ratios ? { ratios: from.ratios } : { ratio: from.ratio }) };
}

// What makes joints depend on each other, in one of four forms. A pin holds the point `at` of
// two groups together; with `along`, a letter or a direction as for the axis of a joint,
// it may slide that way in a slot of the first group.
// A ratio: the second joint moves `ratio` times as far as the first, such as two gears.
// Two ratios: the third joint moves `ratios[0]` times as far as the first plus `ratios[1]` times as far as the second, as in a differential.
// A table: `follows` holds pairs of where the first joint stands and where the second one then does, as on a cam.
function applyTie(part, t) {
  if (!isName(t.id)) return { kind: 'error', text: 'a tie has no usable id' };
  const bad = (text) => ({ kind: 'error', text: `tie "${t.id}" ${text}` });
  const isPair = (v) => Array.isArray(v) && v.length === 2 && v.every(isName);
  const joints = part.joints ?? [];
  const scope = scopeOf(part);
  let tie;
  try {
    if (t.joints) {
      if (t.groups) return bad('has both "groups" and "joints": send a pin with "groups" and "at", or two joints with "joints" and "ratio" or "follows"');
      const three = Array.isArray(t.joints) && t.joints.length === 3 && t.joints.every(isName);
      if (!three && !isPair(t.joints)) return bad('needs "joints" as the ids of two joints, or of three with "ratios"');
      const twice = t.joints.find((id, i) => t.joints.indexOf(id) < i);
      if (twice) return bad(`names joint "${twice}" twice: it ties ${three ? 'three' : 'two'} different joints`);
      const lost = t.joints.find((id) => !joints.some((j) => j.id === id));
      if (lost) return bad(`names joint "${lost}", which is not in the part`);
      const still = joints.find((j) => t.joints.includes(j.id) && isFixed(j));
      if (still) return bad(`names joint "${still.id}", which is fixed and does not move: name the one that moves "${still.on}"`);
      const [ratio, ratios, follows] = [t.ratio ?? undefined, t.ratios ?? undefined, t.follows ?? undefined];
      if (three && (ratio !== undefined || follows !== undefined)) return bad('has three joints: send them with "ratios" only, not with "ratio" or "follows"');
      if (!three && ratios !== undefined) return bad('has "ratios", which is for three joints: send "ratio" for two');
      if (ratio !== undefined && follows !== undefined) return bad('has both "ratio" and "follows": send only one of them');
      if (three) {
        if (!Array.isArray(ratios) || ratios.length !== 2) return bad('needs "ratios" as [a, b]: the third joint moves a times as far as the first plus b times as far as the second');
        ratios.forEach((v) => evaluate(v, scope));
      } else if (follows !== undefined) {
        if (!Array.isArray(follows) || follows.length < 2 || !follows.every((pair) => Array.isArray(pair) && pair.length === 2)) return bad('needs "follows" as at least two pairs [place of the first joint, place of the second]');
        tableOf(follows, scope);
      } else {
        if (ratio === undefined) return bad('needs "ratio": how far the second joint moves for each degree or mm of the first, or "follows": a table of where both stand');
        evaluate(ratio, scope);
      }
      tie = tiedAs({ id: t.id, joints: t.joints }, { ratio, ratios, follows });
    } else {
      if (!isPair(t.groups)) return bad('needs "groups" as the names of two groups, or "joints" as the ids of two joints');
      if (t.groups[0] === t.groups[1]) return bad(`names group "${t.groups[0]}" twice: it ties two different groups`);
      const lost = t.groups.find((g) => !hasJoint(joints, g) && !part.features.some((f) => f.group === g));
      if (lost) return bad(`names group "${lost}", which is not in the part`);
      if (!t.groups.some((g) => hasJoint(joints, g))) return bad(`needs a joint that moves "${t.groups[0]}" or "${t.groups[1]}": neither has one`);
      if (!Array.isArray(t.at) || t.at.length !== 3) return bad('needs "at" as [x, y, z]');
      t.at.forEach((v) => evaluate(v, scope));
      const along = t.along ?? undefined;
      if (Array.isArray(along)) {
        try {
          jointAxis(along, scope);
        } catch (err) {
          return bad(`has a mistake in "along": ${err.message}`);
        }
      } else if (along !== undefined && !/^[+-]?[XYZ]$/i.test(along)) return bad(`has unknown axis "${along}" in "along"`);
      tie = { id: t.id, groups: t.groups, at: t.at, ...(along && { along }) };
    }
  } catch (err) {
    return bad(`has a mistake in "${!t.joints ? 'at' : t.follows ? 'follows' : t.ratios ? 'ratios' : 'ratio'}": ${err.message}`);
  }
  const ties = (part.ties ??= []); // most parts have none
  const at = ties.findIndex((x) => x.id === t.id);
  if (at < 0) ties.push(tie);
  else if (JSON.stringify(ties[at]) === JSON.stringify(tie)) return { kind: 'tie', id: t.id, changed: false };
  else ties[at] = tie;
  return { kind: 'tie', id: t.id, changed: true, isNew: at < 0 };
}

const hasJoint = (joints, group) => joints.some((j) => j.group === group);

// Keeps the ties for which `keep` holds. Without any the part is as it was before its first one.
function keepTies(part, keep) {
  part.ties = part.ties?.filter(keep);
  if (!part.ties?.length) delete part.ties;
}

const SECONDS = { min: 0.2, max: 10, usual: 1 }; // how long one move of a motion takes

// The order in which joints move: each to `to`, in degrees or mm, in `s` seconds. An entry
// { together: [...] } holds moves that go at the same time. A part has one motion.
function applyMotion(part, motion) {
  if (!isName(motion.id)) return { kind: 'error', text: 'a motion has no usable id' };
  const bad = (text) => ({ kind: 'error', text: `motion "${motion.id}" ${text}` });
  const filled = (list) => Array.isArray(list) && list.length > 0;
  if (!filled(motion.moves)) return bad('needs "moves", a list with at least one move');
  if (motion.moves.some((m) => m?.together !== undefined && !filled(m.together))) return bad('needs at least one move in "together"');
  for (const m of motion.moves.flatMap((entry) => entry?.together ?? [entry])) {
    if (!part.joints?.some((j) => j.id === m?.joint)) return bad(`moves joint "${m?.joint}", which is not in the part`);
    if (isFixed(part.joints.find((j) => j.id === m.joint))) return bad(`moves joint "${m.joint}", which is fixed and does not move`);
    if (!Number.isFinite(m.to)) return bad(`needs a plain number in "to" for joint "${m.joint}"`);
  }
  const seconds = (s) => (Number.isFinite(s) ? Math.min(Math.max(s, SECONDS.min), SECONDS.max) : SECONDS.usual);
  const was = JSON.stringify(part.motion);
  part.motion = mapMoves({ id: motion.id, moves: motion.moves }, ({ joint, to, s }) => [{ joint, to, s: seconds(s) }]);
  fitMotion(part);
  return { kind: 'motion', id: motion.id, changed: JSON.stringify(part.motion) !== was };
}

// The motion with each move replaced by those in the list that `change` returns for it.
function mapMoves(motion, change) {
  const moves = motion.moves.flatMap((entry) => {
    if (!entry.together) return change(entry);
    const together = entry.together.flatMap(change);
    return together.length > 1 ? [{ together }] : together;
  });
  return { ...motion, moves };
}

// Holds the motion to the joints as they are now: no move past an end, and none of a joint that is gone or fixed.
function fitMotion(part) {
  if (!part.motion) return;
  part.motion = mapMoves(part.motion, (m) => {
    const joint = part.joints.find((j) => j.id === m.joint);
    return joint && !isFixed(joint) ? [{ ...m, to: between(m.to, joint) }] : [];
  });
  if (!part.motion.moves.length) delete part.motion;
}

function applyRemove(part, id) {
  const at = part.features.findIndex((x) => x.id === id);
  if (at >= 0) {
    part.features.splice(at, 1);
    return { kind: 'remove', id, changed: true };
  }
  const joints = part.joints ?? [];
  const hinge = joints.findIndex((x) => x.id === id);
  if (hinge >= 0) {
    joints.splice(hinge, 1);
    keepTies(part, (t) => (t.joints ? !t.joints.includes(id) : t.groups.some((g) => hasJoint(joints, g))));
    fitMotion(part);
    return { kind: 'remove', id, changed: true };
  }
  if (part.ties?.some((t) => t.id === id)) {
    keepTies(part, (t) => t.id !== id);
    return { kind: 'remove', id, changed: true };
  }
  if (part.motion?.id === id) {
    delete part.motion;
    return { kind: 'motion', id, changed: true };
  }
  if (Object.hasOwn(part.params, id)) {
    if (isUsed(part, id)) {
      return { kind: 'error', text: `size "${id}" is still used, so it was kept` };
    }
    delete part.params[id];
    return { kind: 'remove', id, changed: true };
  }
  return { kind: 'ignored' };
}

// Words in a step, joint or tie that are never sizes: what is under these keys, and these values.
const PLAIN_KEYS = ['id', 'label', 'group', 'groups', 'joints', 'along', 'on', 'of', 'for', 'outside', 'type', 'op', 'kind', 'axis', 'open', 'face', 'dir', 'mirror', 'thread', 'side', 'text', 'case', 'part', 'hand'];
const PLAIN_VALUES = ['all', 'through'];
// The axis of a joint and the slot of a tie may also be a direction, with sizes in it.
const isPlain = (key, value) => PLAIN_KEYS.includes(key) && !(['axis', 'along'].includes(key) && Array.isArray(value));
// Keys in a step whose numbers are counts, degrees or fractions.
const NOT_LENGTHS = ['count', 'turns', 'sides', 'angle', 'deg', 'teeth', 'turn', 'helix', 'pressure', 'cone', 'partner', 'shafts', 'corners'];

// The step, joint or tie with its sizes under the names in `sizes`, also inside expressions.
function renameSizes(v, sizes) {
  if (typeof v === 'string') {
    return PLAIN_VALUES.includes(v) ? v : v.replace(WORDS, (word) => sizes.get(word) ?? word);
  }
  if (Array.isArray(v)) return v.map((x) => renameSizes(x, sizes));
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, isPlain(k, x) || namesOther(k, x) ? x : renameSizes(x, sizes)]));
}

// Whether one line of an answer about one piece may go onto the part, so that it
// changes only that piece: { line } to apply, or { line: null, reason }.
//   piece: { steps: ids of its steps, shared: names of the sizes it has in common
//     with other pieces, group: its group, left out for the fixed body }
//   names: one empty object for each answer, handed in with every line of it. It
//     remembers what belongs to the piece, and the free names given to new steps
//     and sizes whose own name was taken.
// Apply each line before asking about the next one.
export function lineForPiece(line, piece, part, names) {
  const pass = (l = line) => ({ line: l });
  const refuse = (reason) => ({ line: null, reason });
  const joints = part.joints ?? [];
  const ownGroup = (x) => (x.group ?? '') === (piece.group ?? '');
  const ownJoint = (j) => Boolean(piece.group) && j.group === piece.group;
  const ties = part.ties ?? [];
  // A tie is of both the pieces it joins.
  const ownTie = (t) => (t.joints ? joints.some((j) => ownJoint(j) && [t.joints].flat().includes(j.id)) : Boolean(piece.group) && [t.groups].flat().includes(piece.group));
  const stepIds = names.steps ??= new Map([...piece.steps].map((id) => [id, id]));
  const isOwn = (f) => [...stepIds.values()].includes(f.id);
  const usedBy = (size, own) => part.features.some((f) => isOwn(f) === own && paramsUsed(f, part).has(size)) ||
    joints.some((j) => ownJoint(j) === own && paramsUsed(j, part).has(size)) ||
    ties.some((t) => ownTie(t) === own && paramsUsed(t, part).has(size));
  const isShared = (size) => [...piece.shared].includes(size) || usedBy(size, false);
  const sizes = names.sizes ??= new Map(Object.keys(part.params).filter((n) => usedBy(n, true) && !isShared(n)).map((n) => [n, n]));
  const hasStep = (id) => part.features.some((f) => f.id === id);
  const hasSize = (name) => Object.hasOwn(part.params, name);
  const freeName = (name) => {
    const taken = (n) => hasStep(n) || hasSize(n) || [...joints, ...ties].some((j) => j.id === n) || stepIds.has(n) || sizes.has(n);
    for (let i = 2; ; i++) {
      const n = `${name.slice(0, 39 - String(i).length)}_${i}`;
      if (!taken(n)) return n;
    }
  };

  if (!line || typeof line !== 'object' || Array.isArray(line)) return refuse('not a line');

  if (typeof line.param === 'string') {
    const name = line.param;
    const now = sizes.get(name) ?? name;
    if (hasSize(now) && ([...piece.shared].includes(now) || (usedBy(now, true) && usedBy(now, false)))) return refuse(`size "${now}" is shared with another piece`);
    if (sizes.has(name)) return usedBy(now, false) ? refuse(`size "${now}" is used by another piece`) : pass({ ...line, param: now });
    const usable = isName(name) && !Object.hasOwn(CONST, name) && !Object.hasOwn(FN, name) && Number.isFinite(Number(line.value ?? NaN));
    if (!usable) return hasSize(name) ? refuse(`size "${name}" belongs to another piece`) : pass(); // applyLine says what is wrong
    sizes.set(name, hasSize(name) ? freeName(name) : name);
    return pass({ ...line, param: sizes.get(name) });
  }

  if (line.feature && typeof line.feature === 'object') {
    const f = line.feature;
    if (!isName(f.id) || !TYPES.includes(f.type)) return pass(); // applyLine says what is wrong
    if (!ownGroup(f)) return refuse(`step "${f.id}" is not in the group of this piece`);
    if (!stepIds.has(f.id)) {
      const other = part.features.find((x) => x.id === f.id);
      if (other && JSON.stringify(other) === JSON.stringify(f)) return refuse(`step "${f.id}" belongs to another piece`);
      stepIds.set(f.id, other ? freeName(f.id) : f.id);
    }
    const before = typeof line.before === 'string' ? { before: stepIds.get(line.before) ?? line.before } : {};
    const outside = isName(f.outside) ? { outside: stepIds.get(f.outside) ?? f.outside } : {};
    return pass({ ...line, feature: { ...renameSizes(f, sizes), id: stepIds.get(f.id), ...outside }, ...before });
  }

  if (line.joint && typeof line.joint === 'object') {
    const j = line.joint;
    if (!ownJoint(j)) return refuse(`joint "${j.id}" does not move this piece`);
    if (joints.some((x) => x.id === j.id && !ownJoint(x))) return refuse(`joint "${j.id}" belongs to another piece`);
    return pass({ ...line, joint: renameSizes(j, sizes) });
  }

  if (line.tie && typeof line.tie === 'object') {
    const t = line.tie;
    if (!ownTie(t)) return refuse(`tie "${t.id}" does not hold this piece`);
    if (ties.some((x) => x.id === t.id && !ownTie(x))) return refuse(`tie "${t.id}" belongs to other pieces`);
    return pass({ ...line, tie: renameSizes(t, sizes) });
  }

  if (line.motion) return refuse('the motion is of the whole part');

  if (typeof line.remove === 'string') {
    const id = line.remove;
    // In the order in which applyLine looks for what to remove.
    const step = stepIds.get(id);
    if (step !== undefined && hasStep(step)) {
      stepIds.delete(id); // from here on another piece may take the id
      return pass({ ...line, remove: step });
    }
    const size = sizes.get(id);
    const target = size !== undefined && hasSize(size) ? size : id;
    if (hasStep(target)) return refuse(`step "${target}" belongs to another piece`);
    const joint = joints.find((j) => j.id === target);
    if (joint) return ownJoint(joint) ? pass() : refuse(`joint "${target}" belongs to another piece`);
    const tie = ties.find((t) => t.id === target);
    if (tie) return ownTie(tie) ? pass() : refuse(`tie "${target}" belongs to other pieces`);
    if (part.motion?.id === target) return refuse('the motion is of the whole part');
    if (!hasSize(target)) return pass();
    if (size === undefined || isShared(target)) return refuse(`size "${target}" is not only of this piece`);
    if (!usedBy(target, true)) sizes.delete(id);
    return pass({ ...line, remove: target });
  }

  if (typeof line.rename === 'string') return refuse('the name is of the whole part');
  if (typeof line.ask === 'string' && Array.isArray(line.params)) return pass({ ...line, params: line.params.map((n) => sizes.get(n) ?? n) });
  return pass();
}

// Whether the part has something inside that its outside does not show: a hollow body or a spring.
export const hasInside = (part) => part.features.some((f) => !f.off && (f.hollow || ['shell', 'spring'].includes(f.type)));

// What Claude is told about the picture of its own model.
export function modelText(part) {
  const shown = new Set(part.features.filter((f) => !f.off).map((f) => f.group || ''));
  const colours = [...shadesOf(part)].filter(([group]) => shown.has(group)).map(([group, { name }]) => `${name} is ${group.replaceAll('_', ' ') || 'the fixed body'}`);
  return `MODEL: the current CAD model from six sides${hasInside(part) ? ', and twice cut open through the middle' : ''}. Not a photo.${colours.length > 1 ? ` Colours: ${colours.join(', ')}.` : ''}`;
}

// The joints that have something to turn: a step in their group that is not hidden. A fixed one turns nothing.
export const workingJoints = (part) => (part.joints ?? []).filter((j) => !isFixed(j) && part.features.some((f) => f.group === j.group && !f.off));

// What to call what a joint moves: its group, or the joint itself when the group is only a helper without steps.
export const movedName = (j, part) => (part.features.some((f) => f.group === j.group) ? j.group : j.id).replaceAll('_', ' ');

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);

// The direction `v` turned by `deg` about the unit vector `axis`.
export function spin(v, axis, deg) {
  const [sin, cos] = [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
  const side = cross(axis, v);
  return v.map((x, k) => x * cos + side[k] * sin + axis[k] * dot(axis, v) * (1 - cos));
}

// The working joints as they stand in space: `axis` as a unit vector and `at`, a point on the
// hinge line, in mm, both moved along with the groups that carry them. One whose pivot or axis cannot
// be worked out is left out; the engine reports it.
export function placedJoints(part) {
  const scope = scopeOf(part);
  const all = new Map((part.joints ?? []).map((j) => {
    if (isFixed(j)) return [j.group, { ...j, at: null }];
    try {
      return [j.group, { ...j, axis: jointAxis(j.axis, scope), at: (j.at ?? [0, 0, 0]).map((v) => evaluate(v, scope)), ...(j.rise !== undefined && { rise: evaluate(j.rise, scope) }) }];
    } catch {
      return [j.group, { ...j, at: null }];
    }
  }));
  return workingJoints(part).map((j) => all.get(j.group)).filter((j) => j.at).map((j) => {
    let { axis, at } = j;
    const met = new Set([j.group]); // so that a circle does no harm
    for (let c = all.get(j.on); c && !met.has(c.group); c = all.get(c.on)) {
      met.add(c.group);
      if (!c.at) continue;
      if (c.type === 'slide') at = at.map((v, k) => v + c.axis[k] * c.now);
      else {
        const along = ((c.rise ?? 0) * c.now) / 360;
        at = spin(at.map((v, k) => v - c.at[k]), c.axis, c.now).map((v, k) => v + c.at[k] + c.axis[k] * along);
        axis = spin(axis, c.axis, c.now);
      }
    }
    return { ...j, axis, at };
  });
}

// How far one step of a joint goes: a degree, or a hundredth of the way of a slide.
export const jointStep = (j) => (j.type === 'slide' ? (j.max - j.min) / 100 : 1);

// The step nearest to `value`, between the ends of the joint.
export function jointStop(j, value) {
  const step = jointStep(j) || 1;
  const near = +(j.min + Math.round((value - j.min) / step) * step).toFixed(4);
  return Math.min(Math.max(near, j.min), j.max);
}

export const axisVector = (name) => ['X', 'Y', 'Z'].map((l) => (name.slice(-1).toUpperCase() !== l ? 0 : name[0] === '-' ? -1 : 1));

// The axis of a joint as a unit vector: that of a letter such as "-X", or of a direction [x, y, z] of numbers or
// expressions, of any length. Throws when a direction makes no sense.
export function jointAxis(axis, scope = {}) {
  if (!Array.isArray(axis)) return axisVector(axis);
  if (axis.length !== 3) throw new Error(`a direction needs three numbers [x, y, z], not ${axis.length}`);
  const way = axis.map((v) => evaluate(v, scope));
  const long = Math.hypot(...way);
  if (long < 1e-9) throw new Error(`the direction [${axis.join(', ')}] points nowhere, as it is 0 all over. Give at least one number that is not 0`);
  return way.map((v) => v / long);
}

const midway = (values) => (values.length ? (Math.min(...values) + Math.max(...values)) / 2 : 0);

// Every point in an outline, path or profile, however deep it lies in arcs and curves.
function pointsIn(v) {
  if (!v || typeof v !== 'object') return [];
  if (Array.isArray(v) && v.length && v.every((x) => typeof x !== 'object')) return [v];
  return Object.values(v).flatMap(pointsIn);
}

// Where the solids of a step stand, as { mid, dir }: the middle of each and the way it points. Those of a
// hole right through have no middle along `dir`. Null for a step without a place of its own, such as a fillet.
export function standsAt(f, scope) {
  if (['copy', 'pocket', 'shell', 'fillet', 'chamfer'].includes(f.type)) return null;
  const num = (v) => evaluate(v, scope);
  const mid = (list, k) => midway(list.map((p) => num(p[k])));
  const dir = axisVector(f.axis ?? (f.type === 'hole' ? '-Z' : '+Z'));
  const k = dir.findIndex(Boolean);
  const offset = [0, 0, 0];
  const through = f.path ?? f.rows;
  if (through) offset.forEach((_, i) => (offset[i] = mid(pointsIn(through), i)));
  else {
    const shape = f.shape ?? f.sections?.[0]?.shape;
    const drawn = shape?.kind === 'path' ? pointsIn([shape.start, shape.to]) : shape?.kind === 'belt' ? beltBox(shape, num) : [];
    [0, 1, 2].filter((i) => i !== k).forEach((i, n) => (offset[i] = num(shape?.c?.[n] ?? 0) + (shape?.kind === 'rack' ? num(rackMiddle(shape, n, num)) : mid(drawn, n))));
    const length = f.type === 'extrude' || f.type === 'hole' ? f.depth : f.h;
    const along = f.profile ? mid(pointsIn(f.profile), 1) : f.sections ? midway(f.sections.map((x) => num(x.h))) : f.both || length === 'through' ? 0 : num(length ?? 0) / 2;
    offset[k] = along * dir[k];
  }
  const add = (a, b, by = 1) => a.map((v, i) => v + b[i] * by);
  const turn = ({ mid: m, dir: d }, about, axis, deg) => ({ mid: add(about, spin(add(m, about, -1), axis, deg)), dir: spin(d, axis, deg) });
  const at = f.at ?? [0, 0, 0];
  let out = (Array.isArray(at[0]) ? at : [at]).map((spot) => {
    const from = spot.map(num);
    const one = { mid: add(from, offset), dir };
    return f.rot ? turn(one, f.rot.about?.map(num) ?? from, axisVector(f.rot.axis), num(f.rot.deg)) : one;
  });
  for (const { linear, circle, mirror, at: plane = 0 } of [f.repeat ?? []].flat()) {
    const n = mirror ? 2 : Math.round(num((linear ?? circle).count));
    if (n > 200) return null; // the engine refuses it
    const angle = circle && num(circle.angle ?? 360);
    const copy = (one, i) => {
      if (linear) return { ...one, mid: add(one.mid, linear.step.map(num), i - (linear.centered ? (n - 1) / 2 : 0)) };
      if (circle) return turn(one, (circle.center ?? [0, 0, 0]).map(num), axisVector(circle.axis ?? '+Z'), i * (Math.abs(angle - 360) < 1e-6 ? angle / n : angle / Math.max(n - 1, 1)));
      const across = axisVector(mirror).map(Math.abs);
      return i ? { mid: one.mid.map((v, j) => (across[j] ? 2 * num(plane) - v : v)), dir: one.dir.map((v, j) => (across[j] ? -v : v)) } : one;
    };
    out = out.flatMap((one) => Array.from({ length: n }, (_, i) => copy(one, i)));
  }
  return out;
}

// The sizes of a step's outline and its length, as { across, long }. Those that are not given are left out.
function sizesAcross(f, scope) {
  const read = (v) => {
    try {
      return Math.abs(evaluate(v, scope));
    } catch {
      return undefined; // not given, or "through"
    }
  };
  const across = [f.type === 'gear' ? gearAcross(f) : f.d, f.shape?.kind === 'gear' ? gearAcross(f.shape) : f.shape?.kind === 'rack' ? rackSize(f.shape)[0] : undefined, f.d2, f.shape?.d, f.shape?.w, f.shape?.h, f.shape?.af, f.size, f.w].flat().map(read);
  return { across, long: read(f.type === 'rack' ? rackLong(f) : f.type === 'extrude' || f.type === 'hole' ? f.depth : f.h) };
}

const ALIKE = 2 / 3; // sizes nearer to each other than this are taken for two guesses at the same one
const alikeSize = (a, b) => (a === undefined || b === undefined ? a === b : Math.min(a, b) >= ALIKE * Math.max(a, b));

// Whether two steps have an outline of the same kind, turned the same way and of about the same size. Drawn ones don't tell.
function alikeAcross(a, b, sizesA, sizesB) {
  const drawn = (f, sizes) => f.path || f.profile || f.sections || sizes.across.every((v) => v === undefined);
  const turned = (f) => JSON.stringify([f.shape?.kind, f.shape?.angle ?? 0, f.rot?.axis, f.rot?.deg]);
  if (drawn(a, sizesA) || drawn(b, sizesB) || turned(a) !== turned(b) || sizesA.across.length !== sizesB.across.length) return false;
  return sizesA.across.every((v, i) => alikeSize(v, sizesB.across[i]));
}

// Whether all of the late step stands where one of `theirs` does: the same kind of step on the same axis, with its
// middle within a quarter of its width, but no more than 3 mm. When the sizes differ it is no more than 1 mm, and so
// it is along the axis, where thin pieces lie on each other. In another group only a solid of about the same size counts,
// as a piece may run through another; `steps` are all steps in their order, to see whether one of the two is bored.
function standsThere(late, theirs, steps, lateScope, scope) {
  const group = (f) => f.group ?? '';
  const kind = (f) => [f.type, f.op ?? 'add'].join();
  const solid = late.type !== 'hole' && (late.op ?? 'add') === 'add';
  const others = theirs.filter((f) => kind(f) === kind(late) && (solid || group(f) === group(late)));
  if (!others.length) return false;
  const places = (f, sizes) => {
    try {
      return standsAt(f, sizes) ?? [];
    } catch {
      return []; // a size it uses is not there; the engine reports it
    }
  };
  const mine = places(late, lateScope);
  if (!mine.length) return false;
  const size = sizesAcross(late, lateScope);
  const given = size.across.filter((v) => v !== undefined);
  const near = given.length ? Math.min(3, ...given.map((v) => v / 4)) : 1;
  const isNear = (a, b, far, farAlong) => {
    const apart = a.mid.map((v, k) => v - b.mid[k]);
    const along = dot(apart, a.dir);
    return Math.abs(dot(a.dir, b.dir)) > 0.999 && Math.abs(along) <= farAlong && Math.hypot(...apart.map((v, k) => v - along * a.dir[k])) <= far;
  };
  const isCut = (f) => f.type === 'hole' || f.op === 'cut';
  const bored = (f) => Boolean(f.hollow || f.wall || f.shape?.holes || f.shape?.band)
    || steps.slice(steps.indexOf(f) + 1).some((c) => isCut(c) && group(c) === group(f) && places(c, lateScope).some((b) => mine.some((a) => isNear(a, b, near, Infinity))));
  const spots = others.flatMap((f) => {
    const theirSize = sizesAcross(f, scope);
    const alike = alikeAcross(late, f, size, theirSize);
    const apart = group(f) !== group(late);
    if (apart && (!alike || !alikeSize(size.long, theirSize.long) || bored(f) || bored(late))) return [];
    const far = alike ? near : Math.min(1, near);
    const farAlong = late.depth === 'through' || f.depth === 'through' ? Infinity : Math.min(1, near, apart ? (size.long ?? Infinity) / 4 : Infinity);
    return places(f, scope).map((spot) => ({ spot, far, farAlong }));
  });
  return mine.every((a) => spots.some(({ spot, far, farAlong }) => isNear(a, spot, far, farAlong)));
}

// Whether `late` has a plain number where `is` follows one of the sizes that `changed` tells of.
function losesSize(late, is, changed) {
  if (typeof is === 'string') return (typeof late === 'number' || (typeof late === 'string' && late.trim() !== '' && Number.isFinite(Number(late)))) && changed(is);
  if (!is || !late || typeof is !== 'object' || typeof late !== 'object') return false;
  return Object.keys(is).some((k) => !isPlain(k, is[k]) && Object.hasOwn(late, k) && losesSize(late[k], is[k], changed));
}

// Which of the lines held back since the part was `was` still go onto the part as it is `now`, as `wanted`: none that
// would undo what has been changed in between, bring back a group that was removed, or put a thing there twice, and none
// that needs one of those. `overtaken` tells whether any was dropped for more than a change of the very thing it names.
export function sortLate(lines, was, now) {
  const step = (part, id) => part.features.find((f) => f.id === id);
  const joint = (part, id) => part.joints?.filter((j) => j.id === id).map(asWritten)[0]; // an end that only followed a size is no change
  const tie = (part, id) => part.ties?.find((t) => t.id === id);
  const motion = (part, id) => (part.motion?.id === id ? part.motion : undefined);
  const size = (part, id) => (Object.hasOwn(part.params, id) ? part.params[id] : undefined);
  const changed = (id, ...finds) => finds.some((find) => JSON.stringify(find(was, id)) !== JSON.stringify(find(now, id)));
  const untouched = (line) => {
    if (typeof line.param === 'string') return !changed(line.param, size);
    if (line.feature) return !changed(line.feature.id, step);
    if (line.joint) return !changed(line.joint.id, joint);
    if (line.tie) return !changed(line.tie.id, tie);
    if (line.motion) return JSON.stringify(was.motion) === JSON.stringify(now.motion); // there is only one, whatever its id
    if (typeof line.remove === 'string') return !changed(line.remove, step, joint, tie, motion, size);
    return typeof line.rename !== 'string' || was.name === now.name;
  };
  const thing = (line) => line.feature ?? line.joint ?? line.tie ?? line.motion;
  const dropped = new Set(lines.filter((line) => !untouched(line)));

  const inGroup = (part, group) => part.features.some((f) => f.group === group);
  const removed = new Set(was.features.map((f) => f.group).filter((g) => g && !inGroup(now, g) && !was.features.some((f) => f.group === g && step(now, f.id))));
  const theirs = now.features.filter((f) => changed(f.id, step));
  const scope = scopeOf(now);
  const lateScope = { ...scopeOf({ params: Object.fromEntries(lines.filter((l) => typeof l.param === 'string').map((l) => [l.param, l])) }), ...scope };
  const steps = [...now.features, ...lines.map((l) => l.feature).filter(Boolean)];
  const sizeChanged = (expr) => [...paramsUsed([expr], { params: { ...was.params, ...now.params } })].some((name) => changed(name, size));
  const inRemoved = (line) => Boolean(thing(line)) && groupsIn(thing(line)).some((g) => removed.has(g));
  const outdated = (line) => {
    const late = thing(line);
    if (!late || line.motion) return false;
    if (inRemoved(line)) return true;
    const is = line.feature ? step(now, late.id) : line.joint ? joint(now, late.id) : tie(now, late.id);
    if (is) return losesSize(late, is, sizeChanged);
    return Boolean(line.feature) && standsThere(late, theirs, steps, lateScope, scope);
  };
  const own = [...dropped].filter((line) => !inRemoved(line)).length;
  for (const line of lines) if (!dropped.has(line) && outdated(line)) dropped.add(line);

  // What a dropped line would have brought is missing, and so is what was taken out since.
  const kept = () => lines.filter((line) => !dropped.has(line));
  for (let before = -1; before !== dropped.size; ) {
    before = dropped.size;
    const [out, still] = [[...dropped], kept()];
    const groups = new Set([...removed, ...out.map((l) => l.feature?.group).filter((g) => g && !inGroup(now, g) && !still.some((l) => l.feature?.group === g))]);
    const joints = new Set([...(was.joints ?? []), ...out.map((l) => l.joint).filter(Boolean)].map((j) => j.id).filter((id) => !joint(now, id) && !still.some((l) => l.joint?.id === id)));
    const names = [...Object.keys(was.params), ...out.map((l) => l.param).filter((n) => typeof n === 'string')].filter((n) => !size(now, n) && !still.some((l) => l.param === n));
    const params = Object.fromEntries(names.map((n) => [n, true]));
    const steps = new Set([...was.features, ...out.map((l) => l.feature).filter(Boolean)].map((f) => f.id).filter((id) => !step(now, id) && !still.some((l) => l.feature?.id === id)));
    for (const line of still) {
      const late = thing(line);
      if (!late) continue;
      const moved = [late.joints ?? [], [late.moves ?? []].flat().flatMap((m) => m?.together ?? [m]).map((m) => m?.joint)].flat();
      if (groupsIn(late).some((g) => groups.has(g)) || moved.some((id) => joints.has(id)) || steps.has(late.outside) || paramsUsed(late, { params }).size) dropped.add(line);
    }
  }
  const uses = (line, name) => Boolean(thing(line)) && paramsUsed(thing(line), { params: { [name]: true } }).has(name);
  const needless = new Set(lines.map((l) => l.param).filter((n) => typeof n === 'string' && !size(now, n) && [...dropped].some((l) => uses(l, n)) && !kept().some((l) => uses(l, n))));
  for (const line of kept()) {
    const asked = typeof line.ask === 'string' && Array.isArray(line.params) && line.params.length > 0 && line.params.every((n) => needless.has(n));
    if (needless.has(line.param) || asked) dropped.add(line);
  }
  return { wanted: kept(), overtaken: dropped.size > own };
}

export const stillWanted = (lines, was, now) => sortLate(lines, was, now).wanted;

// The ids of the steps in `was` that are gone from `now` or are made another way there. Hiding one, or another order of its fields, is no change.
export function stepsRedone(was, now) {
  const sorted = (key, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);
  const content = (f) => f && JSON.stringify({ ...f, off: undefined }, sorted);
  return was.features.filter((f) => content(f) !== content(now.features.find((other) => other.id === f.id))).map((f) => f.id);
}

// Whether any of the steps and joints in `ids` is new since `was` or is made another way. Another name for it, or how far a joint is turned, is no change.
export function remade(was, now, ids) {
  const bare = (list = []) => ({ features: list.map((v) => ({ ...asWritten(v), label: undefined, now: undefined })) });
  return ['features', 'joints'].some((key) => stepsRedone(bare(now[key]), bare(was[key])).some((id) => ids.has(id))); // a step and a joint may have the same id
}

// A step without its sizes: what kind of thing it is, in which piece, with what outline. Where it stands is a size too, as
// a lid goes up with its box, but how many places or points it has is not, nor are directions, counts and angles.
function builtAs({ label, op = 'add', group = '', at = [0, 0, 0], ...step }) {
  const bare = (v) => {
    if (Array.isArray(v)) return v.map(bare);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, PLAIN_KEYS.includes(k) || NOT_LENGTHS.includes(k) || namesOther(k, x) ? x : bare(x)]));
    return typeof v === 'number' || (typeof v === 'string' && !PLAIN_VALUES.includes(v)) ? 'size' : v;
  };
  return bare({ ...step, op, group, at });
}

// Whether words have made something else of a rough sketch, so that a late answer that was to fill it in no longer fits:
// more than half of its steps are gone or built in another way. Other sizes are no other way, nor is a wall for what was
// solid. `byWords` has the ids of the steps that answers to words have redone, and `apart` those that do not count, such
// as the stand-ins of quick answers.
export function redesigned(sketch, now, byWords, apart = new Set()) {
  const steps = sketch.features.filter((f) => !apart.has(f.id));
  const solid = new Set(steps.filter((f) => !f.hollow).map((f) => f.id));
  const made = now.features.map((f) => builtAs(solid.has(f.id) ? { ...f, hollow: undefined } : f));
  const redone = stepsRedone({ features: steps.map(builtAs) }, { features: made }).filter((id) => byWords.has(id));
  return redone.length > steps.length / 2;
}

// The new sizes among the late lines that none of them uses so far. What needs them may still come, or be dropped.
export function unusedSizes(lines, now) {
  const isNew = (line) => typeof line.param === 'string' && !Object.hasOwn(now.params, line.param);
  return lines.filter((line) => isNew(line) && !lines.some((l) => paramsUsed(l.feature ?? l.joint ?? l.tie ?? {}, { params: { [line.param]: true } }).size));
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The part as it is `now` without what one answer changed, given the part from just `before` and just
// `after` that answer. Only what still is as the answer left it goes back. Null when that cannot be done
// cleanly: something would lose a size, joint or group it uses, or a joint they have turned would go.
export function withoutChange(now, before, after) {
  const { part, turned } = leaveOut(now, before, after);
  if (turned || !holdsTogether(part, now, { ...before.params, ...after.params, ...now.params })) return null;
  fitLimits(part);
  fitMotion(part);
  return part;
}

// The same to hold lines against, not to show: also when something in it has lost what it uses.
export const changedByOthers = (now, before, after) => leaveOut(now, before, after).part;

function leaveOut(now, before, after) {
  const part = clone(now);
  for (const name of new Set([...Object.keys(before.params), ...Object.keys(after.params)])) {
    const [was, made] = [before.params[name], after.params[name]];
    if (same(was, made) || !same(now.params[name], made)) continue;
    if (was) part.params[name] = clone(was);
    else delete part.params[name];
  }
  const still = ({ now: _, ...joint }) => asWritten(joint); // how far it is turned is not part of what it is, nor where ends that follow a size are
  let turned = false;
  for (const key of ['features', 'joints', 'ties']) {
    const find = (from, id) => from[key]?.find((v) => v.id === id);
    const list = part[key] ?? [];
    const ids = new Set([...(before[key] ?? []), ...(after[key] ?? [])].map((v) => v.id)); // those from before in their order, so each finds its place
    for (const id of ids) {
      const [was, made, is] = [find(before, id), find(after, id), find(now, id)];
      if (same(was, made)) continue;
      const moved = key === 'joints' && made && is && is.now !== made.now;
      if (!same(is, made) && !(key === 'joints' && made && is && same(still(is), still(made)))) continue;
      if (moved && !was) turned = true;
      const back = was && clone(was);
      if (moved && back) back.now = Math.min(Math.max(is.now, back.min), back.max);
      const at = list.findIndex((v) => v.id === id);
      if (at >= 0) list.splice(at, 1, ...(back ? [back] : []));
      else if (back) {
        const earlier = before[key].slice(0, before[key].findIndex((v) => v.id === id)).map((v) => v.id);
        list.splice(list.findLastIndex((v) => earlier.includes(v.id)) + 1, 0, back);
      }
    }
    if (list.length || part[key]) part[key] = list;
  }
  if (!part.ties?.length) delete part.ties;
  if (!same(before.motion, after.motion) && same(now.motion, after.motion)) {
    if (before.motion) part.motion = clone(before.motion);
    else delete part.motion;
  }
  part.notes = part.notes.filter((n) => before.notes.includes(n) || !after.notes.includes(n));
  if (before.name !== after.name && now.name === after.name && !now.named) part.name = before.name;
  return { part, turned };
}

// An undo step `part` with what a `line` of an earlier answer has made of the model since, which was `was` before it and is `now` after.
// What the line names becomes as it says, and all else only where the step has it as it was. With `mends` that holds for what it
// names too, as that may be of a later answer. The step as it is when that cannot be done cleanly.
export function withLater(part, was, now, line = {}, mends = false) {
  const from = clone(was);
  const take = (key, id) => {
    if (Object.hasOwn(part[key], id)) from[key][id] = part[key][id];
    else delete from[key][id];
  };
  for (const name of paramsUsed(line.feature ?? line.joint ?? line.tie ?? {}, now)) if (!Object.hasOwn(part.params, name)) take('params', name);
  if (!mends) {
    const size = line.param ?? line.remove;
    if (typeof size === 'string') take('params', size);
    for (const [key, id] of [['features', line.feature?.id ?? line.remove], ['joints', line.joint?.id ?? line.remove], ['ties', line.tie?.id ?? line.remove]]) {
      if (id) from[key] = [...(from[key] ?? []).filter((v) => v.id !== id), ...(part[key] ?? []).filter((v) => v.id === id)];
    }
  }
  const next = withoutChange(part, now, from);
  if (!next) return part;
  const used = paramsUsed([next.features, next.joints ?? [], next.ties ?? []], next);
  for (const name of Object.keys(next.params)) if (!Object.hasOwn(part.params, name) && !used.has(name)) delete next.params[name]; // it comes along with what uses it
  return next;
}

// Whether all that is named in the part is there. `params` has every size there was, and `now` is the part it was made from.
function holdsTogether(part, now, params) {
  const joints = part.joints ?? [];
  const isJoint = (id) => joints.some((j) => j.id === id);
  const hasGroup = (from, group) => from.features.some((f) => f.group === group);
  const isStep = (from, id) => from.features.some((f) => f.id === id);
  const moves = part.motion?.moves.flatMap((m) => m.together ?? [m]) ?? [];
  return [...part.features, ...joints, ...(part.ties ?? [])].every((v) => [...paramsUsed(v, { params })].every((name) => Object.hasOwn(part.params, name))) &&
    part.features.every((f) => f.type !== 'copy' || hasGroup(part, f.of) || !hasGroup(now, f.of)) &&
    part.features.every((f) => !f.tie || part.ties?.some((t) => t.id === f.tie) || !now.ties?.some((t) => t.id === f.tie)) &&
    part.features.every((f) => !f.outside || isStep(part, f.outside) || !isStep(now, f.outside)) &&
    new Set(joints.map((j) => j.group)).size === joints.length &&
    (part.ties ?? []).every((t) => (t.joints ? t.joints.every(isJoint) : t.groups.some((g) => hasJoint(joints, g)))) &&
    moves.every((m) => isJoint(m.joint));
}

// The names of what was added, removed or changed between two versions of a part, with
// `motions` only when one of the two has one.
export function changedNames(a, b) {
  const differing = (x, y, name) => [...new Set([...Object.keys(x), ...Object.keys(y)])]
    .filter((id) => JSON.stringify(x[id]) !== JSON.stringify(y[id])).map(name);
  const byId = (list = []) => Object.fromEntries(list.map((v) => [v.id, v]));
  return {
    steps: differing(byId(a.features), byId(b.features), (id) => id),
    joints: differing(byId(a.joints?.map(asWritten)), byId(b.joints?.map(asWritten)), (id) => id),
    ties: differing(byId(a.ties), byId(b.ties), (id) => id),
    ...((a.motion ?? b.motion) && { motions: differing(byId([a.motion ?? []].flat()), byId([b.motion ?? []].flat()), (id) => id) }),
    sizes: differing(a.params, b.params, (id) => (b.params[id] ?? a.params[id]).label ?? id),
  };
}

const spaced = (name) => name.replaceAll('_', ' ');

// What differs between two versions of a part and has a name in the lists: `named` has each step, joint and size with its name and
// what it `was` and `is`, and `moved` the pieces of which only a joint stands elsewhere.
function namedChanges(before, after) {
  const { steps, joints } = changedNames(before, after);
  const both = (key, id) => [before, after].map((part) => part[key]?.find((v) => v.id === id));
  const onlyMoved = ([was, is]) => was && is && same(asWritten({ ...is, now: 0 }), asWritten({ ...was, now: 0 }));
  const pairs = joints.map((id) => both('joints', id));
  const sizes = Object.keys({ ...before.params, ...after.params }).map((id) => [id, before.params[id], after.params[id]]).filter(([, was, is]) => !same(was, is));
  return {
    named: [
      ...steps.map((id) => both('features', id)).map(([was, is]) => ({ name: (is ?? was).label ?? spaced((is ?? was).id), was, is })),
      ...pairs.filter((pair) => !onlyMoved(pair)).map(([was, is]) => ({ name: spaced((is ?? was).id), was, is })),
      ...sizes.map(([id, was, is]) => ({ name: spaced((is ?? was).label ?? id), was, is, size: true })),
    ],
    moved: pairs.filter(onlyMoved).map(([, is]) => spaced(is.group)),
  };
}

// The one size that all of `named` is about, with how it reads before and after in the unit they picked, if any. Null when there is more, or it reads the same.
function oneSizeChanged(named, unit) {
  const sizes = named.filter(({ size }) => size);
  if (sizes.length !== 1 || named.some(({ name }) => name !== sizes[0].name)) return null;
  const [{ name, ...size }] = sizes;
  const [was, is] = [size.was, size.is].map((p) => p && shownSize(p, unit)).map((p) => p && formatSize(p.value, p.unit));
  return is && is !== was ? { name: `${name[0].toUpperCase()}${name.slice(1)}`, was, is } : null;
}

const firstNames = (names, most) => (names.length > most ? `${names.slice(0, most).join(', ')} and ${names.length - most} more` : names.join(', '));

// What one Undo did, or with `again` one Redo, given the part from before and after it: "Wall thickness is back to 3 mm.",
// "The lid is back where it was." or "Took back: lid, hinge and 6 more.", with sizes in the unit they picked, if any.
// Null when nothing that differs has a name in the lists.
export function takenBackSaid(before, after, unit, again = false) {
  const { named, moved } = namedChanges(before, after);
  if (!named.length) {
    if (!moved.length) return null;
    const [which, are, have, they] = moved.length > 1 ? ['pieces', 'are', 'have', 'they were'] : [moved[0], 'is', 'has', 'it was'];
    return again ? `The ${which} ${have} moved again.` : `The ${which} ${are} back where ${they}.`;
  }
  const size = oneSizeChanged(named, unit);
  if (size) return `${size.name} is back to ${size.is}.`;
  const names = [...new Set(named.map(({ name }) => name))];
  return `${again ? 'Put' : 'Took'} back: ${firstNames(names, 2)}.`;
}

const ASKS_LAST_CHANGE = [
  "(?:(?:tell|show) me )?what (?:did you(?: just)? (?:change|do)|you(?: just)? (?:changed|did)|(?:have you|you have|you've)(?: just)? (?:changed|done))",
  "(?:(?:tell|show) me )?what(?:'s| is| has| was)?(?: just)? (?:changed|different)",
  "(?:what(?:'s| is| was)|tell me|show me) (?:the|your) (?:last|latest) change",
].map((asked) => new RegExp(`^${asked}(?: (?:to|on|in|about) (?:it|the (?:model|part)))?(?: just)?$`)); // "just now" has lost its "now"

// Whether a whole sentence in plain words asks what the last change was, as "what did you just change" and "what changed" do.
export const lastChangeAsked = (plain) => ASKS_LAST_CHANGE.some((pattern) => pattern.test(plain));

// The answer to lastChangeAsked(), given the part from before the last change and as it is: "Wall thickness went from 3 mm to 4 mm.",
// "The lid has moved." or "Added: hinge. Changed: lid, base, rim and 2 more.", with sizes in the unit they picked, if any.
// Null when nothing differs that can be told.
export function lastChangeSaid(before, after, unit) {
  const { named, moved } = namedChanges(before, after);
  if (named.length) {
    const size = oneSizeChanged(named, unit);
    if (size?.was) return `${size.name} went from ${size.was} to ${size.is}.`;
    const told = [['Added', ({ was }) => !was], ['Changed', ({ was, is }) => was && is], ['Removed', ({ is }) => !is]]
      .map(([what, fits]) => [what, [...new Set(named.filter(fits).map(({ name }) => name))]]);
    return told.filter(([, names]) => names.length).map(([what, names]) => `${what}: ${firstNames(names, 3)}.`).join(' ');
  }
  const pieces = [...new Set(moved)]; // a ball joint has several joints for one piece
  if (pieces.length) return pieces.length > 1 ? `These pieces have moved: ${firstNames(pieces, 3)}.` : `The ${pieces[0]} ${isPlural(pieces[0]) ? 'have' : 'has'} moved.`;
  if (before.name !== after.name) return `The part is now called ${after.name}.`;
  return same([before.ties ?? [], before.motion], [after.ties ?? [], after.motion]) ? null : 'The way it moves has changed.';
}

// How much is wrong with a built part: the errors, and the warnings that it does not hold
// together (loose pieces, parts through a wall, copies of a cut that miss it) or that a body
// is solid where it should be hollow (it could not be hollowed, or a spring or another piece is buried in it).
// With `every`, all warnings count.
export function faults(report, every = false) {
  const problems = report?.problems ?? [];
  return {
    errors: problems.filter((p) => p.level === 'error').length,
    warnings: problems.filter((p) => p.level === 'warning' && (every || /do not touch|sticks out|^it was left solid|lies? inside the solid of/.test(p.text))).length,
  };
}

// The pieces that a fault of whole pieces is about.
export const faultPieces = ({ overlap, loose, floating }) => overlap?.groups ?? (loose ? [loose.group] : [...floating.groups, floating.nearest]);

// Those of the `faults` of whole pieces, as the page keeps them in its report, that are told: none of their pieces is hidden.
export function faultsShown(part, faults = []) {
  const shown = new Set(part.features.filter((f) => !f.off).map((f) => f.group ?? ''));
  return faults.filter((fault) => faultPieces(fault).every((group) => shown.has(group)));
}

const ANY_PIECES = '(?:anything|something|(?:any(?: of the)?|the) (?:pieces|parts))';
const IN_IT = '(?: (?:in|on|with) (?:it|this|(?:the|this|my) (?:model|design)))?';
const EACH_OTHER = '(?: (?:each other|one another|anything))';
const ASKS_FAULTS = Object.entries({
  overlap: [
    `(?:do|does) ${ANY_PIECES} (?:collide(?: with${EACH_OTHER})?|overlap${EACH_OTHER}?|(?:run|bump|cut) into${EACH_OTHER})`,
    `(?:is|are) ${ANY_PIECES} (?:colliding(?: with${EACH_OTHER})?|overlapping${EACH_OTHER}?|(?:running|bumping|cutting) into${EACH_OTHER})`,
    'are there(?: any)? (?:collisions|overlaps|(?:colliding|overlapping) (?:pieces|parts))',
  ],
  loose: [`(?:is|are) ${ANY_PIECES} loose`, 'are there(?: any)? loose (?:pieces|parts)'],
  floating: [`(?:is|are) ${ANY_PIECES} floating(?: in the air)?`, `(?:do|does) ${ANY_PIECES} float(?: in the air)?`, 'are there(?: any)? floating (?:pieces|parts)'],
  any: ['(?:are there(?: any)?|does (?:it|the (?:model|design)) have(?: any)?) (?:problems|issues|faults)', 'is there (?:a|any) (?:problem|issue|fault)'],
}).map(([kind, ways]) => [kind, new RegExp(`^(?:${ways.join('|')})${IN_IT}$`)]);

// The kind of fault of whole pieces that a whole sentence in plain words such as "does anything collide" asks about: 'overlap', 'loose',
// 'floating', or 'any' for "are there any problems". Null for anything else.
export const faultsAsked = (plain) => ASKS_FAULTS.find(([, pattern]) => pattern.test(plain))?.[0] ?? null;

const NO_FAULTS = {
  overlap: 'No, no pieces run into each other as far as I checked.',
  loose: 'No, no piece has parts that do not touch each other as far as I checked.',
  floating: 'No, no pieces float in the air as far as I checked.',
  any: 'As far as I checked, no pieces run into each other, hang loose or float in the air.',
};
const FAULTS_TOLD = 3;

// The answer to faultsAsked(), with the sentence of each fault found. `hidden` is whether some steps are, as those are not checked.
export function faultsSaid(kind, found, { fixable = false, hidden = false } = {}) {
  const more = found.length - FAULTS_TOLD;
  return [
    ...(found.length ? found.slice(0, FAULTS_TOLD) : [NO_FAULTS[kind]]),
    ...(more > 0 ? [`And ${more} more.`] : []),
    ...(hidden && !found.length ? ['What is hidden was not checked.'] : []),
    ...(fixable ? ['Say "fix it" and Claude mends it.'] : []),
  ].join(' ');
}

// Whether the second of two kernel reports is worse than the first.
export function gotWorse(before, after, every = false) {
  const [a, b] = [faults(before, every), faults(after, every)];
  return b.errors > a.errors || b.warnings > a.warnings;
}

// Splits a growing answer into complete JSON lines. Tolerates code fences and
// an object that was pretty-printed over several lines. A line with brackets
// too many is mended; one that cannot be read goes to `onBad`, never taking the
// lines after it along.
export function lineReader(onObject, onBad = () => {}) {
  let seen = 0;
  let buf = '';
  const parse = (s) => {
    try {
      return JSON.parse(s.trim().replace(/,$/, ''));
    } catch {
      return null;
    }
  };
  const giveUp = () => {
    let t = buf.trim();
    buf = '';
    if (!t) return;
    for (let i = 0; i < 4 && /[}\]]$/.test(t); i++) {
      t = t.slice(0, -1).trimEnd();
      const mended = parse(t);
      if (mended) return onObject(mended);
    }
    onBad(t);
  };
  const line = (text) => {
    if (!buf && !text.trim().startsWith('{')) return;
    const whole = parse(buf + text);
    if (whole) {
      buf = '';
      return onObject(whole);
    }
    // A new object at the start of a line means the one before it never closed properly.
    const next = buf && text.startsWith('{') ? parse(text) : null;
    if (next) {
      giveUp();
      return onObject(next);
    }
    buf += `${text}\n`;
    if (buf.length > 20000) giveUp();
  };
  let tail = '';
  return {
    // `text` is the whole answer so far.
    push(text, done = false) {
      const lines = (tail + text.slice(seen)).split('\n');
      seen = text.length;
      tail = done ? '' : lines.pop();
      lines.forEach(line);
      if (done) giveUp();
    },
  };
}

// ---------- numbers out of speech ----------

const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES = { hundred: 100, thousand: 1000 };
const DENOM = { half: 2, halves: 2, third: 3, thirds: 3, quarter: 4, quarters: 4, fourth: 4, fourths: 4, eighth: 8, eighths: 8, sixteenth: 16, sixteenths: 16, 'thirty-second': 32, 'thirty-seconds': 32, tenth: 10, tenths: 10 };
const UNIT_WORDS = { mm: 'mm', millimeter: 'mm', millimeters: 'mm', millimetre: 'mm', millimetres: 'mm', mil: 'mm', mils: 'mm', cm: 'cm', centimeter: 'cm', centimeters: 'cm', centimetre: 'cm', centimetres: 'cm', in: 'in', inch: 'in', inches: 'in', '"': 'in', m: 'm', meter: 'm', meters: 'm', metre: 'm', metres: 'm', ft: 'ft', foot: 'ft', feet: 'ft', thou: 'thou', deg: 'deg', degree: 'deg', degrees: 'deg', '°': 'deg' };

const isMetric = (t) => Object.hasOwn(UNIT_WORDS, t ?? '') && (UNIT_WORDS[t] === 'mm' || UNIT_WORDS[t] === 'cm');

// The "one" in "one, sixty". It becomes a numeral, as without the comma it would be read as 160.
const DIGITS = Object.keys(ONES).filter((t) => ONES[t] > 0 && ONES[t] < 10);
const DIGIT_ALONE = new RegExp(`\\b(?:${DIGITS.join('|')})(?=\\s*[,;:.!?]+\\s*(?:${Object.keys(TENS).join('|')})\\b)`, 'g');

// "120 point 5", as a browser often writes a decimal: a whole number in digits, "point", and what comes after it in digits or words.
// Only spaces may stand between them, as "the length is 120, point 5 is wrong" has no decimal.
const DECIMAL_DIGIT = `(?:\\d|oh?|zero|${DIGITS.join('|')})`;
const POINT_SAID = new RegExp(`(?<![\\w.,/-])(\\d+)\\s+point\\s+(${DECIMAL_DIGIT}(?:\\s+${DECIMAL_DIGIT})*|\\d+)(?![\\w/]|[.,]\\d)`, 'g');

function words(text) {
  return text
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/(?<![\d.,])[1-9]\d{0,2}(?:,\d{3})+(?!,?\d)/g, (n) => n.replaceAll(',', ''))
    .replace(/[½¼¾⅛⅜⅝⅞]/g, (c) => ` ${{ '½': '1/2', '¼': '1/4', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' }[c]} `)
    .replace(/(\d)\s*%/g, '$1 percent ')
    .replace(/\bper cent\b/g, 'percent')
    .replace(/thirty[ -]seconds?\b/g, (m) => m.replace(' ', '-'))
    .replace(/-?\bthousandths?(?:\s+of(?:\s+an?)?)?\s+inch(?:es)?\b|-?\bthousandths\b(?!\s+of\b)/g, ' thou')
    .replace(/(\d)\s*(mm|cm|m|in|ft|thou|deg|"|°)(?=$|[\s,.])/g, '$1 $2')
    .replace(/(\d)-(\d+\/\d+)/g, '$1 $2')
    .replace(/(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(?=one|two|three|four|five|six|seven|eight|nine)/g, '$1 ')
    .replace(POINT_SAID, (_, whole, digits) => `${whole}.${digits.split(/\s+/).map((t) => digitOf(t) ?? t).join('')}`)
    .replace(DIGIT_ALONE, (digit) => ONES[digit])
    .replace(/[,;:!?]|\.(?!\d)/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

// "of an" in "three sixteenths of an inch" belongs to the unit. Returns where the unit is.
const skipOf = (w, i) => (w[i] === 'of' && (w[i + 1] === 'a' || w[i + 1] === 'an') && Object.hasOwn(UNIT_WORDS, w[i + 2] ?? '') ? i + 2 : i);

// Whether w[i] is the "eighths" of a fraction. A tenth is one only before a unit, as "a tenth hole" is the one after the ninth.
const isDenom = (w, i) => Object.hasOwn(DENOM, w[i] ?? '') && (DENOM[w[i]] !== 10 || Object.hasOwn(UNIT_WORDS, w[skipOf(w, i + 1)] ?? ''));

// Whether w[i] is a fraction said without "a" before its unit: "quarter inch", "eighth of an inch". "The third in the row" and "the third foot" have none.
function isBareFraction(w, i) {
  if (!isDenom(w, i) || w[i].endsWith('s')) return false;
  const unitAt = skipOf(w, i + 1);
  if (!Object.hasOwn(UNIT_WORDS, w[unitAt] ?? '') || w[unitAt] === 'in') return false;
  return unitAt > i + 1 || UNIT_WORDS[w[unitAt]] !== 'ft' || w[i] === 'quarter';
}

// Whether the "a foot" at w[i] is a size: "a foot long", "a foot and a half longer". "Add a foot", "make a foot wide" and
// "give it a foot 2 inches high" are about a part of the model.
const MAKES_NEW = new Set(['add', 'put', 'make']);
function isFootOfSize(w, i) {
  if (MAKES_NEW.has(w[i - 1])) return false;
  const end = w[i + 2] === 'and' ? i + readSize(['one', ...w.slice(i + 1)], 0).next : i + 2;
  return inKind(w, end) || [DESCRIBES, GROWS, SHRINKS].some((said) => Object.hasOwn(said, w[end] ?? ''));
}

// Whether the word after the "a" at w[i] is a unit, so that the two are 1 of it.
function isOneOfUnit(w, i) {
  const t = w[i + 1];
  return t === 'inch' || t === 'thou' || t === 'meter' || t === 'metre' || isMetric(t) || (t === 'foot' && isFootOfSize(w, i));
}

// The digit that a word after "point" stands for, or null. "Oh" is a zero only there and in "oh point five".
const isOh = (t) => t === 'oh' || t === 'o';
const digitOf = (t) => (isOh(t) ? 0 : Object.hasOwn(ONES, t ?? '') && ONES[t] < 10 ? ONES[t] : null);

// Whether w[i] is a "point" with digits after it. "At that point, oh, the wall" has none.
function pointAt(w, i) {
  if (w[i] !== 'point') return false;
  let j = i + 1;
  while (isOh(w[j])) j++;
  return digitOf(w[j]) !== null;
}

// Whether w[i] starts a number over a hundred said short: "one sixty", "two fifty five". "Make this one sixty" may be about "this one".
const saysHundreds = (w, i) => DIGITS.includes(w[i]) && Object.hasOwn(TENS, w[i + 1] ?? '') && !(w[i] === 'one' && /^(?:this|that)$/.test(w[i - 1]));

// "Two fifty" is 250 in these units, but may be 2.50 in inches, feet or metres.
const HUNDREDS_IN = new Set(['mm', 'cm', 'deg']);

// Reads one number starting at w[i]. Returns { value, next } or null.
function readNumber(w, i) {
  if (saysHundreds(w, i)) {
    const tens = readFullNumber(w, i + 1);
    const unit = Object.hasOwn(UNIT_WORDS, w[tens.next] ?? '') ? UNIT_WORDS[w[tens.next]] : null;
    // Not "one sixty thousand" or "three sixty fourths".
    const plain = tens.value >= TENS[w[i + 1]] && tens.value < 100;
    if (plain && (!unit || HUNDREDS_IN.has(unit))) return { value: +(ONES[w[i]] * 100 + tens.value).toFixed(6), next: tens.next };
  }
  return readFullNumber(w, i);
}

function readFullNumber(w, i) {
  const start = i;
  let value = null;
  const frac = (t) => {
    const m = /^(\d+)\/(\d+)$/.exec(t ?? '');
    return m && Number(m[2]) ? Number(m[1]) / Number(m[2]) : null;
  };
  if (frac(w[i]) !== null) return { value: frac(w[i]), next: skipOf(w, i + 1) };
  const numeral = /^\d*\.?\d+$/.test(w[i] ?? '');
  if (numeral) value = parseFloat(w[i++]);
  else if (pointAt(w, i)) value = 0;
  else if (isOh(w[i]) && pointAt(w, i + 1)) {
    value = 0;
    i++;
  } else if (w[i] === 'a' && (w[i + 1] === 'hundred' || w[i + 1] === 'thousand')) {
    value = 1;
    i++;
  } else if (Object.hasOwn(TENS, w[i] ?? '')) {
    value = TENS[w[i++]];
    if (Object.hasOwn(ONES, w[i] ?? '') && ONES[w[i]] < 10 && ONES[w[i]] > 0) value += ONES[w[i++]];
  } else if (Object.hasOwn(ONES, w[i] ?? '')) value = ONES[w[i++]];
  // "A hundred thousand" is no size of a part, so its "thousand" is left over and the sentence goes to Claude.
  const scale = Object.hasOwn(SCALES, w[i] ?? '') ? SCALES[w[i]] : null;
  if (value !== null && value < 100 && scale) {
    value = +(value * scale).toFixed(6);
    i++;
    const rest = readNumber(w, w[i] === 'and' ? i + 1 : i);
    if (rest && rest.value < scale) return { value: value + rest.value, next: rest.next };
  }
  if (value !== null && !numeral && w[i] === 'point') {
    let digits = '';
    let j = i + 1;
    while (digitOf(w[j]) !== null) digits += digitOf(w[j++]);
    if (digits) {
      value = parseFloat(`${value}.${digits}`);
      i = j;
    }
  }
  if (value === null) {
    if (w[start] === 'half') return { value: 0.5, next: w[start + 1] === 'an' || w[start + 1] === 'a' ? start + 2 : skipOf(w, start + 1) };
    if ((w[start] === 'a' || w[start] === 'an') && isDenom(w, start + 1)) return { value: 1 / DENOM[w[start + 1]], next: skipOf(w, start + 2) };
    if ((w[start] === 'an' || w[start] === 'a') && isOneOfUnit(w, start)) return { value: 1, next: start + 1 };
    if (isBareFraction(w, start)) return { value: 1 / DENOM[w[start]], next: skipOf(w, start + 1) };
    return null;
  }
  // "three eighths", then "two and three quarters", "2 1/2"
  if (isDenom(w, i)) return { value: value / DENOM[w[i]], next: skipOf(w, i + 1) };
  if (frac(w[i]) !== null) return { value: value + frac(w[i]), next: skipOf(w, i + 1) };
  if (w[i] === 'and') {
    const more = w[i + 1] === 'a' || w[i + 1] === 'an' || w[i + 1] === 'half' || frac(w[i + 1]) !== null || isDenom(w, i + 2) || isBareFraction(w, i + 1) ? readNumber(w, i + 1) : null;
    if (more && more.value < 1) return { value: value + more.value, next: more.next };
  }
  return { value, next: i };
}

// The end of a fraction said after "2 mm and", which ends before w[to], or null when it is not a part of that size:
// "half the width", "a quarter of the depth", "half a turn", "a half times", "half an inch", "0.5".
const OF_ELSE = new Set(['the', 'of', 'as', 'its', 'my', 'your', 'their', 'this', 'that', 'these', 'those', 'times', 'percent']);
function fractionEnd(w, from, to, unit) {
  const said = w.slice(from, to);
  if (!said.some((t) => Object.hasOwn(DENOM, t) || t.includes('/')) || OF_ELSE.has(w[to])) return null;
  if (Object.hasOwn(UNIT_WORDS, w[to] ?? '') && !inKind(w, to)) return UNIT_WORDS[w[to]] === unit ? to + 1 : null;
  return /^an?$/.test(said.at(-1)) ? null : to;
}

const METRIC = { m: 1000, cm: 10, mm: 1 }; // in millimetres

// Reads one size starting at w[i], with its unit when one was spoken, or null. `said` is that unit as it was spoken.
function readSize(w, i) {
  const n = readNumber(w, i);
  if (!n) return null;
  let { value, next } = n;
  if (!Object.hasOwn(UNIT_WORDS, w[next] ?? '')) return { value, unit: null, said: null, next };
  const said = UNIT_WORDS[w[next++]];
  let unit = said;
  // "A foot and a half", "a metre and a quarter", but "6 feet and a half" may be half an inch more.
  if (n.value === 1 && (said === 'ft' || said === 'm') && w[next] === 'and') {
    const part = readNumber(w, next + 1);
    const end = part && part.value < 1 ? fractionEnd(w, next + 1, part.next, said) : null;
    if (end !== null) {
      value += part.value;
      next = end;
    }
  }
  // A size is never stored in metres, feet or thousandths of an inch.
  if (said === 'm') {
    value = +(value * 100).toFixed(6);
    unit = 'cm';
  }
  if (said === 'ft') {
    value = +(value * 12).toFixed(6);
    // "6 feet 2 inches"
    const more = readNumber(w, w[next] === 'and' ? next + 1 : next);
    if (more && more.value < 12 && UNIT_WORDS[w[more.next]] === 'in') {
      value += more.value;
      next = more.next + 1;
    }
    unit = 'in';
  } else if (said === 'in' && w[next] === 'and') {
    // "an inch and a half", "2 inches and 3 eighths"
    const more = readNumber(w, next + 1);
    if (more && more.value < 1) {
      value += more.value;
      next = more.next;
      if (UNIT_WORDS[w[next]] === 'in' && !inKind(w, next)) next++;
    }
  } else if (said === 'thou') {
    value = +(value / 1000).toFixed(9);
    unit = 'in';
  } else if (Object.hasOwn(METRIC, said)) {
    // "a millimetre and a half", "2 cm and 3 quarters"
    const part = said !== 'm' && w[next] === 'and' ? readNumber(w, next + 1) : null;
    const end = part && part.value < 1 ? fractionEnd(w, next + 1, part.next, unit) : null;
    if (end !== null) return { value: value + part.value, unit, said, next: end };
    // "16 cm 5 mm", "1 metre and 20 centimetres", but "16.5 cm and 5 mm" are two sizes.
    const more = said !== 'mm' && Number.isInteger(n.value) ? readSize(w, w[next] === 'and' ? next + 1 : next) : null;
    if (more && METRIC[more.said] < METRIC[said] && more.value * METRIC[more.unit] < METRIC[said]) {
      value = +(value + (more.value * METRIC[more.unit]) / METRIC[unit]).toFixed(6);
      next = more.next;
    }
  }
  return { value, unit, said, next };
}

// Every number in a phrase, with its unit when one was spoken.
export function readSizes(text) {
  const w = words(text);
  const out = [];
  for (let i = 0; i < w.length; ) {
    const size = readSize(w, i);
    if (size) out.push({ value: size.value, unit: size.unit, from: i, to: size.next });
    i = size ? size.next : i + 1;
  }
  return { words: w, sizes: out };
}

// "3/8", "1 1/4", "one and a quarter": in halves down to 64ths, as on an inch ruler.
const workshopFraction = (said) => said.some((t) => /^\d+\/(?:2|4|8|16|32|64)$/.test(t) || (Object.hasOwn(DENOM, t) && ![3, 10].includes(DENOM[t])));

// The unit of a length `p` given as the words `said` without one, or null when that is not clear.
// Workshop fractions are mostly inches, also on a page in millimetres, so there the present size decides.
function unitUnsaid(said, value, p, fallbackUnit) {
  if (saysHundreds(said, 0) && !HUNDREDS_IN.has(fallbackUnit)) return null;
  if (fallbackUnit !== 'mm' || !workshopFraction(said)) return fallbackUnit;
  const now = toBase(p.value, p.unit);
  const timesOff = (unit) => Math.exp(Math.abs(Math.log(toBase(value, unit) / now)));
  const [mm, inch] = [timesOff('mm'), timesOff('in')];
  if (inch * CLEARLY < mm) return 'in';
  return mm * CLEARLY < inch ? 'mm' : null;
}
const CLEARLY = 3; // times nearer to the present size than the other unit

// Typed feet and inches in words: "2'" is "2 ft", and "6' 2" is "6 ft 2 in", also with the curly and prime marks.
// Only for what was typed, as an apostrophe in speech is no foot mark.
const feetAndInches = (typed) => typed
  .replace(/[‘’′]/g, "'")
  .replace(/[“”″]/g, '"')
  .replace(/^([\d\s.,/½¼¾⅛⅜⅝⅞-]+)'\s*([\d\s.,/½¼¾⅛⅜⅝⅞-]*)("?)$/, (_, feet, inches, mark) => `${feet} ft ${inches}${inches || mark ? ' in' : ''}`);

// What was typed into a size box, or null unless all of it was understood.
// Where only one distance can be meant, a single comma may be the decimal one: "3,5".
// With `size`, the size in the box, and `shownIn`, the unit it is shown in, the unit is always given.
export function typedSize(text, { decimalComma = false, size = null, shownIn = null } = {}) {
  let t = text.trim();
  if (decimalComma) t = t.replace(/(?<![\d.,])(0,\d+|\d+,\d{1,2})(?![\d.,])/, (n) => n.replace(',', '.'));
  if (t.startsWith('-')) return Number.isFinite(Number(t)) ? { value: Number(t), unit: shownIn } : null;
  const { words: w, sizes } = readSizes(feetAndInches(t));
  if (sizes.length !== 1 || sizes[0].from > 0 || sizes[0].to < w.length) return null;
  const { value, unit } = sizes[0];
  if (unit || !size) return { value, unit };
  const meant = unitUnsaid(w, value, size, shownIn);
  return meant === null ? null : { value, unit: meant };
}

// Where what was typed beside the slider of joint `j` puts it, between its ends, or null unless all of it was understood.
// An angle for a hinge. For a slide a length, in `unit` when none was typed.
export function typedPlace(text, j, unit) {
  const to = typedAnywhere(text, j, unit);
  return to === null ? null : between(to, j);
}

// The same before its ends hold it.
function typedAnywhere(text, j, unit) {
  const [, minus, rest] = /^\s*([-−]?)\s*(.*)$/.exec(text);
  const read = /^[-−]/.test(rest) ? null : typedSize(rest, { decimalComma: true });
  if (!read) return null;
  const given = read.unit ?? (j.type === 'slide' ? unit : 'deg');
  if (isLength({ unit: given }) !== (j.type === 'slide')) return null;
  return +toBase(minus ? -read.value : read.value, given).toFixed(4);
}

// What to say about what was typed beside the slider of joint `j` when it was not taken as it is, or '' when it was, or when nothing was typed.
// `j` is the joint where it stands since. When something else stopped it before its end, that is told elsewhere. `canFollow` is as in stoppedShort().
export function typedPlaceHint(text, j, part, unit, canFollow = () => true) {
  if (!text.trim()) return '';
  const slides = j.type === 'slide';
  const to = typedAnywhere(text, j, unit);
  if (to === null) return slides ? `Type a distance, such as ${formatSize(unit === 'mm' ? 20 : 2, unit)}.` : 'Type an angle, such as 45.';
  const end = between(to, j);
  if (Math.abs(to - end) <= SAME_END || Math.abs(j.now - end) > SAME_END) return '';
  const words = canFollow(j, to) ? sayToRaise(j, to, { lets: true }, part, unit) : null;
  return `It stops at ${slides ? inUnit(end, unit) : `${+end.toFixed(1)}°`}.${words ? ` To let it go further, say "${words}".` : ''}`;
}

const FILLER = new Set('the a an is are its it it\'s this that make set change to at be should now so ok okay um uh and of actually about exactly equals equal measures measure measured measuring reads just please let\'s'.split(' '));

// "Is the width 40", "okay, so should the wall be 5". Other question words are no filler, so they go to Claude anyway.
// "Should be 40" is no question.
const QUESTION = /^(?:(?:okay|ok|so|um|uh|and|now|actually|just|please) )*(?:is|are|should(?! be)) /;

// What people say around a number they read off a ruler: "no, I think it's just over 160 from end to end".
// These count only in the answer to a question for one size. "No" must come first, as "it's no 160" denies it.
const REPLY = /^(?:(?:okay|ok|so|um|uh|and|now|actually|please|no|yeah|yes) )+/;
const ROUGHLY = 'roughly|approximately';
const TENTATIVE = "i think|i guess|i'd say|maybe|probably";
const UNSURE = `${TENTATIVE}|${ROUGHLY}`;
const AROUND = '(?:somewhere )?(?:around|about|close to|closer to|more like)';
const ROUGH = `(?:${UNSURE}|(?:somewhere )?(?:about|around)|like)`;
// Before the number of a sentence where # is a number and % a percentage: "by about 5 mm", "maybe by 5 mm", "like twice as big".
const ROUGH_WAY = new RegExp(`(?: ${ROUGH})+(?= (?:by )?[#%])`, 'g');
const HEDGES = new RegExp(`(?<=^| )(?:${UNSURE}|looks like|comes to|just over|just under|nearly|almost|${AROUND}) `, 'g');
const TOOL = '(?:the|my) (?:ruler|tape measure|tape|callipers?|calipers?)';
const SPAN = new RegExp(`(?: (?:(?:from )?(?:end to end|edge to edge)|across|in total|or so|on ${TOOL}|${UNSURE}))+$`);
// "That's", "this one is", "it says", "the ruler says", "I'm reading", "I measured".
const SHOWS = '(?:says?|reads?|shows?|gives?)';
const POINTED = `(?:'s| is|(?: would|'d| will|'ll| should) be| measures| ${SHOWS})`;
const READING = new RegExp(`^(?:(?:(?:this|that|it)${POINTED}|${TOOL} ${SHOWS}|according to ${TOOL}|(?:i|we)(?:(?:'m|'re| am| are) (?:getting|reading|seeing|measuring)|(?:'ve| have)?(?: just)? (?:got|measured)| (?:get|read|see|measure))) )+`);
const THIS_ONE = new RegExp(`(?<=(?:^| )(?:this|that)) one(?=${POINTED} )`); // its "one" is no number

// "Half", "two thirds", but not "two and a half" or "3/8".
const onlyFraction = (said) => said.some((t) => Object.hasOwn(DENOM, t)) && !said.includes('and');

// Whether a fraction without a unit is one of the present size: "a third longer", "reduce it by half". An eighth is mostly
// one of an inch, and so may "a quarter longer" be on a page in inches. "By half a" was cut off before its unit.
const SHARES = new Set([2, 3, 4]);
function isShare(said, fallbackUnit) {
  if (!onlyFraction(said) || !said.every((t) => !Object.hasOwn(DENOM, t) || SHARES.has(DENOM[t])) || /^an?$/.test(said.at(-1))) return false;
  return fallbackUnit !== 'in' || said.join(' ') === 'half' || !workshopFraction(said);
}

// Label words that people leave out when they speak.
const GENERAL = new Set(['overall', 'total', 'thickness', 'diameter']);

// The kind of size that a word after the number stands for: "4 mm thick".
const DESCRIBES = { thick: 'thickness', wide: 'width', high: 'height', tall: 'height', long: 'length', deep: 'depth', across: 'diameter' };

// "8 mm in diameter" gives the kind itself. Whether that starts at w[i].
const KINDS = new Set([...Object.values(DESCRIBES), 'radius']);
const inKind = (w, i) => w[i] === 'in' && KINDS.has(w[i + 1]);

// The kind of size said right after the number, which ends before w[to], or null when more is said after it.
function kindSaid(w, to) {
  const at = inKind(w, to) ? to + 1 : to;
  const kind = at > to ? w[at] : Object.hasOwn(DESCRIBES, w[to] ?? '') ? DESCRIBES[w[to]] : null;
  return kind && w.slice(at + 1).every((t) => FILLER.has(t)) ? kind : null;
}

// The kinds of size that a word for a change fits, and which way it goes. Bigger and smaller fit any size.
const GROWS = { longer: ['length'], wider: ['width', 'diameter'], higher: ['height'], taller: ['height'], thicker: ['thickness'], deeper: ['depth'], bigger: [], larger: [], more: [] };
const SHRINKS = { shorter: ['length', 'height'], narrower: ['width', 'diameter'], lower: ['height'], thinner: ['thickness'], shallower: ['depth'], smaller: [], less: [] };
const TOO_LITTLE = { short: SHRINKS.shorter, narrow: SHRINKS.narrower, low: SHRINKS.lower, thin: SHRINKS.thinner, shallow: SHRINKS.shallower, small: [] };
const TOO_MUCH = { long: GROWS.longer, wide: GROWS.wider, high: GROWS.higher, tall: GROWS.taller, thick: GROWS.thicker, deep: GROWS.deeper, big: [], large: [] };
// "Less wide" is narrower. "Less long" is about the length only, while "shorter" may be about the height.
for (const [word, kinds] of Object.entries(TOO_MUCH)) if (kinds.length) SHRINKS[`less ${word}`] = kinds;
const INCREASE = { increase: [], extend: [], raise: GROWS.higher, lengthen: GROWS.longer, stretch: GROWS.longer, widen: GROWS.wider };
const REDUCE = { reduce: [], decrease: [], cut: [], trim: [], drop: [], shave: [], lower: SHRINKS.lower, shorten: SHRINKS.shorter, narrow: SHRINKS.narrower };
const OF_WHOLE = { shorten: ['length'] }; // "shorten it" is about the length, "shorten the post" may be about its height
// With these the general words of a label may be left out: "increase the wall by 1 mm". "Extend the wall" or "cut the wall" may be about another size.
const PLAIN_CHANGES = new Set(['increase', 'reduce', 'decrease']);
const MOVES = new Set(['raise', 'lower']); // "lower the shelf by 5 mm" may move it, so the height must be named

// The sentences that change a size by an amount, or to a new size in that direction, which is the # in them.
const GROWS_BY = { ...GROWS, steeper: [] }; // only by degrees, see changedBy()
const BY_AMOUNT = [
  [/^(?:make )?(?<piece>.+?)(?: should be)? # (?<word>(?:less )?\w+)$/, GROWS_BY, SHRINKS], // "make the length 10 mm longer", "5 mm less wide"
  [/^(?:make )?(?<piece>.+?)(?: should be)? (?<word>(?:less )?\w+) by #$/, GROWS_BY, SHRINKS], // "make the wall thicker by 1 mm"
  [/^(?<piece>.+)(?: is| are|'s) # too (?<word>\w+)$/, TOO_LITTLE, TOO_MUCH], // "it's 10 mm too long"
  [/^(?<piece>.+)(?: is| are|'s) too (?<word>\w+) by #$/, TOO_LITTLE, TOO_MUCH], // "it's too long by 10 mm"
  [/^(?<adds>add) # to (?<piece>.+)$/, { undefined: [] }, {}],
  [/^(?:take|trim|(?<cuts>remove|cut|shave)) # (?:off|from) (?<piece>.+)$/, {}, { undefined: [] }],
  [/^(?<signed>.+) (?<word>plus|minus) #$/, { plus: [] }, { minus: [] }], // "the height minus 5"
  [/^(?<word>plus|minus) # on (?<signed>.+)$/, { plus: [] }, { minus: [] }], // "plus 5 mm on the height"
  [/^(?<verb>(?<word>\w+))(?: down)? (?<piece>.+?)(?: down)? (?<how>by|to) #$/, {}, REDUCE], // "reduce the width by 5 mm", "drop the width to 40 mm"
  [/^(?<verb>(?<word>\w+)) (?<piece>.+?) (?<how>by|to) #$/, INCREASE, {}],
  [/^(?<brings>(?<verb>bring|bump|take)) (?<piece>.+?) (?<word>up|down) (?<how>by|to) #$/, { up: [] }, { down: [] }], // "bring the length down to 150 mm", "bump the height up to 60"
  [/^(?<brings>(?<verb>bring|bump|take)) (?<word>up|down) (?<piece>.+?) (?<how>by|to) #$/, { up: [] }, { down: [] }],
  [/^(?<brings>(?<verb>take)) (?<piece>.+?) (?<how>to) #$/, {}, { undefined: [] }], // "take the length to 150 mm"
];

// The polite and the corrective ways to say it: "can you make the wall 3 mm", "no, the wall needs to be 3 mm".
// "Can you" and "no" count only before a sentence that gives a size, as "no wall" denies one.
const VERB = `(?:round(?= the )|make|set|change|bring|bump|add|take|remove|scale|enlarge|shrink|double|triple|halve|swap|switch|${[...Object.keys(INCREASE), ...Object.keys(REDUCE)].join('|')}) `;
const POLITE = 'okay|ok|so|um|uh|and|now|actually|just|please';
const LEAD = new RegExp(`^(?:(?:${POLITE}) )+`);
// "Sorry", "no wait", "oh wait, I mean" ahead of a sentence. "No" counts only before one of these, as in "no holes" it matters.
// The point in "I mean .5 inch" is part of the number.
const GAP = '(?:[\\s,!]|\\.(?!\\d))+';
const CORRECTING_START = new RegExp(`^\\s*(?:(?:(?:${POLITE}|no|oh)${GAP})*(?:sorry|wait|i mean)${GAP})+`, 'i');
// What people say to what they see, or to go on, ahead of the next change: "yeah", "alright then", "great, now". Some of these
// words may also begin a name, as in "right wall 3 mm", "next hole 5 mm" or "perfect circle 5 mm", so they count only before
// "the", a request or a verb. A verb that may be a thing too, as in "right cut 5 mm", needs a word such as "the" behind it.
const THE_CHANGE = `(?:(?:(?:${POLITE})${GAP})*(?:the|make|change|add|take|remove|${VERB}(?:the|its?|this|that|up|down)|(?:can|could|would) you|(?:can|could) we|i want|i['’]d like|i would like)\\b)`;
const REACTION = `(?:yeah|yes|yep|yup|alright|all right|then|hey)${GAP}|(?:right|next|great|perfect|cool|nice|good)${GAP}(?=(?:(?:yeah|yes|alright|then|right|next)${GAP})*${THE_CHANGE})`;
const REACTING_START = new RegExp(`^\\s*(?:(?:(?:${POLITE})${GAP})*(?:${REACTION}))+`, 'i');
const SPACES = '(?:move|put) the .+ (?:apart|together|from the (?:.+ )?edges?)(?= |$)'; // "move the holes 5 mm to the left" is no size
const REQUEST = new RegExp(`^(?:(?:(?:can|could|would) you|(?:can|could) we) (?:(?:just|please|now) )*(?=${VERB}|space |${SPACES})|i(?: want|'d like| would like| need) (?:(?:you )?to (?:(?:just|please|now) )*(?=${VERB}|space |${SPACES})|(?!to |you )))`);
const STATEMENT = new RegExp(`^(?:${VERB}|space the |${SPACES}|it's |(?:the|its?|this|that) (?:.+ )?(?:is|are|should be) )`);
const SHOULD_BE = /(?<=^| )(?:(?:(?:needs?|has|have) )?to|must) be(?= |$)/g;
const SUPPOSED = /(?: is| are|'s|'re) supposed to be(?= |$)/g;
// "The hole has a radius of 4 mm" is "the hole radius is 4 mm". "Make a knob that has a radius of 4 mm" asks for a new one.
// So is "the hole has a 4 mm radius".
const HAS = '^((?:(?:okay|ok|so|um|uh|and|now|actually|no) )*(?:the|it|this|that)(?: .+?)?) (?:has|have)';
const HAS_KIND = new RegExp(`${HAS} an? (${[...KINDS].join('|')}) of `);
const HAS_SIZE = new RegExp(`${HAS} (an? .+?) (${[...KINDS].join('|')})(?= |$)`);

// "The hole has an 8 mm diameter" as "the hole diameter is 8 mm", when only a size stands before the kind.
// In "an 8 in diameter" the "in" may not be inches.
function kindFirst(sentence) {
  return sentence.replace(HAS_KIND, '$1 $2 is ').replace(HAS_SIZE, (all, thing, before, kind) => {
    const { words: w, sizes } = readSizes(before);
    if (sizes.length !== 1 || sizes[0].from > 1 || sizes[0].to < w.length || w.at(-1) === 'in') return all;
    return `${thing} ${kind} is ${w.slice(sizes[0].from).join(' ')}`;
  });
}

// "Make a 5 mm hole" or "the 5 mm hole": the size comes before the name, so it may be about another hole.
function sizeFirst(said) {
  const w = said.replace(/^(?:make|set|change) /, '').split(' ');
  return w[0] === 'a' || w[0] === 'an' || !!readNumber(w, w[0] === 'the' ? 1 : 0);
}

// Such a start of a sentence, or '' when there is none. Before a bare number it stays, as "yeah, 45" gives no full size change.
function reactingStart(text) {
  const start = REACTING_START.exec(text)?.[0] ?? '';
  return readNumber(words(text.slice(start.length)), 0) ? '' : start;
}

// The sentence without the words of a request or a correction, or as it was when it may mean something else.
function asStatement(text) {
  const heard = words(text).join(' ').replace(SUPPOSED, ' should be').replace(SHOULD_BE, 'should be');
  const said = text.includes('?') ? heard : kindFirst(heard);
  const start = said.replace(LEAD, '');
  const yes = start.replace(/^(?:no )+/, '').replace(LEAD, '');
  const bare = yes.replace(REQUEST, '');
  const asks = bare !== yes;
  const denied = start.startsWith('no ');
  const understood = asks || (denied && STATEMENT.test(yes));
  return (understood && !sizeFirst(bare) ? bare : said) + (text.includes('?') ? ' ?' : '');
}

// "Length = 160 mm" and "length=160" as "length equals 160". Not "length != 160" or "length = -5".
const EQUALS_SIGN = /(?<=\p{L}\s*)=(?!\s*[=-])/gu;
const equalsAsWord = (text) => (text.includes('?') ? text : text.replace(EQUALS_SIGN, ' equals '));

// "The length is roughly 165", "I think the length is 165" and "the length is 165 or so" as "the length is about 165" or
// "the length is 165". The commas stay, as they tell the sizes apart. "Almost" and "at least" stay too, as they do not
// give the size itself. So does a question, and "maybe" or "I think" before a command, which only suggests it:
// "maybe make the wall 3 mm", "I think a 5 mm hole". Nor is an amount clear with these: "I think it's 10 mm too long".
// "More like 10 mm longer" stays as well, as it may correct the change before it.
const anyCase = (choices) => new RegExp(`\\b(?:${choices.replaceAll("'", "['’]")})\\b`, 'gi');
const [ROUGHLY_SAID, AROUND_SAID, TENTATIVE_SAID, OR_SO] = [ROUGHLY, AROUND, TENTATIVE, 'or so'].map(anyCase);
const SUGGESTS = new RegExp(`^(?:${VERB}|${SPACES}|(?:an?|go|use|give|with|let's|can|could|would) )`);
// "The wall is, like, 3 mm". In "I'd like 3 mm walls" it is a wish, and "it looks like 3 mm" tells what is seen.
const LIKE_SAID = /(?<!(?:\b(?:more|would|i|we|you|they|looks?|looking|seems?|feels?|sounds?)|['’]d)[\s,]+)\blike\b/gi;
const CHOOSES = /\b(?:go with|use|try|(?:want|would like|['’]d like)\b.* for)\b/i;
const UNSURE_AMOUNT = /^(?:i|probably|more|closer|somewhere (?:more|closer))\b/i;
function withoutDoubt(text) {
  if (text.includes('?')) return text;
  let suggests = false;
  let drops = false;
  const drop = () => {
    drops = true;
    return '';
  };
  const plain = text
    .replace(TENTATIVE_SAID, (said, at) => {
      const next = words(text.slice(at + said.length));
      if (readNumber(next, 0)) return UNSURE_AMOUNT.test(said) && startsAmount(next) ? said : 'about';
      suggests ||= SUGGESTS.test(next.join(' ').replace(LEAD, ''));
      return drop();
    })
    .replace(OR_SO, drop)
    .replace(ROUGHLY_SAID, 'about')
    .replace(AROUND_SAID, (said, at, all) => {
      const next = words(all.slice(at + said.length));
      return readNumber(next, 0) && !(UNSURE_AMOUNT.test(said) && startsAmount(next)) ? 'about' : said;
    })
    .replace(LIKE_SAID, (said, at, all) => {
      const next = words(all.slice(at + said.length));
      return readNumber(next, next[0] === 'about' ? 1 : 0) ? 'about' : said;
    });
  if (suggests || (CHOOSES.test(text) && text.search(TENTATIVE_SAID) >= 0)) return text;
  return drops && words(plain).some((t, i, w) => t !== 'by' && (BY_SOME.has(t) || (BY_VERB.has(t) && w[i - 1] !== 'the'))) ? text : plain;
}

// Whether these words start with an amount to change a size by: "10 mm longer", "10 percent wider", "5 mm off the length".
function startsAmount(w) {
  const next = w[readSize(w, 0)?.next];
  return ['percent', 'times', 'as', 'too', 'off', 'to'].includes(next) || Object.hasOwn(GROWS_BY, next ?? '') || Object.hasOwn(SHRINKS, next ?? '');
}

// "Make it about # taller" as "make it # taller", where # is the amount of a change. In "more like #" the word stays.
const ROUGH_AMOUNT = new RegExp(`(?<=^| )(?:(?:${ROUGHLY}|about|around|maybe|(?<!more )like) )+(?=#)`);
const withoutRough = (sentence) => sentence.replace(ROUGH_AMOUNT, '');

// "The wall's 3 mm" as "the wall is 3 mm", as speech recognition writes "is" when it is said quickly. In "the wall's thickness",
// "the lid's 4 mm hole" and "the lid's 2 screws" a noun follows, so there it stays. "It's" and the like have readings of their own.
const SHORT_IS = /(?<![\p{L}\p{N}'’-])(?!(?:it|that|this|one|there|here|let|what|which|who|where|when|how)['’])([\p{L}\p{N}-]+)['’]s(?=\s)/giu;
const BEFORE_SIZE = new RegExp(`^(?:(?:now|just|actually|exactly|like|${UNSURE}|${AROUND}) )+`);
const AFTER_SIZE = new Set([...FILLER, 'or', 'by', 'x', 'but', 'not', 'from', 'apart', 'too', 'for', 'then', 'instead', 'again', 'i', 'maybe', 'probably', 'roughly', 'approximately']);
function withFullIs(text) {
  return text.replace(SHORT_IS, (said, name, at) => {
    const [clause] = text.slice(at + said.length).split(/[;:!?]|[.,](?!\d)/);
    return isSizeAlone(words(words(clause).join(' ').replace(BEFORE_SIZE, '')), 0) ? `${name} is` : said;
  });
}

// Whether a size starts at w[i] that no noun follows. In "4 mm and 5 mm holes" the noun may be about both.
function isSizeAlone(w, i) {
  const size = readSize(w, i);
  if (!size) return false;
  const kindAt = inKind(w, size.next) ? size.next + 1 : size.next;
  const end = kindAt > size.next || Object.hasOwn(DESCRIBES, w[kindAt] ?? '') ? kindAt + 1 : kindAt;
  const more = /^(?:and|or|by|x)$/.test(w[end]) ? end + 1 : end;
  if (readNumber(w, more)) return isSizeAlone(w, more);
  return end >= w.length || AFTER_SIZE.has(w[end]);
}

// The clear ways to choose a size, which is the # in them, before its name: "let's go with 165 for the length",
// "try 165 for the length", "we want 165 for the length".
// "For a wall" may be about a new one.
const CHOICE = /^(?:no )*(?:(?:(?:let's|i'll|we'll|(?:can|could|would) you) )?(?:(?:just|please|now|actually) )*(?:go with|use|try)|(?:i|we) (?:(?:just|now|actually) )*want|(?:i|we)(?:'d| would) like) (?<about>(?:about|exactly) )?# for (?!an? )(?<name>.+)$/;

// "Go with 165 for the length instead" as "the length is 165". `bareChoice` tells that a number without a unit was
// chosen. Null when more than a kind of size comes before "instead": "make a 5 mm hole instead" is about another hole.
function asPlainSize(text) {
  if (text.includes('?')) return { text, bareChoice: false };
  const start = text.replace(/ instead(?: (?:please|now))*$/, '');
  const { words: w, sizes } = readSizes(start);
  const [size] = sizes;
  const chosen = sizes.length === 1 && CHOICE.exec(bareSentence([...w.slice(0, size.from), '#', ...w.slice(size.to)]))?.groups;
  if (chosen) return { text: `${chosen.name} is ${chosen.about ?? ''}${w.slice(size.from, size.to).join(' ')}`, bareChoice: !size.unit };
  if (start !== text) {
    const { to } = sizes.at(-1) ?? { to: 0 };
    if (!kindSaid(w, to) && !w.slice(to).every((t) => FILLER.has(t))) return null;
  }
  return { text: start, bareChoice: false };
}

// The usual words ahead of a size and its name, which is all that may follow: "give it 2 mm walls", "use a wall thickness of 2 mm",
// "let's go with a 3 mm wall".
const GIVES = new RegExp(`^(?:(?:no|okay|ok|so|um|uh|and|now|actually|just|please) )*(?:(?:(?:can|could) you |let's )?(?:(?:just|please|now) )*(?:give (?:it|the (?:part|model|whole (?:thing|part|model)))|use|go with)|(?:i|we)(?: (?:(?:just|now|actually) )*want|(?:'d| would) like)|with) `);
const GIVEN = /^(?:an? )?(?:(?:about |exactly )?# (?<behind>.+)|(?<ahead>.+?)(?: of)? (?:about |exactly )?#(?: thick| in thickness)?)$/;

// The line for such a sentence, read without those words, or null when it may ask for something new. "A 5 mm hole" and
// "a slot 8 mm deep" may, so the name must end in a kind of size, or be of a thing that has a thickness, as walls do.
// Of things that are counted, "a 3 mm rib" or "6 mm ribs" may be more of them.
function editAsGiven(spoken, part, fallbackUnit, asked) {
  const heard = words(spoken).join(' ');
  const lead = GIVES.exec(heard)?.[0];
  if (!lead || spoken.includes('?')) return null;
  const said = bareSentence(words(heard.slice(lead.length)));
  const { words: w, sizes } = readSizes(said);
  if (sizes.length !== 1) return null;
  const [{ unit, from, to }] = sizes;
  const given = [...w.slice(0, from), '#', ...w.slice(to)].join(' ');
  const rounded = ROUNDED.exec(given)?.groups;
  if (rounded) {
    const size = roundingMeant(rounded.piece, part);
    return size && saidLine(size[0], sizes[0], w, part, fallbackUnit);
  }
  const { behind, ahead } = GIVEN.exec(given)?.groups ?? {};
  const name = (behind ?? ahead)?.split(' ');
  if (!name || name.some((t) => FILLER.has(t))) return null;
  const saysKind = NAMES_SIZE.has(name.at(-1));
  if (!unit && !saysKind) return null; // "use 2 walls"
  const line = editAsStated(said, said, part, fallbackUnit, asked);
  if (!line || saysKind) return line;
  return words(namesIn(part)(part.params[line.param])).includes('thickness') && !countsOf(name.join(' '), part) ? line : null;
}

// "Make it 10 mm longer instead" may count from the size before the last change, which is not known here.
const BY_SOME = new Set(['by', 'add', 'take', 'remove', 'cut', 'shave', 'plus', 'minus', 'too', 'as', 'percent', 'times', 'twice', 'fewer', 'double', 'triple', 'halve', 'further', 'farther', 'together', ...Object.keys(GROWS_BY), ...Object.keys(SHRINKS)]);
const BY_VERB = new Set(['bring', 'bump', ...Object.keys(INCREASE), ...Object.keys(REDUCE)]);
// "Trim 5 mm off the length" gives an amount, "trim the length to 100" the size itself.
const saysAmount = (w) => w.some((t) => BY_SOME.has(t) || (t === 'trim' && !w.includes('to')));
function changesInstead(text) {
  const w = words(text);
  return w.includes('instead') && saysAmount(w);
}

// "Change the wall from 2 mm to 3 mm" as "change the wall 3 mm", or null when the wall is not 2 mm now.
function changedFrom(w, [old, next], part, fallbackUnit, asked) {
  if (w[old.from - 1] !== 'from' || w[old.to] !== 'to' || next.from !== old.to + 1) return null;
  const before = w.slice(0, old.from - 1).join(' ').replace(LEAD, '');
  if (!/^(?:change|make|set)(?: |$)/.test(before)) return null;
  return inPlaceOf(w, [old, next], [before, w.slice(next.to).join(' ')], part, [fallbackUnit], asked);
}

// The line for `next` said between the words `before` and `after`, or null when the size it is for is not `old` now.
// Bare numbers are in the first of `pageUnits`, or in a later one when that is the size's own.
function inPlaceOf(w, [old, next], [before, after], part, pageUnits, asked) {
  const { unit, was, wanted } = oldAndNew(w, old, next);
  if (was.sizes.length !== 1 || wanted.sizes.length !== 1) return null; // "from one sixty to 5 inches"
  for (const [i, pageUnit] of pageUnits.entries()) {
    const line = editAsNamed([before, ...wanted.words, after].join(' '), part, pageUnit, asked);
    if (line?.value !== wanted.sizes[0].value) continue; // "from 160 to 10 mm longer"
    const now = part.params[line.param];
    if (i > 0 && now.unit !== pageUnit) continue;
    const then = saidLine(line.param, was.sizes[0], was.words, part, pageUnit);
    if (!then || (!unit && then.unit !== line.unit)) continue;
    if (Math.abs(toBase(then.value, then.unit) - toBase(now.value, now.unit)) <= SHOWN_WITHIN) return line;
  }
  return null;
}

// The old and the new size, each read on its own. A unit said once counts for both, as it was said: "from 2 to 3 feet".
function oldAndNew(w, old, next) {
  const saidUnit = (size) => w.slice(size.from, size.to).find((t) => Object.hasOwn(UNIT_WORDS, t));
  const unit = saidUnit(next) ?? saidUnit(old);
  const withUnit = (size) => [...w.slice(size.from, size.to), ...(unit && !size.unit ? [unit] : [])];
  const [was, wanted] = [old, next].map((size) => readSizes(withUnit(size).join(' ')));
  return { unit, was, wanted };
}
const SHOWN_WITHIN = 0.0501; // sizes are shown to a tenth of a millimetre or degree

// "The length is 170, not 160" and "it's not 160 long, it's 170" as "the length is 170" and "it's 170 long",
// or null when the size is not 160 now. "Make the length 170 instead of 160" and "170 rather than 160" are the same.
const DENIES = { not: '', "isn't": ' is', "aren't": ' are' };
const INSTEAD = /(?:^| )(?:but|(?:but )?(?:it's|its|it is|it should be|that's|they're|they are|make it))$/;
function corrected(text, w, [first, second], part, fallbackUnit, asked) {
  if (text.includes('?')) return null;
  const between = w.slice(first.to, second.from).join(' ');
  const denied = w[first.from - 1];
  const wrongFirst = Object.hasOwn(DENIES, denied ?? '');
  const joint = wrongFirst ? INSTEAD : /(?:^| )(?:(?:and )?not|instead of|rather than)$/;
  if (!joint.test(between)) return null;
  const before = wrongFirst ? w.slice(0, first.from - 1).join(' ') + DENIES[denied] : w.slice(0, first.from).join(' ');
  // What is said behind either number, such as "long", is about both.
  const [behind, after] = [between.replace(joint, ''), w.slice(second.to).join(' ').replace(/(?:(?:^| )(?:please|now))+$/, '')];
  if (behind.split(' ').some((t) => FILLER.has(t)) || (behind && after && behind !== after)) return null;
  const pageUnits = [fallbackUnit, ...UNITS.filter((unit) => Object.hasOwn(MM, unit) && unit !== fallbackUnit)];
  return inPlaceOf(w, wrongFirst ? [first, second] : [second, first], [before, behind || after], part, pageUnits, asked);
}

// "Round the corners to 5 mm" gives the radius of the corners. Without one, Claude adds the rounding.
const ROUND_TO = /^round the (?<piece>.+) (?:to|by) #$/;
function roundedMeant(piece, part) {
  const named = [...pieceWords(piece), 'radius'];
  const fits = labelled(part).filter(([, p, label]) => Object.hasOwn(MM, p.unit) && named.every((t) => label.some((other) => sameButPlural(other, t))));
  return fits.length === 1 ? fits[0][0] : null;
}

// The sizes that round corners or edges. A "Corner hole radius" is about a hole.
const ROUNDING = 'radius|rounding|roundness|fillets?';
const ROUNDING_WORD = new RegExp(`^(?:${ROUNDING})$`);
const ROUNDS_LABEL = /\b(?:rounding|roundness|fillets?|(?:corner|edge)s? radius|radius (?:corner|edge)s?)\b/;
const isRounding = ([, p, label]) => Object.hasOwn(MM, p.unit) && ROUNDS_LABEL.test(label.join(' ')) && !label.some((t) => t !== 'radius' && NAMES_SIZE.has(t));

// "Use a 3 mm radius on the edges" gives the size that rounds them.
const ROUNDED = new RegExp(`^(?:an? )?(?:(?:about |exactly )?# (?:${ROUNDING})|(?:${ROUNDING})(?: of)? (?:about |exactly )?#) (?:on|for|at) (?<piece>.+)$`);

// The one size that rounds "the corners" or "the lid edges", or null. The only rounding there is may be meant by either word.
function roundingMeant(piece, part) {
  const said = pieceWords(piece);
  const named = said.filter((t) => !ROUNDING_WORD.test(t));
  const places = ['corner', 'edge'].filter((place) => named.some((t) => sameButPlural(t, place)));
  if (places.length !== 1) return null;
  const has = (list, t) => list.some((other) => sameButPlural(other, t));
  const all = labelled(part).filter(isRounding);
  const placed = all.length === 1 ? all : all.filter(([, , label]) => has(label, places[0]));
  const fits = placed.filter(([, , label]) => named.every((t) => sameButPlural(t, places[0]) || has(label, t)));
  if (fits.length === 1) return fits[0];
  // "The corner radius" is not the "Top corner radius" when one is called just that.
  const exact = fits.filter(([, , label]) => label.every((t) => has(said, t)));
  return exact.length === 1 ? exact[0] : null;
}

// The sentences that multiply a size by the # in them. "The arm is twice as long" may only describe it.
const TIMES_AS = /^(?:(?:make )?(?<piece>.+?)(?: should be)? )?# (?<times>times )?as (?<word>\w+)$/;
const TIMES_VERB = /^(?<verb>double|triple|halve) (?<piece>.+)$/;
const MADE_TIMES = /^make (.+) (double|triple)$/; // "make the wall thickness double"
const TIMES = { double: 2, triple: 3, halve: 0.5 };
const WHOLE_PART = new Set(['it', 'the part', 'the model', 'the whole thing', 'the whole part', 'the whole model']);

// "The hole 1 mm bigger" names no kind of size, so the hole must have only one.
const ANY_KIND = new Set(['bigger', 'larger', 'smaller', 'big', 'large', 'small']);
const SIZE_KINDS = new Set([...Object.values(DESCRIBES), 'radius', 'size']);
const NAMES_SIZE = new Set([...SIZE_KINDS, 'angle', 'count', 'spacing', 'distance', 'pitch']);
// A bigger hole is not a deeper one, and 1 mm more across is only half of that in the radius.
const NOT_BIGGER = new Set(['depth', 'radius']);

const IRREGULAR = { tooth: 'teeth', foot: 'feet', shelf: 'shelves', leaf: 'leaves' };
const plural = (t) => (Object.hasOwn(IRREGULAR, t) ? IRREGULAR[t] : /(?:[sxz]|ch|sh)$/.test(t) ? `${t}es` : /[^aeiou]y$/.test(t) ? `${t.slice(0, -1)}ies` : `${t}s`);
const sameWord = (a, b) => a === b;
const sameButPlural = (a, b) => a === b || plural(a) === b || a === plural(b);

// The sizes whose label has all the words said, and besides them only words that may be left out.
// "The walls" is the wall when no label says it exactly. It may mean every wall, so an "Inner wall thickness"
// fits as well as a "Wall thickness". With only a bare
// whole number, "the holes are 4" may be how many there are. "The holes are 5.5" can only be a size.
function sizesNamed(labels, said, mayLack, bare) {
  for (const same of bare ? [sameWord] : [sameWord, sameButPlural]) {
    const has = (list, t) => list.some((other) => same(other, t));
    const fits = labels.filter(([, , label]) => said.every((t) => has(label, t)) && label.every((t) => has(said, t) || mayLack(t)));
    if (fits.length === 1 && same === sameButPlural) return labels.filter(([, , label]) => fits[0][2].every((t) => has(label, t)));
    if (fits.length) return fits;
  }
  return [];
}

// The diameters that "6 mm wide" can mean for a thing without a width of its own: "make the holes 6 mm wide".
// `before` is what is said ahead of the number. "Make a hole 6 mm wide" and "make holes 6 mm wide" ask for new ones.
function diametersAsWidth(labels, before) {
  if (!before.some((t) => ['the', 'its', 'this', 'that'].includes(t)) || before.some((t) => t === 'a' || t === 'an')) return [];
  const named = before.filter((t) => !FILLER.has(t));
  const hasWidth = labels.some(([, , label]) => label.includes('width') && named.every((t) => label.some((other) => sameButPlural(other, t))));
  return named.length && !hasWidth ? sizesNamed(labels, [...named, 'diameter'], isOverall, false) : [];
}

const isOverall = (t) => t === 'overall' || t === 'total';
const wordsThatCount = (text) => words(text).filter((t) => !FILLER.has(t));

// One or more notes in brackets at the end of a label. The last one may be cut off by LONGEST_LABEL.
const NOTES = /^(?<name>.*?\S)(?<note>(?:\s*\((?:[^()]|\([^()]*(?:\)|$))*(?:\)|$))+)\s*$/;

const withoutBrackets = (text) => text.replace(/[()]/g, ' ');

// "Base height (houses servo)" as its name and the words of the note behind it, which nobody says. A label that is all note is its own name.
function nameAndNote(label) {
  const all = withoutScrew(label);
  const { name, note } = NOTES.exec(all)?.groups ?? {};
  return name && wordsThatCount(name).length ? { name, note: withoutBrackets(note) } : { name: all, note: '' };
}

// Gives the text that a size of this part goes by: its label without the note, unless the note was said, see readWithNotes(),
// or is needed to know what the size is. That is so in "Hole (diameter)" and "Length (overall)", next to another size with
// all the words of the rest, as an "Outer hole diameter" next to a "Hole diameter (inner)", and in "Height (lid)" when a piece is called that.
function namesIn(part) {
  const isKind = (t) => t !== 'size' && NAMES_SIZE.has(t);
  const saysKind = (name, note) => onlyOverall(note) || (note.every((t) => isOverall(t) || isKind(t)) && !name.some(isKind));
  const onlyOverall = (note) => note.length > 0 && note.every(isOverall);
  const names = Object.values(part.params).map((p) => {
    const { name, note } = nameAndNote(p.label);
    return { p, theirs: wordsThatCount(name), hasNote: note !== '' && !onlyOverall(wordsThatCount(note)) };
  });
  // Two that differ only in their notes both go without, so that neither is meant by the name alone.
  const isShared = (p, own) => names.some(({ p: other, theirs, hasNote }) => other !== p && !(hasNote && theirs.length === own.length) && own.every((t) => isOverall(t) || theirs.some((o) => sameButPlural(o, t))));
  const pieces = new Set(part.features.flatMap((f) => [f.id, f.label, f.group]).flatMap((text) => words(String(text ?? '').replaceAll('_', ' '))));
  return (p) => {
    const { name, note } = nameAndNote(p.label);
    if (!note) return name;
    const [own, more] = [name, note].map(wordsThatCount);
    const isOfPiece = own.every((t) => isOverall(t) || NAMES_SIZE.has(t)) && more.every((t) => pieces.has(t));
    return p.noteSaid || isShared(p, own) || (more.length && (saysKind(own, more) || isOfPiece)) ? `${name} ${note}` : name;
  };
}

// What `read` makes of the part, or else of the part in which the notes that were said count as words of the name:
// "the inside wall height" is the "Wall height (inside)". It may also be typed with the brackets.
function readWithNotes(said, part, read) {
  const found = read(part, said);
  if (found !== null) return found;
  const plain = withoutBrackets(said);
  const all = words(plain);
  const isSaid = ({ label }) => {
    const note = wordsThatCount(nameAndNote(label).note);
    return note.length > 0 && note.every((t) => all.some((other) => sameButPlural(other, t)));
  };
  const params = Object.entries(part.params).map(([name, p]) => [name, isSaid(p) ? { ...p, noteSaid: true } : p]);
  return params.some(([, p]) => p.noteSaid) ? read({ ...part, params: Object.fromEntries(params) }, plain) : null;
}

// Every size with the words of its label that count.
function labelled(part) {
  const nameOf = namesIn(part);
  return Object.entries(part.params).map(([name, p]) => [name, p, wordsThatCount(nameOf(p))]);
}

// The label of a distance, with the note only when that may say from where it is: "Hole distance (from left edge)".
function placeLabel(label) {
  const { name, note } = nameAndNote(label);
  return words(note).some((t) => JOINS.has(t) || EDGE_SIDES.has(t) || sameButPlural(t, 'edge')) ? `${name} ${note}` : name;
}

// A sentence without the polite words around it, for the patterns of a change.
const bareSentence = (w) => w.join(' ').replace(/^(?:(?:okay|ok|so|um|uh|and|now|actually|just|please) )+/, '').replace(/(?: (?:please|now))+$/, '');

const pieceWords = (piece) => piece.split(' ').filter((t) => !['the', 'of'].includes(t));

// "Cut depth to 5 mm" may name the size "Cut depth".
const verbInLabel = (labels, verb) => labels.some(([, , label]) => label.some((t) => sameButPlural(t, verb)));

// The sentences that say how many there are in total, which is the # in them: "there are 5 ribs". "Add 5 ribs" does not.
// So does a wish: "give it 6 ribs", "I want 6 ribs", "use 6 ribs". "Make 6 ribs" may ask for new ones.
const WISHES = "(?:no )*(?:(?:(?:(?:can|could|would) you|let's) )?(?:(?:just|please|now) )*(?:give it|use|go with)|(?:i|we) (?:(?:just|now|actually) )*(?:want|need)|(?:i|we)(?:'d| would) like)";
// A wrong count is often corrected with one more word: "there are only 3 ribs", "it just has 3 ribs".
const ONLY = '(?:(?:only|just|actually) )*';
const HOW_MANY = new RegExp(`^(?:(?:(?:there are|there should ${ONLY}be|it ${ONLY}has|i count) ${ONLY}|(?:make it|make that|${WISHES}) ))?# (?<thing>.+)$`);
const COUNT_WORDS = new Set(['number', 'count', 'how', 'many', 'of', 'the']);

// The one size in degrees that "the tilt" means when it is called "Tilt angle", or that "the angle" means when the part
// uses only one, or null. A hinge has commands of its own. After a `bare` number "the handle" may also be about its length.
function angleNamed(labels, said, part, bare) {
  const byKind = said.length === 1 && said[0] === 'angle';
  const [angles, others] = [true, false].map((turns) => labels.filter(([, p]) => (p.unit === 'deg') === turns));
  if (bare && !byKind && others.some(([, , label]) => said.every((t) => label.some((other) => sameButPlural(other, t))))) return null;
  const fits = byKind ? angles.filter(([name]) => isUsed(part, name)) : sizesNamed(angles, said, (t) => t === 'angle', bare);
  if (fits.length !== 1 || jointsCalledSo(said.join(' '), { ...part, name: '' }).length) return null;
  const [name] = fits[0];
  const onlyInJoints = isUsed(part, name) && !isUsed({ ...part, joints: [] }, name);
  return onlyInJoints ? null : fits[0];
}

// The name of the size that "the tilt is 45 degrees" or "set the tilt to 45" gives, or null.
// `rest` is what is said besides the number and the filler.
// "Tilt it 45 degrees" may turn something, and a number with a unit of length is never an angle.
function angleMeant(labels, w, { unit, from, to }, rest, part) {
  if (unit && unit !== 'deg') return null;
  const before = w.slice(0, from);
  const start = before.findIndex((t) => !FILLER.has(t));
  const isName = before.slice(0, start).some((t) => NAME_NEXT.has(t)) || before.slice(start).some((t) => IS_NEXT.has(t));
  if (start < 0 || !isName || !w.slice(to).every((t) => FILLER.has(t))) return null;
  return angleNamed(labels, rest, part, !unit)?.[0] ?? null;
}
const NAME_NEXT = new Set(['the', 'its', 'this', 'that', 'make', 'set', 'change']);
const IS_NEXT = new Set(['is', 'are', 'be', 'equals', 'measures']);

// The names of the counts that "there are 5 ribs" can mean. Next to a "Rib count", a "Left rib count" fits as well.
// Null when it is no such sentence, or when no count is of just that thing.
function countsMeant(w, { unit, from, to }, part) {
  const said = unit ? null : HOW_MANY.exec(bareSentence([...w.slice(0, from), '#', ...w.slice(to)]));
  if (!said) return null;
  return countsOf(said.groups.thing, part);
}

// The names of the counts of these things, or null when no count is of just that.
function countsOf(piece, part) {
  const thing = pieceWords(piece);
  const nameOf = namesIn(part);
  const counts = Object.entries(part.params)
    .filter(([, p]) => !p.unit)
    .map(([name, p]) => [name, words(nameOf(p)).filter((t) => !COUNT_WORDS.has(t))])
    .filter(([, label]) => thing.every((t) => label.some((other) => sameButPlural(other, t))));
  return counts.some(([, label]) => label.length === thing.length) ? counts.map(([name]) => name) : null;
}

// The sentences that change how many there are by the # in them: "add two more ribs", "one rib less".
// "Remove the rib" may be about one rib, and "one of the ribs" is.
const COUNT_BY = [
  /^(?:add )?# more (?!of )(?<more>.+)$/,
  /^# (?!of )(?<more>.+) more$/,
  /^# (?:fewer|less) (?!of )(?<less>.+)$/,
  /^# (?!of )(?<less>.+) (?:fewer|less)$/,
  /^remove # (?:more )?(?!of )(?<less>.+)$/,
];

// The line for a count changed by a whole number, or null when it is not clear which one, when a place is said
// as in "two more ribs on the left", or when none would be left.
function countChangedBy(text, w, { value, unit, from, to }, part) {
  if (unit || text.includes('?') || !Number.isInteger(value)) return null;
  const sentence = bareSentence([...w.slice(0, from), '#', ...w.slice(to)]);
  const { more, less } = COUNT_BY.map((pattern) => pattern.exec(sentence)?.groups).find(Boolean) ?? {};
  const count = countToChange(more ?? less, part);
  return count && changedLine(count, count[1].value + (more ? value : -value));
}

// The one count of these things, as its name and size, or null when more than one fits or a place is said.
function countToChange(thing, part) {
  if (!thing || thing.split(' ').some((t) => AFTER_THING.has(t) || PLACED.has(t))) return null;
  const counts = countsOf(thing, part);
  return counts?.length === 1 ? [counts[0], part.params[counts[0]]] : null;
}
const PLACED = new Set(['under', 'below', 'beneath', 'above', 'over', 'behind', 'beside', 'near', 'between', 'inside', 'outside', 'around', 'from', 'to', 'by']);

// "Add a rib" and "add another rib" as one more of what is counted. "Add a rib 5 mm thick" has a size, so it is not read here.
const ADDS_ONE = /^add (?:an?|another) (?<thing>.+)$/;
function countWithOneMore(text, w, part) {
  if (text.includes('?')) return null;
  const { thing } = ADDS_ONE.exec(bareSentence(w))?.groups ?? {};
  const count = thing && !isPlural(thing) ? countToChange(thing, part) : null;
  return count && changedLine(count, count[1].value + 1);
}
export const isPlural = (thing) => /[a-rt-z]s$/.test(thing) || Object.values(IRREGULAR).includes(thing.split(' ').at(-1));

// The sentences that multiply how many there are by the # in them.
const TIMES_MANY = [
  /^(?:make )?# (?<times>times )?as many (?<thing>.+)$/,
  /^make (?<thing>.+) # (?<times>times )?as many$/,
];

// The count that "double the ribs" is about, or null. "Double the holes" may be about a diameter when there is one.
const ONE_SIZE = ['diameter', 'radius', 'size'];
function countToMultiply(labels, piece, part) {
  const named = pieceWords(piece);
  const has = (label, t) => label.some((other) => sameButPlural(other, t));
  const mayBeSize = labels.some(([, p, label]) => p.unit && named.every((t) => has(label, t)) && ONE_SIZE.some((t) => label.includes(t)));
  return isPlural(piece) && !mayBeSize ? countToChange(piece, part) : null;
}

// The sentences that say how far equal things are from each other, which is the # in them: "space the ribs 12 mm apart".
// "Make holes 45 mm apart" asks for new ones.
const CENTERS = '(?<centers>cent(?:er|re)[- ]to[- ]cent(?:er|re)|on[- ]cent(?:er|re)s?)';
const APART = new RegExp(`^(?:(?:make|set|space|move|put) )?the (?<thing>.+?)(?: are| should be)?(?: spaced)? # (?:apart|(?:apart )?${CENTERS})$`);
const BETWEEN = new Set(['spacing', 'distance', 'pitch', 'gap', 'apart']);
// With these a label is about something else as well: "Hole to edge distance", "Distance between hole and slot".
const ELSEWHERE = new Set(['from', 'to', 'and', 'edge', 'edges']);
const AFTER_THING = new Set(['along', 'in', 'on', 'across', 'at', 'x', 'y', 'z']);

// Whether a label is of the distance between things of this name: "Bottom hole spacing", "Distance between the two bars".
// A "Hole row spacing" is between rows, and a "Rib gap depth" is no distance between ribs.
function isBetween(label, thing) {
  const all = words(label).join(' ').replaceAll('-', ' ')
    .replace(/\b(\w+) to \1\b/g, '$1') // "center to center", "hole to hole"
    .split(' ').filter((t) => !/^cent(?:er|re)s?$/.test(t));
  const said = all.filter((t) => !FILLER.has(t));
  const isKind = (t, i) => SIZE_KINDS.has(t) && t !== 'width' && !['along', 'across', 'in'].includes(said[i - 1]); // "along the length" is a direction
  if (all.some((t) => ELSEWHERE.has(t)) || said.some(isKind)) return false;
  return said.some((_, i) => {
    if (!thing.every((t, k) => sameButPlural(said[i + k] ?? '', t))) return false;
    const next = said[i + thing.length];
    return BETWEEN.has(next) || (said.slice(0, i).some((t) => BETWEEN.has(t)) && (!next || AFTER_THING.has(next)));
  });
}

// The names of the lengths that "the holes are 45 mm apart" can mean, or null when it is no such sentence.
// A gap is the clear space between two things, so it is not what "center to center" gives.
function spacingsMeant(w, { from, to }, part) {
  const { thing, centers } = APART.exec(bareSentence([...w.slice(0, from), '#', ...w.slice(to)]))?.groups ?? {};
  return thing ? spacingsOf(thing, part, centers) : null;
}

// The names of the lengths between these things, without the gaps when it is about their `centers`.
function spacingsOf(thing, part, centers) {
  const named = pieceWords(thing.replaceAll('-', ' '));
  return Object.entries(part.params)
    .filter(([, p]) => Object.hasOwn(MM, p.unit) && named.length && isBetween(placeLabel(p.label), named) && !(centers && /\bgap\b/i.test(p.label)))
    .map(([name]) => name);
}

// The sentences that say how far a thing is from an edge, which is the # in them: "put the holes 12 mm from the left edge".
// "Move the holes 5 mm in from the edge" may be a step from where they are now, and "put a hole 12 mm from the edge" asks for a new one.
const FROM_EDGE = [
  /^(?:(?:put|make|set|place) )?the (?<thing>.+?)(?: is| are| should be)?(?: to| at)?(?: about| exactly)? #(?: in| away)? from (?:the|its|their) (?<side>.+ )?edges?$/,
  /^move the (?<thing>.+?)(?: to)?(?: about| exactly)? # from (?:the|its|their) (?<side>.+ )?edges?$/,
];
const AWAY = new Set(['distance', 'offset', 'inset', 'margin', 'gap', 'spacing']);
const EDGE_SIDES = new Set(['left', 'right', 'top', 'bottom', 'front', 'back', 'rear', 'side', 'upper', 'lower', 'outer', 'inner', 'outside', 'long', 'short', 'near', 'nearest']);

function edgeSaid(w, { from, to }) {
  const sentence = bareSentence([...w.slice(0, from), '#', ...w.slice(to)]);
  return FROM_EDGE.map((pattern) => pattern.exec(sentence)?.groups).find(Boolean) ?? null;
}

// What a label such as "Hole distance from left edge" is about, as the words for the thing and for the side of that edge,
// or null when it is no distance from an edge: "Edge radius", "Distance between hole edges".
function edgeOf(label) {
  const all = words(label.replace(/[()-]/g, ' ')).filter((t) => !/^(?:the|cent(?:er|re)s?)$/.test(t));
  const at = all.findIndex((t) => /^edges?$/.test(t));
  const after = all.slice(at + 1);
  if (at < 0 || after.some((t) => /^edges?$/.test(t)) || all.some((t) => t === 'between' || t === 'angle' || SIZE_KINDS.has(t))) return null;
  const joint = all.slice(0, at).findLastIndex((t) => t === 'from' || t === 'to');
  if (all[joint] !== 'from' && !all.some((t) => AWAY.has(t))) return null;
  const start = joint < 0 ? all.slice(0, at).findLastIndex((t) => !EDGE_SIDES.has(t)) + 1 : joint + 1;
  const behind = after.length > 0 && after.every((t) => AWAY.has(t) || EDGE_SIDES.has(t)) ? after.filter((t) => EDGE_SIDES.has(t)) : [];
  const thing = [...all.slice(0, start), ...after].filter((t) => t !== 'from' && !FILLER.has(t) && !AWAY.has(t) && !behind.includes(t));
  return { thing, side: [...all.slice(start, at), ...behind] };
}

// The name of the one size that is the distance of this thing from that edge, or null when none or more than one fits.
// A label may leave out the thing, as "Edge distance" does, but not when only steps of other things use that size.
function edgeDistanceOf({ thing, side = '' }, part) {
  const has = (list, t) => list.some((other) => sameButPlural(other, t));
  const named = pieceWords(thing);
  const sides = side.split(' ').filter(Boolean);
  if (named.some((t) => FILLER.has(t) || AFTER_THING.has(t) || PLACED.has(t))) return null;
  const isOfThing = (name) => {
    const steps = part.features.filter((f) => paramsUsed(f, part).has(name));
    return !steps.length || steps.some((f) => {
      const own = words([f.label, f.id, f.group, f.type].filter(Boolean).join(' ').replaceAll('_', ' '));
      return named.every((t) => has(own, t));
    });
  };
  const fits = Object.entries(part.params).flatMap(([name, p]) => {
    const about = isLength(p) ? edgeOf(placeLabel(p.label)) : null;
    if (!about || !sides.every((t) => about.side.includes(t))) return [];
    return (about.thing.length ? named.every((t) => has(about.thing, t)) : isOfThing(name)) ? [{ name, about }] : [];
  });
  // A "Large hole edge distance" is about some of the holes only.
  return fits.length === 1 && fits[0].about.thing.every((t) => has(named, t)) ? fits[0].name : null;
}

// Whether a label is of the distance from an edge to things of this name: "Hole distance from edge", "Edge to hole distance".
// An edge on one of the `sides` said must be called that. The edge of another thing, as in "Hole distance from slot edge",
// is not just "the edge", and "Distance between hole edges" is between holes.
const JOINS = new Set(['from', 'to', 'and', 'between']);
function isFromEdge(label, thing, sides) {
  const all = words(label).join(' ').replaceAll('-', ' ').split(' ')
    .filter((t) => (JOINS.has(t) || !FILLER.has(t)) && !/^cent(?:er|re)s?$/.test(t));
  const at = all.findIndex((t) => sameButPlural(t, 'edge'));
  if (at < 0 || all.slice(at + 1).some((t) => sameButPlural(t, 'edge')) || !all.some((t) => AWAY.has(t))) return false;
  if (all.includes('between') && !all.includes('and')) return false;
  let from = at;
  while (EDGE_SIDES.has(all[from - 1])) from--;
  if (!sides.every((t) => all.slice(from, at).includes(t))) return false;
  const isThing = (name) => name.length >= thing.length && thing.every((t, k) => sameButPlural(name[name.length - thing.length + k], t));
  const names = [...all.slice(0, from), '|', ...all.slice(at + 1)].map((t) => (JOINS.has(t) || AWAY.has(t) ? '|' : t)).join(' ').split('|')
    .map((name) => name.trim().split(' ').filter(Boolean))
    .map((name) => name.filter((_, i) => !name.slice(1, i + 1).some((t) => AFTER_THING.has(t)))) // "hole x" is the hole
    .filter((name) => name.length && (isThing(name) || !AFTER_THING.has(name[0])));
  return names.length === 1 && isThing(names[0]);
}

// The names of the lengths from an edge to these things.
function edgeDistancesOf(thing, sides, part) {
  const named = pieceWords(thing.replaceAll('-', ' '));
  return Object.entries(part.params)
    .filter(([, p]) => Object.hasOwn(MM, p.unit) && named.length && isFromEdge(placeLabel(p.label), named, sides))
    .map(([name]) => name);
}

// The one size that the words `named` and a word for a change of these kinds mean, or null.
function sizeMeant(labels, named, word, kinds, bare) {
  const ofKind = labels.filter(([, , label]) => !kinds.length || kinds.some((k) => label.includes(k)));
  const full = sizesNamed(ofKind, named, () => false, true);
  const near = full.length ? full : sizesNamed(ofKind, named, (t) => isOverall(t) || kinds.includes(t), bare);
  if (near.length) return near.length === 1 ? near[0] : null;
  return ANY_KIND.has(word) ? onlySizeOf(labels, named) : null;
}

// The one overall size of these kinds, for "it" and "the whole thing", or null.
// "Twice as wide" may answer Claude's question about another width.
function overallMeant(labels, kinds, asked) {
  const fits = labels.filter(([, p, label]) => p.unit && label.some((t) => kinds.includes(t)) && label.every((t) => isOverall(t) || kinds.includes(t)));
  return fits.length === 1 && (!asked.length || asked.includes(fits[0][0])) ? fits[0] : null;
}

// The size of a piece that has just one. A "Large hole diameter" next to a "Hole diameter" makes two for "the hole".
function onlySizeOf(labels, named) {
  const has = (list, t) => list.some((other) => sameButPlural(other, t));
  const sizes = labels.filter(([, , label]) => named.every((t) => has(label, t)) && label.some((t) => SIZE_KINDS.has(t)));
  if (sizes.length !== 1) return null;
  const others = sizes[0][2].filter((t) => !has(named, t));
  return others.every((t) => isOverall(t) || (SIZE_KINDS.has(t) && !NOT_BIGGER.has(t))) ? sizes[0] : null;
}

// The one size to multiply. A count is meant only when no size with a unit has these words:
// "double the hole count" is clear, but "double the holes" may be about their diameter.
function sizeToMultiply(labels, named, word, kinds) {
  const measured = labels.filter(([, p]) => p.unit);
  const meant = sizeMeant(measured, named, word, kinds, false);
  if (meant || measured.some(([, , label]) => named.every((t) => label.some((other) => sameButPlural(other, t))))) return meant;
  return sizeMeant(labels, named, word, kinds, true);
}

// Whether a thing whose diameter this is has a height, length or width too, so that "increase the base by 10 mm" may be about either.
function hasSizeBesideDiameter([, , label], named, labels) {
  if (!label.includes('diameter') || named.includes('diameter')) return false;
  return labels.some(([, p, other]) => isLength(p) && other.some((t) => ['height', 'length', 'width'].includes(t))
    && named.every((t) => other.some((its) => sameButPlural(its, t))) && other.every((t) => SIZE_KINDS.has(t) || isOverall(t) || named.some((its) => sameButPlural(its, t))));
}

// The line that changes a size to `value` in its own unit. The source stays: a guess made longer is still a guess.
// Null when nothing would be left, or when a count such as 3 holes would become a fraction.
function changedLine([name, p], value) {
  const now = +value.toFixed(6);
  if (!(p.value > 0 && now > 0) || (!p.unit && Number.isInteger(p.value) && !Number.isInteger(now))) return null;
  return { param: name, value: now, unit: p.unit, source: p.source, label: withoutScrew(p.label) };
}

// "Make it twice as long" or "halve the length" as the new size, when it names exactly one known size that the word fits.
// "Twice as many ribs" and "double the ribs" change the count of them.
function changedByFactor(text, part, asked) {
  if (text.includes('?')) return null;
  const { words: w, sizes } = readSizes(text.replace(/\btwice\b/gi, 'two times'));
  if (sizes.length > 1 || QUESTION.test(w.join(' '))) return null;
  const [size] = sizes;
  const said = size ? withoutRough(bareSentence([...w.slice(0, size.from), '#', ...w.slice(size.to)])) : bareSentence(w).replace(MADE_TIMES, '$2 $1');
  const many = size && TIMES_MANY.map((pattern) => pattern.exec(said)?.groups).find(Boolean);
  if (many) {
    const count = !size.unit && (many.times || size.value < 1) ? countToChange(many.thing, part) : null;
    return count && changedLine(count, count[1].value * size.value);
  }
  const { piece = 'it', times, word, verb } = (size ? TIMES_AS : TIMES_VERB).exec(said)?.groups ?? {};
  if (!verb && (!Object.hasOwn(TOO_MUCH, word ?? '') || size.unit || !(times || size.value < 1))) return null;
  const kinds = verb ? [] : TOO_MUCH[word];
  const labels = labelled(part);
  if (verb && verbInLabel(labels, verb)) return null;
  let meant;
  if (!verb && WHOLE_PART.has(piece)) {
    meant = overallMeant(labels, kinds, asked);
  } else {
    const named = pieceWords(piece);
    meant = named.length ? sizeToMultiply(labels, named, word, kinds) : null;
    if (verb && !meant?.[1].unit && countsOf(piece, part)?.length > 1) return null; // "Slots" next to "Left slot count"
    if (verb) meant ??= countToMultiply(labels, piece, part);
  }
  return meant && changedLine(meant, meant[1].value * (verb ? TIMES[verb] : size.value));
}

const IN_HALF = /^(?<cut>(?:cut|reduce|decrease) .+) in #$/;

// "Make the wall 1 mm thinner", "10 percent thinner" or "a quarter thinner" as the new size, when it names exactly one known size
// that the word fits. "Reduce the width to 40 mm" says the size itself. "Make it 10 mm longer" is about the overall length.
function changedBy(text, w, size, part, fallbackUnit, asked) {
  const { value, unit, from, to } = size;
  if (text.includes('?')) return null;
  const fraction = !unit && isShare(w.slice(from, to), fallbackUnit);
  const percent = fraction || (!unit && w[to] === 'percent');
  const share = fraction ? value : value / 100;
  const heard = withoutRough(bareSentence([...w.slice(0, from), '#', ...w.slice(percent && !fraction ? to + 1 : to)]));
  const sentence = fraction && value === 0.5 ? heard.replace(IN_HALF, '$<cut> by #') : heard; // "cut the length in half"
  if (fraction && value === 0.5 && /# (?:less )?\w+$/.test(sentence)) return null; // "half longer" may be half as long, or half a millimetre
  const said = percent && sentence.startsWith('#') ? `it ${sentence}` : sentence; // "10 percent longer"
  for (const [pattern, up, down] of BY_AMOUNT) {
    const { signed, piece = signed, word, verb, how, cuts, adds, brings } = pattern.exec(said)?.groups ?? {};
    const kinds = piece && (Object.hasOwn(up, word) ? up[word] : Object.hasOwn(down, word) ? down[word] : null);
    if (!kinds) continue;
    // "The tilt is minus 5 degrees" and "set the height to plus 5" give the size itself.
    if (signed && words(signed.replace(/^(?:the|its) /, '')).some((t) => FILLER.has(t))) return null;
    // "10 percent too short" may be of the present size or of the right one, and "to 80 percent" is no size.
    if (percent && (how === 'to' || up === TOO_LITTLE)) return null;
    if (word === 'steeper' && unit !== 'deg') return null;
    const named = pieceWords(piece);
    if (!named.length || (MOVES.has(verb) && !kinds.some((k) => named.includes(k)))) return null;
    const all = labelled(part);
    if (verb && verbInLabel(all, verb)) return null;
    const fitting = unit === 'deg' ? all.filter(([, p]) => p.unit === 'deg') : unit ? all.filter(([, p]) => p.unit) : all;
    const mayBeAngle = unit === 'deg' && !kinds.length && (!verb || PLAIN_CHANGES.has(verb)); // "drop the shelf by 5 degrees" may turn it
    const byName = percent
      ? sizeToMultiply(all, named, word, kinds)
      : sizeMeant(fitting, named, word, kinds, !unit && !kinds.length) ?? (mayBeAngle ? angleNamed(all, named, part, false) : null);
    // "Bring the shelf down by 5 mm" may move it.
    const mayLack = PLAIN_CHANGES.has(verb) || (!percent && (adds || (brings && how === 'to')));
    const near = !byName && mayLack ? sizesNamed(unit || percent ? all.filter(([, p]) => p.unit) : all, named, (t) => GENERAL.has(t), !unit) : [];
    const meant = byName ?? (WHOLE_PART.has(piece) ? overallMeant(all, OF_WHOLE[verb] ?? kinds, asked) : near.length === 1 ? near[0] : null);
    if (!meant || (near.length && hasSizeBesideDiameter(meant, named, all))) return null;
    const clear = (line) => (line && near.length && !isNear(line, meant[1]) ? null : line);
    const [name, p] = meant;
    if (cuts && p.unit && !unit && !percent) return null; // "cut 3 from the wall" may be about three holes
    const grows = Object.hasOwn(up, word);
    if (how === 'to') {
      const line = saidLine(name, size, w, part, fallbackUnit);
      if (!line || !(p.value > 0)) return null;
      if (near.length && isNearerToOther(line, p, sizesBesideThickness(meant, named, part))) return null;
      const [now, next] = [toBase(p.value, p.unit), toBase(line.value, line.unit)];
      return (grows ? next > now : next < now) ? clear(line) : null;
    }
    if (percent) return clear(changedLine(meant, p.value * (1 + (grows ? share : -share))));
    const isLength = Object.hasOwn(MM, p.unit);
    if (unit && (isLength ? !Object.hasOwn(MM, unit) : unit !== p.unit)) return null;
    // The present size does not tell whether "3/8 longer" is in inches, as it does for a whole size.
    if (isLength && !unit && fallbackUnit === 'mm' && workshopFraction(w.slice(from, to))) return null;
    if (isLength && !unit && saysHundreds(w, from) && !HUNDREDS_IN.has(fallbackUnit)) return null;
    const amount = isLength ? toBase(value, unit ?? fallbackUnit) / MM[p.unit] : value;
    return clear(changedLine(meant, p.value + (grows ? amount : -amount)));
  }
  return null;
}

// The sentences that change a size without a number: "make the wall a little thicker", "the hole should be smaller",
// "the wall is a bit too thin".
const A_BIT = '(?:just )?(?<bit>slightly|a (?:little )?bit|a little|a tad|a touch)';
const A_LOT = '(?<lot>much|a lot|way|far|quite a bit)';
const HOW_MUCH = `(?:${A_BIT}|${A_LOT}|(?<even>even))`; // "even thicker" with no change before it is just "thicker"
const SOME = `(?: ${HOW_MUCH})?`;
const CHANGE_WORD = '(?<word>(?:(?:less|more) )?\\w+)';
// The word may also come first: "thicker walls", "I want a slightly longer slot". "The bigger hole" only points at one,
// and "more holes" asks for new ones.
const WORD_FIRST = [...Object.keys(GROWS), ...Object.keys(SHRINKS)].filter((word) => word !== 'more' && word !== 'less').join('|');
const BY_SOME_MORE = [
  new RegExp(`^(?:(?:${WISHES}|it needs|make it with) )?(?:a )?(?:${HOW_MUCH} )?(?<first>${WORD_FIRST}) (?<piece>.+)$`),
  new RegExp(`^make (?<piece>.+?)${SOME} ${CHANGE_WORD}$`),
  new RegExp(`^(?<piece>.+?) should be${SOME} ${CHANGE_WORD}$`),
  new RegExp(`^(?<piece>.+?)(?: is| are|'s)${SOME} too (?<wrong>\\w+)$`),
];
// Those about corners and edges: whether such a word makes them rounder.
const ROUNDER = { rounder: true, softer: true, 'more round': true, 'more rounded': true, 'less sharp': true, sharper: false, 'less round': false, 'less rounded': false };
const ROUND_MORE = new RegExp(`^round (?<piece>the .+?)${SOME} (?<word>more|less)$`);
const RADIUS_BY_SOME = new RegExp(`^(?<word>increase|reduce|decrease) (?<piece>.+? (?:${ROUNDING})(?: (?:of|on) .+?)?)${SOME}$`);
const SOME_PERCENT = { bit: 10, plain: 20, lotUp: 50, lotDown: 100 / 3 };
const somePercent = ({ bit, lot }, grows) => (bit ? SOME_PERCENT.bit : !lot ? SOME_PERCENT.plain : grows ? SOME_PERCENT.lotUp : SOME_PERCENT.lotDown);
const MAY_MOVE = new Set(['higher', 'lower', 'less high', 'high', 'low']); // "make the shelf lower" may move it, and "it is too low" may be about its place, so the height must be named

// The steps that small sizes are rounded to, in their own unit. From 200 steps on, a size is large and its step ten times as big.
const FINE_STEP = { mm: 0.1, cm: 0.01, in: 0.01, deg: 0.1 };

// About `percent` more or less than `value`, rounded, and always at least a step away from it.
function someMore(value, unit, percent, grows) {
  const fine = FINE_STEP[unit];
  const step = value / fine >= 200 - 1e-6 ? fine * 10 : fine;
  const now = Math.round(+(value / step).toFixed(6));
  const next = Math.round(+((value * (1 + (grows ? percent : -percent) / 100)) / step).toFixed(6));
  return (grows ? Math.max(next, now + 1) : Math.min(next, now - 1)) * step;
}

// "Make the corners rounder", "round the edges more" or "increase the corner radius": the piece, how much, and which way, or null.
function roundedBySome(sentence) {
  const made = BY_SOME_MORE.map((pattern) => pattern.exec(sentence)?.groups).find(Boolean);
  if (made && Object.hasOwn(ROUNDER, made.word)) return { ...made, grows: ROUNDER[made.word] };
  const said = (ROUND_MORE.exec(sentence) ?? RADIUS_BY_SOME.exec(sentence))?.groups;
  return said ? { ...said, grows: ['more', 'increase'].includes(said.word) } : null;
}

// The new size. How far "a lot" is for an angle is not clear, so that is null.
const changedSome = (meant, { bit, lot, grows }) => (lot && !Object.hasOwn(MM, meant[1].unit) ? null : changedLine(meant, someMore(meant[1].value, meant[1].unit, somePercent({ bit, lot }, grows), grows)));

// The one known size that such a sentence is about, and which way it is to go, or null. It is never a count.
function meantBySome(sentence, part, asked) {
  const { piece, bit, lot, first, word = first, wrong } = BY_SOME_MORE.map((pattern) => pattern.exec(sentence)?.groups).find(Boolean) ?? {};
  const [up, down, said = ''] = wrong ? [TOO_LITTLE, TOO_MUCH, wrong] : [GROWS, SHRINKS, word];
  const grows = Object.hasOwn(up, said);
  if (!grows && !Object.hasOwn(down, said)) return null;
  const kinds = grows ? up[said] : down[said];
  const labels = labelled(part).filter(([, p]) => Object.hasOwn(FINE_STEP, p.unit));
  if (first && verbInLabel(labels, first)) return null; // "bigger hole" may name a "Bigger hole diameter"
  if (lot && verbInLabel(labels, lot)) return null; // "make the cable way wider" may be about a "Cable way width"
  const named = pieceWords(piece);
  const isSaid = (t) => named.some((other) => sameButPlural(other, t));
  let meant = named.length && !(MAY_MOVE.has(said) && !isSaid('height')) ? sizeMeant(labels, named, said, kinds, false) : null;
  // "The hole" may also be the one of a "Large hole diameter", but "the hole diameter" is not.
  if (meant && !meant[2].every((t) => isOverall(t) || isSaid(t)) && hasOthers(meant[0], part)) return null;
  if (!meant && !first && WHOLE_PART.has(piece) && !(wrong && MAY_MOVE.has(said))) meant = overallMeant(labels, kinds, asked);
  return meant && { meant, bit, lot, grows };
}

// "Make the wall a little thicker" as the new size, when it can only be about one known size.
function changedBySome(text, w, part, asked) {
  if (text.includes('?')) return null;
  const sentence = bareSentence(w);
  const rounded = roundedBySome(sentence);
  if (rounded) {
    const size = roundingMeant(rounded.piece, part);
    return size && changedSome(size, rounded);
  }
  const found = meantBySome(sentence, part, asked);
  return found && changedSome(found.meant, found);
}

// A change without a number: the words before it, how much, and the word for it. In "taller" there is nothing before it.
const COMPARED = new RegExp(`^(?:(?<start>.+?) )??(?<how>(?:${HOW_MUCH} )?)(?<too>(?:too )?)(?<word>(?:further|farther) apart|closer together|(?:(?:less|more) )?\\w+)$`);
// What may stand around the name of the thing: "make the wall", "the wall should be", "the wall is".
const FRAME = /^(?<before>(?:.* )?make )?(?<piece>.+?)(?<after> should be| is| are|'s)?$/;

const ONLY_POLITE = new RegExp(`^(?:(?:${POLITE})(?: |$))+$`); // the "okay" of "okay, make it wider and taller"
const ONLY_NO = new RegExp(`^(?:(?:${POLITE}|no)(?: |$))+$`); // that of "no, make it wider and taller", but "wider, no, taller" is no list of two

// "Make it a bit wider and taller", "make the wall thicker and the holes bigger" or "make it wider and make it taller" as two or
// three sentences with one change each, or null when it does not come apart like that. What a later one leaves out is that of the
// one before it. "A bit" counts for the next word too, as long as that is about the same thing: "a bit wider and taller".
function splitChanges(text, part) {
  const halves = text.split(COMMA).flatMap((chunk) => words(chunk).join(' ').split(/(?:^| )and(?: |$)/)).filter((half) => half && !ONLY_POLITE.test(half));
  while (ONLY_NO.test(halves[0] ?? '')) halves.shift();
  if (halves.length < 2 || halves.length > 3 || readSizes(text).sizes.length) return null;
  const labels = labelled(part);
  const pieces = [];
  let last = null;
  for (const half of halves) {
    const said = bareSentence(asStatement(half.replace(/^(?:also|then) /, '')).split(' '));
    const wordFirst = BY_SOME_MORE[0].exec(said)?.groups;
    if (wordFirst) { // "thicker walls"
      pieces.push(said);
      last = { piece: wordFirst.piece };
      continue;
    }
    const { start, how, too, word } = COMPARED.exec(said)?.groups ?? {};
    if (!word) return null;
    if (!start) {
      if (!last?.start) return null;
      last = { ...last, how: how || (too ? '' : last.how), too: too || last.too };
    } else {
      const own = FRAME.exec(start).groups;
      const { before = '', after = '' } = own.before || own.after ? own : last ?? {};
      if (!before && !after) return null;
      if (last && !isClearAfter(own.piece, last.piece, labels)) return null;
      last = { start: `${before}${own.piece}${after}`, piece: own.piece, before, after, how, too };
    }
    pieces.push(`${last.start} ${last.how}${last.too}${word}`);
  }
  return pieces;
}

// Whether a thing named after another one is not that one, or a size of it: "make the lid wider and make it taller" may be about
// the lid twice, and so may "make the lid wider and the height bigger" when there is a "Lid height".
function isClearAfter(piece, previous, labels) {
  if (WHOLE_PART.has(previous)) return true;
  if (/\bits?\b/.test(piece)) return false;
  const named = pieceWords(piece);
  const thing = pieceWords(previous).filter((t) => !SIZE_KINDS.has(t) && !isOverall(t));
  if (!thing.length || !named.every((t) => SIZE_KINDS.has(t))) return true;
  return !labels.some(([, , label]) => [...thing, ...named].every((t) => label.some((other) => sameButPlural(other, t))));
}

// The sentences that change the distance between equal things without a number: "move the holes a bit further apart".
const FURTHER = '(?:(?<further>further|farther) apart|closer together)';
const SPACED_BY_SOME = [
  new RegExp(`^(?:make|set|space|move|put) the (?<thing>.+?)${SOME} ${FURTHER}$`),
  new RegExp(`^the (?<thing>.+?) should be${SOME} ${FURTHER}$`),
];

// "Make the holes further apart" as the new distance between them, when just one size can be meant.
function spacedBySome(text, w, part) {
  if (text.includes('?')) return null;
  const sentence = bareSentence(w);
  const { thing, bit, lot, further } = SPACED_BY_SOME.map((pattern) => pattern.exec(sentence)?.groups).find(Boolean) ?? {};
  const spacings = thing ? spacingsOf(thing, part) : [];
  if (spacings.length !== 1) return null;
  const p = part.params[spacings[0]];
  return Object.hasOwn(FINE_STEP, p.unit) ? changedSome([spacings[0], p], { bit, lot, grows: Boolean(further) }) : null;
}

// What is wrong with a size, and then the new one, which is the # in it: "the wall is too thick, make it 2 mm".
const WRONG_THEN = /^(?<wrong>.+? too \w+)(?: (?:so|and|then|now|just|please))*(?: (?:(?:can|could|would) you|let's))?(?: (?:just|please))*(?: (?:make|set|change) (?:it|that|them)(?: to)?| (?:(?:it|that|they) )?should be)(?: (?:about|exactly))? #$/;

// The words of such a sentence that say what is wrong, or null. "Make it 2 mm thicker" gives no new size.
function wrongBefore(w, { from, to }) {
  if (!w.slice(to).every((t) => FILLER.has(t)) && !kindSaid(w, to)) return null;
  return WRONG_THEN.exec(`${bareSentence(w.slice(0, from))} #`)?.groups.wrong ?? null;
}

// The line for the new size of what is wrong, or null when it is not clear which size that is.
function changedAsWrong(text, w, size, part, fallbackUnit, asked) {
  const wrong = text.includes('?') ? null : wrongBefore(w, size);
  const { meant } = (wrong && meantBySome(wrong, part, asked)) ?? {};
  if (!meant) return null;
  const [name, , label] = meant;
  const kind = kindSaid(w, size.to);
  return kind && !label.includes(kind) ? null : saidLine(name, size, w, part, fallbackUnit);
}

// A size that is only called wrong, and then the new one, which is the # in it: "the height is wrong, it is 45", "the wall isn't right, make it 4 mm".
const CALLED_WRONG = /^(?<name>.+?)(?:(?: is| are|'s|'re)(?: just| still)? (?:wrong|incorrect|not(?: quite| really)? (?:right|correct))|(?: isn't| aren't)(?: quite| really)? (?:right|correct))(?: (?:so|and|then|now|just|please|actually))*(?:(?<is> (?:it|they) (?:is|are)| it's| they're)| (?:make|set|change) (?:it|them)(?: to)?| (?:(?:it|they) )?should be)(?: (?:actually|about|exactly))* #$/;

// Such a sentence as "the height is 45" or "the height should be 45", or null when anything else is said, as in "the hole is wrong, it is on the left".
function withoutWrong(text) {
  if (text.includes('?')) return null;
  const { words: w, sizes } = readSizes(asStatement(text));
  if (sizes.length !== 1) return null;
  const [{ from, to }] = sizes;
  if (!w.slice(to).every((t) => FILLER.has(t)) && !kindSaid(w, to)) return null;
  const { name, is } = CALLED_WRONG.exec(`${bareSentence(w.slice(0, from))} #`)?.groups ?? {};
  if (!name || /\b(?:and|or)\b/.test(name)) return null; // more than one size
  return `${name} ${is ? 'is' : 'should be'} ${w.slice(from).join(' ')}`;
}

// The line for such a sentence, or null. The size it has now is what is wrong with it, not the new one.
function editOfWrong(spoken, part, fallbackUnit, asked) {
  const text = withoutWrong(spoken);
  const line = text && quickEdit(text, part, fallbackUnit, asked);
  if (!line) return null;
  const { value, unit } = part.params[line.param];
  return Math.abs(toBase(line.value, line.unit) - toBase(value, unit)) < 1e-6 ? null : line;
}

// "All the holes", "both holes" and "all four holes" are the holes. The words up to the first one in the plural
// must be a name, so "all the way" and "all the wall is" are left as they are.
const NAMED = `(?!(?:${[...FILLER].join('|')})\\b)[a-z]`;
const THINGS = `(?=(?:${NAMED}[a-z-]*\\s+){0,3}?(?:${NAMED}[a-z-]*[a-rt-z]s|${Object.values(IRREGULAR).join('|')})\\b)`;
const EVERY = new RegExp(`\\b(?:all|both)(?:\\s+of)?(?:\\s+the)?\\s+${THINGS}`, 'gi');
const ONE_OF = (numbers) => `(?:${Object.keys(numbers).join('|')})`;
const COUNTED = new RegExp(`\\ball(?:(?:\\s+of)?\\s+the)?\\s+(?:\\d+|${ONE_OF(TENS)}(?:[\\s-]+${ONE_OF(ONES)})?|${ONE_OF(ONES)})(?!\\s+${ONE_OF(UNIT_WORDS)}\\b)(?:\\s+of\\s+the)?\\s+${THINGS}`, 'gi');

// "All four holes" as "all holes": the four is no size, and no new count either. "All four mm holes" stays.
const uncounted = (text) => text.replace(COUNTED, 'all ');

// Whether another size has every word of this one's label: "all the holes" are also those of a "Large hole diameter".
function hasOthers(name, part) {
  const labels = labelled(part).filter(([, p]) => p.unit);
  const own = labels.find(([other]) => other === name)?.[2] ?? [];
  return labels.some(([other, , label]) => other !== name && own.length > 0 && own.every((t) => label.some((o) => sameButPlural(o, t))));
}

// The usual hole that a metric screw goes through freely, in mm.
const CLEARANCE = { 2: 2.4, 2.5: 2.9, 3: 3.4, 4: 4.5, 5: 5.5, 6: 6.6, 8: 9, 10: 11, 12: 13.5 };

// The sentences that give a hole by its screw, which is the # in them: "make the holes M5", "the hole is for an M4 screw",
// "the holes should fit an M5 screw", "M6 holes". "Make holes for M5 screws" and "an M5 hole" ask for new ones.
const FOR_SCREW = '(?:(?:(?:big|large|wide) enough )?(?:for|to (?:fit|take)) )?(?:an? )?#(?: (?:screws?|bolts?))?';
const SCREW_HOLE = [
  new RegExp(`^(?:make|set|change) (?:the|its|this|that) (?<piece>.+?)(?: to(?: be)?| fit| take)? ${FOR_SCREW}$`),
  new RegExp(`^(?:the |its |this |that )?(?<piece>.+?) (?:is|are|should be|(?:(?:should|must|(?:needs?|has|have) to) )?(?:fits?|takes?)) ${FOR_SCREW}$`),
  /^# (?<piece>.*\bholes)$/,
];
const OTHER_SCREW_HOLE = /\b(?:un)?(?:tap|thread|countersink|countersunk|counterbore|nut|insert)/; // these need another size, or more than one

// The words with # for the metric screw in them, and its size: "m5", "m 5" and "m five". Null without one, or with two.
function screwSaid(w) {
  const found = w.flatMap((t, i) => {
    const [, joined] = /^m-?(\d+(?:\.\d+)?)$/.exec(t) ?? [];
    if (joined) return [{ size: Number(joined), from: i, to: i + 1 }];
    const number = t === 'm' ? readNumber(w, i + 1) : null;
    return number ? [{ size: number.value, from: i, to: number.next }] : [];
  });
  if (found.length !== 1) return null;
  const [{ size, from, to }] = found;
  return { size, said: [...w.slice(0, from), '#', ...w.slice(to)] };
}

// The line that makes a hole fit the screw said, or null when that is not all that is said, or when it is not clear which size to change.
function screwHole(text, part) {
  if (text.includes('?')) return null;
  const screw = screwSaid(words(asStatement(text)));
  if (!screw || !Object.hasOwn(CLEARANCE, screw.size)) return null;
  const sentence = bareSentence(screw.said);
  const piece = SCREW_HOLE.map((pattern) => pattern.exec(sentence)?.groups.piece).find(Boolean);
  if (!piece || OTHER_SCREW_HOLE.test(sentence)) return null;
  const name = holeSizeNamed(pieceWords(piece), part);
  if (!name) return null;
  const { label } = part.params[name];
  const called = `M${screw.size}`;
  const now = /\bM\d+(?:\.\d+)?\b/.test(label) ? label.replace(/\bM\d+(?:\.\d+)?\b/, called) : `${label.slice(0, LONGEST_LABEL - called.length - 3)} (${called})`;
  return { param: name, value: CLEARANCE[screw.size], unit: 'mm', source: 'said', label: now };
}

// The name of the size that is the diameter of all the holes these words fit and of no other hole, or null.
// A hole goes by its own label or id, or by the label of its diameter.
function holeSizeNamed(named, part) {
  const has = (list, t) => list.some((other) => sameButPlural(other, t));
  const labels = labelled(part);
  const holes = part.features.filter((f) => f.type === 'hole');
  const fits = holes.filter((f) => {
    const own = [f.label, f.id].map((text) => words(String(text ?? '').replaceAll('_', ' ')));
    const size = labels.find(([name]) => name === f.d)?.[2] ?? [];
    if (!has(named, 'hole')) return own.some((name) => name.length > 0 && name.length === named.length && named.every((t) => has(name, t)));
    return named.every((t) => has(['hole', ...own.flat(), ...size], t));
  });
  const name = fits[0]?.d;
  if (!Object.hasOwn(part.params, name ?? '') || !isLength(part.params[name])) return null;
  if (holes.some((f) => fits.includes(f) !== (f.d === name))) return null;
  // The head of the screw needs another size as well.
  if (fits.some((f) => f.thread || f.cbore || f.csink || OTHER_SCREW_HOLE.test(`${f.label} ${f.id} ${part.params[name].label}`.toLowerCase().replaceAll('_', ' ')))) return null;
  // A hole may also be cut by another kind of step.
  const others = labels.filter(([other, p, label]) => other !== name && isLength(p) && isUsed(part, other) && ['diameter', 'radius'].some((t) => label.includes(t)) && named.every((t) => has(label, t)));
  return others.length ? null : name;
}

// "make the wall thickness 4 mm" can be applied on the spot when it names
// exactly one known size and says nothing else. So can a bare "8 millimeters"
// when Claude has just asked for one size. "Make the wall 4 mm" will do too, if
// that is near the present size or corrects a guess, see correctsGuess(), and is not nearer to another size of the thing,
// see sizesBesideThickness(), and so will "the wall is 4 mm thick" or "the walls are 4 mm thick",
// or "4 mm in thickness". A change by an amount is worked out by changedBy(), and one by a factor by
// changedByFactor(). "A little thicker" and "too thin" are worked out by changedBySome(), and "too thick, make it 2 mm" by changedAsWrong(). "There are 5 ribs" gives the count of ribs, see countsMeant(),
// "two more ribs" and "add a rib" change it, see countChangedBy() and countWithOneMore(), and "the holes are 45 mm apart" the distance between them, see spacingsMeant().
// "The holes are 12 mm from the edge" gives their distance from it, see edgeDistanceOf().
// "Further apart" and "closer together" are worked out by spacedBySome().
// Anything richer goes to Claude, and so do a question, "8 in diameter", where "in" may not be inches,
// a "half" without a unit, unless it clearly changes the present size, see isShare(), and a
// "3/8" that may be inches or millimetres. The answer to Claude's question may
// have a few more words around it, see readOff(). The words of a request or a
// correction are taken off first, see asStatement(), and so is "instead", see asPlainSize(). Of two numbers, one must be the
// present size, see changedFrom() and corrected(). A radius said for a size kept as a diameter is
// worked out too, and the other way round, see inOtherWord().
// "The holes are 6 mm wide" gives their diameter when they have no width, see diametersAsWidth().
// "The tilt is 45 degrees" and "set the tilt to 45" are about the "Tilt angle", see angleMeant().
// "The total length" and "the length of the part" are about the overall length, see editOfWhole().
// "Give it 2 mm walls" is read as "2 mm walls", see editAsGiven().
// "Make the holes M5" gives the hole a screw of that size goes through, see screwHole().
// "All the holes" are read as "the holes", see EVERY.
// "The height is wrong, it is 45" is read as "the height is 45", see editOfWrong().
// "Make it 200 long" is about the box when the sizes are a "Box length" and a "Lid length", see editOfOutside().
// "Yeah make the wall 3 mm" is read without its "yeah", see reactingStart().
// "The wall's 3 mm" is read as "the wall is 3 mm", see withFullIs().
// "Make the upper arm longer" is about its "Shoulder to elbow", see editByOtherName(), and so is "increase the upper arm by 20 mm".
// "Make the upper arm 150 mm" gives that length too, see givenBareSize().
export function quickEdit(said, part, fallbackUnit = 'mm', asked = []) {
  const spoken = withFullIs(said.slice(reactingStart(said).length));
  const plain = uncounted(spoken).replace(EVERY, 'the ');
  if (plain !== spoken) {
    const line = quickEdit(plain, part, fallbackUnit, asked);
    return line && !hasOthers(line.param, part) ? line : null;
  }
  return editInWords(spoken, part, fallbackUnit, asked) ?? editByOtherName(spoken, part, fallbackUnit, asked);
}

// The line for a sentence that names the size by the words of its label, or null.
function editInWords(spoken, part, fallbackUnit, asked) {
  const line = editOfWrong(spoken, part, fallbackUnit, asked) ?? screwHole(spoken, part) ?? editAsNamed(spoken, part, fallbackUnit, asked) ?? editOfWhole(spoken, part, fallbackUnit, asked);
  return line ?? editInOtherWord(spoken, part, fallbackUnit, asked) ?? editOfOutside(spoken, part, fallbackUnit, asked);
}

// The line for a sentence that names the size by the piece it belongs to, when its label says something else, or null.
function editByOtherName(spoken, part, fallbackUnit, asked) {
  const renamed = withPieceSize(spoken, part);
  const line = renamed && editInWords(spoken, renamed, fallbackUnit, asked);
  if (line && givenBareSize(spoken) && !mayBeLength(timesPresent(line, part.params[line.param]))) return null;
  return line && { ...line, label: withoutScrew(part.params[line.param].label) };
}

// The kinds of size that a piece has by the way it is drawn, and those that a sentence is about: "shorter" may be either of two.
// "Higher" and "too high" may be about its place, as in MAY_MOVE.
const DRAWN_KINDS = ['length', 'height', 'width', 'thickness'];
const LYING = ['length', 'width', 'depth']; // which of these is which is for the label to say
const KIND_TABLES = [GROWS, SHRINKS, TOO_LITTLE, TOO_MUCH, INCREASE, REDUCE];
function kindsIn(w) {
  const saysPlace = (t) => MOVES.has(t) || (t === 'high' ? w.includes('too') || w.includes('less') : MAY_MOVE.has(t));
  const kinds = w.filter((t) => !saysPlace(t)).flatMap((t) => [t, Object.hasOwn(DESCRIBES, t) ? DESCRIBES[t] : t, ...KIND_TABLES.flatMap((table) => (Object.hasOwn(table, t) ? table[t] : []))]);
  return DRAWN_KINDS.filter((kind) => kinds.includes(kind));
}

// The part with the one size that gives the named piece its length, height, width or thickness called just that, such as
// "upper arm length" for a "Shoulder to elbow", or null when the sentence names no such piece or not exactly one size fits.
function withPieceSize(spoken, part) {
  const w = words(spoken);
  const found = new Map(); // by its steps
  w.forEach((word, i) => {
    if (word !== 'the') return;
    for (let end = Math.min(i + 5, w.length); end > i + 1; end--) {
      const name = w.slice(i + 1, end);
      const steps = stepsOfPiece(name, part);
      if (steps.length) return found.set(steps.map((f) => f.id).join(), { name, steps, rest: [...w.slice(0, i), ...w.slice(end)] });
    }
  });
  if (found.size !== 1) return null;
  const [{ name, steps, rest }] = found.values();
  const kinds = kindsIn(rest);
  const byLength = changesByLength(spoken, rest, steps, part) || givenBareSize(spoken) === name.join(' ');
  return kinds.length || !byLength ? withDrawnSize(name, steps, kinds, part) : withOnlySize(name, steps, part);
}

// Whether a sentence changes a piece by or to a length with a word that names no kind of size: "increase the forearm by 20 mm".
// A piece on a slide may be meant to move out when it is to extend.
const SIZE_VERBS = [...PLAIN_CHANGES, 'extend'];
function changesByLength(spoken, rest, steps, part) {
  const verb = SIZE_VERBS.find((t) => rest.includes(t));
  const { sizes } = readSizes(spoken);
  if (!verb || sizes.length !== 1 || !Object.hasOwn(MM, sizes[0].unit ?? '')) return false;
  return verb !== 'extend' || !(part.joints ?? []).some((j) => j.type === 'slide' && steps.some((f) => f.group === j.group));
}

// The piece that gets a size without a word for its kind, when nothing else is said: "upper arm" in "make the upper arm 150 mm",
// "set the upper arm to 150" and "the upper arm is 150". Null for anything else, also for "make the upper arm half".
const BARE_SIZE = /^(?:(?:make|set|change) )?the (?<piece>.+?)(?: (?:to(?: be)?|is|are|should be))?(?: (?:now|about|exactly|just))* #$/;
function givenBareSize(spoken) {
  const { words: w, sizes } = readSizes(asStatement(spoken));
  if (sizes.length !== 1 || kindsIn(w).length) return null;
  const [{ unit, from, to }] = sizes;
  if (unit ? !Object.hasOwn(MM, unit) : onlyFraction(w.slice(from, to))) return null;
  return BARE_SIZE.exec(bareSentence([...w.slice(0, from), '#', ...w.slice(to)]))?.groups.piece ?? null;
}

// Whether such a size, so many times the present length, is a length too: a much smaller one may be a thickness.
const mayBeLength = (ratio) => ratio > 1 / 3 - 1e-9 && ratio < 3 + 1e-9;

// The part with the size that gives these steps their length called just the `name` of the piece, or null when another size may be
// meant as well: one with that name in its label, or one that makes only this piece larger another way.
function withOnlySize(name, steps, part) {
  const [param, ...more] = sizesDrawing('length', steps, part);
  if (!param || more.length) return null;
  const scope = scopeOf(part);
  const resizes = (f, other) => {
    const { at, rot, repeat, ...drawn } = f;
    if (!paramsUsed(drawn, part).has(other)) return false;
    const [was, now] = [scope, { ...scope, [other]: scope[other] * 1.01 }].map((s) => spanOf(f, s));
    return !was || !now || was.some((v, i) => !alike(v, now[i]));
  };
  const elsewhere = part.features.filter((f) => isBody(f) && !f.off && !steps.includes(f));
  const mayBeMeant = ([other, p, label]) => other !== param && isLength(p) && steps.some((f) => resizes(f, other))
    && (name.every((t) => label.some((its) => sameButPlural(its, t))) || !elsewhere.some((f) => resizes(f, other)));
  if (labelled(part).some(mayBeMeant)) return null;
  return { ...part, params: { ...part.params, [param]: { ...part.params[param], label: name.join(' ') } } };
}

// The part with the one size that gives these steps a size of one of these kinds called by the `name` of the piece, or null.
function withDrawnSize(name, steps, kinds, part) {
  const fits = kinds.flatMap((kind) => sizesDrawing(kind, steps, part).map((param) => ({ kind, param })));
  if (new Set(fits.map((fit) => fit.param)).size !== 1) return null;
  const [{ kind, param }] = fits;
  const p = part.params[param];
  const says = words(namesIn(part)(p)).filter((t) => LYING.includes(t));
  if (LYING.includes(kind) && says.length && !says.includes(kind)) return null; // the "Top depth" is not its width
  return { ...part, params: { ...part.params, [param]: { ...p, label: `${name.join(' ')} ${kind}` } } };
}

// The solid steps that a name means. "The upper arm" of a robot arm may be the piece "upper", "the forearm" the piece "fore" and
// "the table legs" the "legs": a word for any piece, or one from the name of the part, says nothing about which one it is.
const ANY_PIECE = ['arm', 'link', 'piece', 'part', 'section', 'segment'];
const FUSED = new RegExp(`^(.{3,})(?:${ANY_PIECE.join('|')})$`);
function stepsOfPiece(name, part) {
  const solid = (steps) => steps.filter((f) => isBody(f) && !f.off);
  const inFull = solid(stepsNamed(name.join(' '), part));
  if (inFull.length) return inFull;
  const general = [...ANY_PIECE, ...nameWords(part.name)];
  const own = name.filter((t) => !general.some((other) => sameButPlural(other, t))).map((t) => t.replace(FUSED, '$1'));
  const isOwn = (called) => {
    const its = words(String(called ?? '').replaceAll('_', ' '));
    return [name, own].some((said) => said.length > 0 && said.length === its.length && said.every((t, i) => sameButPlural(t, its[i])));
  };
  const ofGroup = solid(part.features.filter((f) => isOwn(f.group)));
  return ofGroup.length ? ofGroup : solid(part.features.filter((f) => isOwn(f.id) || isOwn(f.label)));
}

// How far the solid of a step reaches along X, Y and Z, each copy for itself, or null when that is not worked out here.
const MEASURED = ['extrude', 'cylinder', 'sphere', 'sheet', 'hole', 'revolve', 'loft', 'gear', 'thread'];
export function spanOf(f, scope) {
  if (!MEASURED.includes(f.type) || f.within || f.wrap || shapesOf(f).some((shape) => shape.kind === 'text' || shape.also || shape.band)) return null;
  const num = (v) => evaluate(v, scope);
  let half;
  try {
    half = [0, 1, 2].map((k) => reachOf(withHeight(f), k, num));
  } catch {
    return null; // a curved outline, or a hole right through
  }
  if (!f.rot) return half.map((v) => 2 * v);
  const corners = [0, 1, 2, 3].map((n) => [half[0], n & 1 ? half[1] : -half[1], n & 2 ? half[2] : -half[2]]);
  const turned = corners.map((corner) => spin(corner, axisVector(f.rot.axis), num(f.rot.deg)));
  return [0, 1, 2].map((k) => 2 * Math.max(...turned.map((corner) => Math.abs(corner[k]))));
}
const withHeight = (f) => (f.type === 'cylinder' && f.h === undefined ? { ...f, h: f.depth } : f);
const reach = (points) => [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i])) - Math.min(...points.map((p) => p[i])));

// The same for several steps together, with all their copies.
function spanTogether(steps, scope) {
  const ends = steps.map((f) => {
    const span = spanOf(f, scope);
    const places = span && standsAt(withHeight(f), scope);
    return places && places.flatMap(({ mid }) => [-0.5, 0.5].map((side) => mid.map((v, i) => v + side * span[i])));
  });
  return ends.every(Boolean) ? reach(ends.flat()) : null;
}

// Which of X, Y and Z is the length, height, width or thickness of something with this span, or -1 when that is not clear.
const alike = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(a, b);
function directionOf(kind, span) {
  const [most, middle, least] = [...span].sort((a, b) => b - a);
  const [x, y, z] = span;
  if (kind === 'height') return 2;
  if (kind === 'thickness') return span.indexOf(least);
  if (kind === 'length') return alike(most, middle) ? -1 : span.indexOf(most);
  return span.indexOf(z === most && !alike(most, middle) ? Math.max(x, y) : Math.min(x, y));
}

// The names of the sizes that alone give all of these steps their length, height, width or thickness, so that 1 mm more of one is
// 1 mm more of the other. None when another piece or step gets another size with it, and all when more than one has a say.
function sizesDrawing(kind, steps, part) {
  const scope = scopeOf(part);
  const own = new Set(steps);
  const groups = new Set(steps.map((f) => f.group));
  const inPiece = (f) => own.has(f) || (cutsAway(f) && groups.has(f.group));
  // "Thicker" may be about the walls of something hollow, and a curved sheet is thinner than the room it takes.
  const usesWall = (f) => f.hollow || f.type === 'sheet' || [...paramsUsed(f, part)].some((name) => words(part.params[name].label).includes('wall'));
  if (kind === 'thickness' && part.features.some((f) => inPiece(f) && usesWall(f))) return [];
  // The four legs in "legs" are measured one by one, and the plates of an "upper" together.
  const isOne = (group) => group && steps.every((f) => f.group) && !isPlural(plain(group)) && part.features.filter((f) => f.group === group && isBody(f) && !f.off).every((f) => own.has(f));
  const things = [...groups].flatMap((group) => {
    const its = steps.filter((f) => f.group === group);
    return isOne(group) ? [(s) => spanTogether(its, s)] : its.map((f) => (s) => spanOf(f, s));
  });
  const others = part.features.filter((f) => !inPiece(f) && !f.off);
  const changes = (f, name, more) => {
    if (f.type === 'copy') return groups.has(f.of);
    const { at, rot, repeat, ...drawn } = f;
    if (!paramsUsed(drawn, part).has(name)) return false;
    const [was, now] = [scope, more].map((s) => spanOf(f, s));
    return !was || !now || was.some((v, i) => !alike(v, now[i]));
  };
  try {
    const spans = things.map((span) => span(scope));
    if (!spans.every(Boolean)) return [];
    const ways = spans.map((span) => directionOf(kind, span));
    if (ways.includes(-1)) return [];
    const fits = Object.keys(part.params).filter((name) => isLength(part.params[name])).flatMap((name) => {
      const by = scope[name] / 100;
      const more = { ...scope, [name]: scope[name] + by };
      const grown = things.map((span, n) => span(more).map((v, i) => v - spans[n][i]));
      return grown.some((g, n) => Math.abs(g[ways[n]]) > 1e-6) ? [{ name, by, more, grown }] : [];
    });
    if (fits.length !== 1) return fits.map((fit) => fit.name);
    const [{ name, by, more, grown }] = fits;
    // A round bar gets wider both ways, but what makes a cube longer makes it another size all over.
    const isSame = (n, i) => i === ways[n] || (['width', 'thickness'].includes(kind) && alike(spans[n][i], spans[n][ways[n]]));
    const isAlone = grown.every((g, n) => Math.abs(g[ways[n]] - by) < 1e-6 && g.every((v, i) => Math.abs(v) < 1e-6 || isSame(n, i)));
    return isAlone && !others.some((f) => changes(f, name, more)) ? [name] : [];
  } catch {
    return []; // the engine tells what is wrong with such a step
  }
}

// The line for a round size said by the other word for it, or null.
function editInOtherWord(spoken, part, fallbackUnit, asked) {
  const said = words(spoken);
  const [word, ...more] = Object.keys(ROUND).filter((t) => said.includes(t));
  if (!word || more.length) return null;
  const { params, times } = inOtherWord(part, word);
  const other = editAsNamed(spoken, { ...part, params }, fallbackUnit, asked);
  if (!other || params[other.param] === part.params[other.param]) return null;
  return { ...other, value: +(other.value * times).toFixed(6), label: withoutScrew(part.params[other.param].label) };
}

// The other ways to name an overall size: "the total length", "the full length of the part", "the length of the phone stand".
// In "6 in total length" the "in" may not be inches. The thing must end there: "the length of the part's lid" is another size.
const WHOLE_KINDS = Object.values(DESCRIBES).filter((kind) => kind !== 'diameter').join('|');
function namePattern(part) {
  const name = String(part.name ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (['the', 'this'].includes(name[0])) name.shift();
  return isWhole(name.join(' '), part) ? name.join('[^\\p{L}\\p{N}]+') : null;
}
function wholeNamed(part) {
  const name = namePattern(part);
  const own = name ? `|${name}` : '';
  const thing = `(?:the|this)\\s+(?<thing>(?:whole|entire)\\s+(?:thing|part|model)|part|model${own})`;
  return new RegExp(`(?<!\\bin\\s+)\\b(?:(?<word>overall|total|full|entire|whole)\\s+)?(?<kind>${WHOLE_KINDS})(?:\\s+of\\s+${thing})?(?![\\p{L}\\p{N}'’-])`, 'giu');
}

// The line for a sentence that names the one overall size of a kind in such a way, or null. Another size of that kind
// with the same words in its label, such as a "Full slot depth" for "the full depth", makes it unclear.
function editOfWhole(spoken, part, fallbackUnit, asked) {
  const found = [...spoken.matchAll(wholeNamed(part))].find(({ groups }) => groups.word || groups.thing);
  if (!found) return null;
  const [word, kind, thing] = ['word', 'kind', 'thing'].map((group) => words(found.groups[group] ?? ''));
  const name = overallOf(kind[0], part) ?? (spoken.includes('?') ? null : plainOverallOf(kind[0], part));
  if (!name) return null;
  const labels = labelled(part);
  const others = labels.filter(([other, , label]) => other !== name && label.includes(kind[0]));
  if ([word, thing].some((said) => said.length && others.some(([, , label]) => said.every((t) => label.includes(t))))) return null;
  const [, , label] = labels.find(([other]) => other === name);
  const text = spoken.slice(0, found.index) + label.join(' ') + spoken.slice(found.index + found[0].length);
  const line = editAsNamed(text, part, fallbackUnit, asked);
  return line?.param === name ? line : null;
}

// The kinds of size that the outside of a part has. A thickness is mostly that of a wall.
const OUTSIDE_KINDS = ['length', 'width', 'height', 'depth', 'diameter'];
const SAYS_WHOLE = new RegExp(`(?:^| )(?:${[...WHOLE_PART].join('|')})(?:'s)?(?= |$)`);

// The words of a name that count, up to the first "with" or "for": a "Bracket with an arm" is a bracket. None for "Nut and bolt".
function nameWords(name) {
  const w = words(String(name ?? '').replaceAll('_', ' ').replace(/[&+,/]/g, ' and '));
  if (w.includes('and')) return [];
  const end = w.findIndex((t, i) => i > 0 && /^(?:with|without|for|from|of|on|in|to)$/.test(t));
  return w.slice(0, end < 0 ? w.length : end).filter((t) => !FILLER.has(t));
}

// The part with the sizes of its main thing called overall ones, or null when it has none. A "Box length" is such a size in a
// "Storage box", and so is a "Base length" when the first body is the base. Of a kind that has an overall size already, that one counts.
function withOutside(part, first) {
  const name = nameWords(part.name);
  const bodies = [first?.label, first?.id, first?.group].map(nameWords);
  const isSame = (a, b) => a.length === b.length && a.every((t, i) => sameButPlural(t, b[i]));
  const isMain = (piece) => piece.length > 0 && (isSame(piece, name.slice(-piece.length)) || bodies.some((body) => isSame(piece, body)));
  const labels = labelled(part);
  const open = OUTSIDE_KINDS.filter((kind) => !labels.some(([, , label]) => label.includes(kind) && label.every((t) => t === kind || isOverall(t))));
  const found = labels.flatMap(([param, p, label]) => {
    const kinds = label.filter((t) => SIZE_KINDS.has(t));
    const fits = isLength(p) && kinds.length === 1 && open.includes(kinds[0]) && isMain(label.filter((t) => t !== kinds[0] && !isOverall(t)));
    return fits ? [[param, { ...p, label: `Overall ${kinds[0]}` }]] : [];
  });
  return found.length ? { ...part, params: { ...part.params, ...Object.fromEntries(found) } } : null;
}

// The line for a sentence about "it", "the part" or the part by its name, when the outside sizes go by the name of its main thing.
// Null when no such size is meant, or when two fit.
function editOfOutside(spoken, part, fallbackUnit, asked) {
  const first = part.features.find(isBody);
  // The main body may have the name of the part, as it is what the part is.
  const others = part.features.filter((f) => f !== first && !(first?.group && f.group === first.group));
  const name = namePattern({ ...part, features: others });
  const text = name ? spoken.replace(new RegExp(`\\b(?:the|this)\\s+${name}(?![\\p{L}\\p{N}'’-])`, 'giu'), 'the part') : spoken;
  if (!SAYS_WHOLE.test(words(text).join(' '))) return null;
  const outside = withOutside(part, first);
  const line = outside && editInWords(text, outside, fallbackUnit, asked); // quickEdit() could call it by its piece again, without end
  if (!line || outside.params[line.param] === part.params[line.param]) return null;
  return { ...line, label: withoutScrew(part.params[line.param].label) };
}

// How a round size is said, each with the other word for it and how many times the number that one is.
const ROUND = { radius: { other: 'diameter', times: 2 }, diameter: { other: 'radius', times: 0.5 } };

// The sizes as they are when every round one is given by its `word`: a "Hole diameter" of 6 mm is a "Hole radius" of 3 mm.
// Those that had the word already are still there, so a sentence that fits one of each is not clear.
function inOtherWord(part, word) {
  const { other, times } = ROUND[word];
  const nameOf = namesIn(part);
  const params = Object.fromEntries(Object.entries(part.params).map(([name, p]) => {
    const label = words(nameOf(p));
    if (!Object.hasOwn(MM, p.unit) || !label.includes(other) || label.includes(word)) return [name, p];
    return [name, { ...p, value: p.value / times, label: withoutScrew(p.label).replace(new RegExp(`\\b${other}\\b`, 'gi'), word) }];
  }));
  return { params, times };
}

// The line for a sentence that says the kind of size as its label does, or null.
function editAsNamed(spoken, part, fallbackUnit, asked) {
  const given = editAsGiven(spoken, part, fallbackUnit, asked);
  if (given) return given;
  const plain = asPlainSize(asStatement(spoken));
  if (!plain) return null;
  const line = editAsStated(spoken, plain.text, part, fallbackUnit, asked);
  if (!line || !plain.bareChoice) return line;
  // "Use two for the lid" may be about two screws, so a bare number needs the kind of size.
  const said = words(plain.text);
  return words(namesIn(part)(part.params[line.param])).some((t) => (SIZE_KINDS.has(t) || t === 'angle') && !said.includes(t)) ? null : line;
}

// The same for the sentence `spoken` with its plain statement `text`.
function editAsStated(spoken, text, part, fallbackUnit, asked) {
  const multiplied = changedByFactor(spoken, part, asked);
  if (multiplied) return multiplied;
  const { words: w, sizes } = readSizes(text);
  const read = asked.length === 1 ? readOff(text) : null;
  const readAnswer = () => read && answer(asked[0], read.size, read.words, part, fallbackUnit);
  // "This one is 45" seems to have two numbers.
  if (sizes.length === 2) return changedFrom(w, sizes, part, fallbackUnit, asked) ?? corrected(text, w, sizes, part, fallbackUnit, asked) ?? readAnswer();
  if (!sizes.length) return countWithOneMore(text, w, part) ?? changedBySome(text, w, part, asked) ?? spacedBySome(text, w, part);
  if (sizes.length !== 1) return null;
  const { value, unit, from, to } = sizes[0];
  if (!(value > 0)) return null;
  if (QUESTION.test(w.join(' '))) return null;
  if (!unit && onlyFraction(w.slice(from, to))) return isShare(w.slice(from, to), fallbackUnit) ? changedBy(text, w, sizes[0], part, fallbackUnit, asked) : null;
  if (inKind(w, to - 1)) return null;
  const counts = countsMeant(w, sizes[0], part);
  if (counts) {
    // "5 of the ribs" are not all of them.
    const clear = counts.length === 1 && Number.isInteger(value) && w[to] !== 'of' && !text.includes('?');
    return clear ? saidLine(counts[0], sizes[0], w, part, fallbackUnit) : null;
  }
  const recounted = countChangedBy(text, w, sizes[0], part);
  if (recounted) return recounted;
  const spacings = spacingsMeant(w, sizes[0], part);
  if (spacings) return spacings.length === 1 && !text.includes('?') ? saidLine(spacings[0], sizes[0], w, part, fallbackUnit) : null;
  const edge = edgeSaid(w, sizes[0]);
  if (edge && !pieceWords(edge.thing).some((t) => NAMES_SIZE.has(t))) {
    // In "12 in from the edge" the "in" may not be inches.
    const unclear = text.includes('?') || (w[to - 1] === 'in' && w[to] === 'from' && fallbackUnit !== 'in');
    const distance = unclear ? null : edgeDistanceOf(edge, part);
    return distance && saidLine(distance, sizes[0], w, part, fallbackUnit);
  }
  const rounds = ROUND_TO.exec(bareSentence([...w.slice(0, from), '#', ...w.slice(to)]))?.groups;
  if (rounds) {
    const radius = text.includes('?') ? null : roundedMeant(rounds.piece, part);
    return radius && saidLine(radius, sizes[0], w, part, fallbackUnit);
  }
  const changed = changedBy(text, w, sizes[0], part, fallbackUnit, asked);
  if (changed) return changed;
  const corrects = changedAsWrong(text, w, sizes[0], part, fallbackUnit, asked);
  if (corrects) return corrects;
  const whole = wholeSize(w, from, to, part);
  if (whole) return saidLine(whole, sizes[0], w, part, fallbackUnit);
  const rest = w.filter((t, i) => (i < from || i >= to) && !FILLER.has(t));
  if (!rest.length) return asked.length === 1 ? answer(asked[0], sizes[0], w, part, fallbackUnit) : null;
  if (read) return readAnswer();
  // "Make one ninety mm hole" is about one hole of 90 mm.
  if (unit && saysHundreds(w, from) && !kindSaid(w, to) && w.slice(0, from).every((t) => FILLER.has(t)) && w[to] && !FILLER.has(w[to])) return null;
  const all = labelled(part);
  // "The holes are 5.5" can't be how many there are, so next to a size of the holes a count called "Holes" is not meant.
  const mayBeCount = !unit && Number.isInteger(value);
  const measured = all.filter(([, p]) => p.unit);
  const labels = !unit && !mayBeCount && sizesNamed(measured, rest, (t) => GENERAL.has(t), false).length ? measured : all;
  const angle = text.includes('?') ? null : angleMeant(labels, w, sizes[0], rest, part);
  if (angle) return saidLine(angle, sizes[0], w, part, fallbackUnit);
  const hits = labels.filter(([, , label]) => label.length === rest.length && label.every((t) => rest.includes(t)));
  if (!hits.length) {
    const kind = kindSaid(w, to);
    const said = kind ? [...w.slice(0, from).filter((t) => !FILLER.has(t)), kind] : rest;
    const named = sizesNamed(labels, said, (t) => GENERAL.has(t), mayBeCount && !said.some((t) => KINDS.has(t)));
    const near = !named.length && kind === 'width' ? diametersAsWidth(labels, w.slice(0, from)) : named;
    // A "Part length" goes ahead of a plain "Length" for "the part is 160 mm long".
    const plain = near.length || text.includes('?') ? null : wholeSize(w, from, to, part, plainOverallOf);
    if (plain) return saidLine(plain, sizes[0], w, part, fallbackUnit);
    if (near.length !== 1) return null;
    // "The corners radius" leaves no word of the label out, so any size will do.
    if (!kind && near[0][2].length === said.length) return saidLine(near[0][0], sizes[0], w, part, fallbackUnit);
    // "It is 8 mm wide" may answer Claude's question about another width.
    if (kind && said.length === 1 && asked.length && !asked.includes(near[0][0])) return null;
    const saysName = !kind && said.some((t) => KINDS.has(t)); // "the height is 200 mm"
    const others = kind || asked.includes(near[0][0]) ? [] : sizesBesideThickness(near[0], said, part);
    if (isNearerToOther(saidLine(near[0][0], sizes[0], w, part, fallbackUnit), near[0][1], others)) return null;
    const clear = !text.includes('?') && !others.length && (saysName || isOrder(w) || (SAYS_IS.test(spoken) && statesOnly(near[0], w, sizes[0], kind, all)));
    return answer(near[0][0], sizes[0], w, part, fallbackUnit, clear);
  }
  if (hits.length > 1) return null;
  return saidLine(hits[0][0], sizes[0], w, part, fallbackUnit);
}

const COMMA = /(?<!\d),|,(?!\d)|\.(?=\s+[A-Z])/; // or the end of a sentence, but not the comma in "1,200"
const CHANGES = new Set(['round', 'add', 'take', 'remove', 'bring', 'bump', ...Object.keys(INCREASE), ...Object.keys(REDUCE)]);
const STARTS = new Set(['make', 'set', 'change', ...CHANGES]);
// "Round the corners" and "narrow the slot" have a verb, "the round hole" and "the narrow slot" have none.
const firstVerb = (w) => {
  const at = w.findIndex((t, i) => (t === 'round' ? w[i + 1] === 'the' : STARTS.has(t) || !FILLER.has(t)));
  return w[at - 1] === 'the' ? undefined : w[at];
};

// "It's 160 mm long, 60 wide and 30 tall" as pieces with one size each, or null when it does not come apart
// like that. A piece also ends after a word such as "long" behind its number: "160 long 60 wide".
// A piece that says nothing before its number, or only "it is", gets the words before the number of the piece ahead of it:
// "the base is 60 wide and 40 long" is about the base twice. "Reduce" and the like count for the later pieces too.
function splitSizes(text) {
  const pieces = [];
  let loose = []; // words such as "okay" that stand alone, and go with the next piece
  let start = [];
  const add = (w) => {
    if (!w.length) return true;
    const { sizes } = readSizes(w.join(' '));
    if (!sizes.length && w.every((t) => FILLER.has(t))) return loose.push(...w);
    if (sizes.length !== 1) return false;
    const [{ from, to }] = sizes;
    const lead = w.slice(0, from);
    const verb = firstVerb(start);
    const follows = start.length > 0 && lead.every((t) => FILLER.has(t)) && !QUESTION.test(lead.join(' '));
    const before = follows ? [...start, ...loose] : [...loose, ...lead];
    if (!follows && CHANGES.has(verb) && !STARTS.has(firstVerb(before))) before.unshift(verb);
    // In "give it 2 mm walls and a hole of 5 mm" the hole may be new as well.
    if (!follows && /^an?$/.test(lead[0])) before.unshift(...words(GIVES.exec(`${start.join(' ')} `)?.[0] ?? ''));
    pieces.push({ text: [...before, ...w.slice(from)].join(' '), units: w.slice(from, to).map((t) => UNIT_WORDS[t]).filter((u) => u && u !== 'deg'), bare: !sizes[0].unit });
    start = before;
    loose = [];
    return true;
  };
  for (const chunk of text.split(COMMA)) {
    const { words: w, sizes } = readSizes(chunk);
    const cuts = sizes.slice(0, -1).filter(({ to }, k) => Object.hasOwn(DESCRIBES, w[to]) && !w.slice(to, sizes[k + 1].from).includes('and')).map(({ to }) => to + 1);
    let from = 0;
    for (let i = 0; i <= w.length; i++) {
      const cut = cuts.includes(i);
      if (!cut && i < w.length && (w[i] !== 'and' || sizes.some((size) => i > size.from && i < size.to))) continue;
      if (!add(w.slice(from, i))) return null;
      from = cut ? i : i + 1;
    }
  }
  return pieces.length > 1 ? pieces : null;
}

// Every way to put `n` of the items in a row. The first is the order they are in.
const ordersOf = (items, n) => (n ? items.flatMap((x) => ordersOf(items.filter((y) => y !== x), n - 1).map((rest) => [x, ...rest])) : [[]]);

const TIMES_SIGN = /×|\bx\b|x(?=\s*\.?\d)/gi; // "160 x 40" and "160x40"
const SPOKEN_ORDER = ['length', 'width', 'height'];
const ORDER_WITH_DEPTH = ['width', 'depth', 'height']; // of three sizes, when the part has no length
const SAME_SHAPE = 1.6; // how far apart the changes of the sizes may be for the part to keep about its proportions
const CLOSE = 0.25; // how much of its present value a size may change by to be a close match

const ALL_SIZES = /^(?:(?:the|its) )?(?:(?:overall|total|outside|outer) )?(?:size|dimensions|measurements)$/;

// Whether the words before a size are only filler, or name the whole part or its sizes: "it is", "make the whole thing", "the dimensions are".
function aboutWhole(before, part) {
  if (before.every((t) => FILLER.has(t))) return true;
  const end = before.findLastIndex((t) => !FILLER.has(t)) + 1;
  const named = before.slice(0, end).join(' ').replace(LEAD, '').replace(/^(?:make|set|change) /, '');
  return ALL_SIZES.test(named) || isWhole(named, part);
}

// The two or three sizes joined by "by" or "x", when nothing but filler follows them: the words before them, and how each
// reads with its unit. Null when anything else is said, or when it is not clear what unit a number is in.
function sizesByEachOther(spoken, fallbackUnit) {
  if (spoken.includes('?')) return null;
  const { words: w, sizes } = readSizes(asStatement(spoken.replace(TIMES_SIGN, ' by ')));
  if (sizes.length < 2 || sizes.length > 3 || !sizes.every(({ value }) => value > 0) || QUESTION.test(w.join(' '))) return null;
  if (sizes.slice(1).some(({ from }, i) => w.slice(sizes[i].to, from).join(' ') !== 'by')) return null;
  if (!w.slice(sizes.at(-1).to).every((t) => FILLER.has(t))) return null;

  // A unit given once counts for all the numbers, as it was said: "2 by 1 feet".
  const said = sizes.map(({ from, to }) => w.slice(from, to));
  const units = [...new Set(said.flat().filter((t) => Object.hasOwn(UNIT_WORDS, t)))];
  if (sizes.some(({ unit }) => !unit)) {
    if (new Set(units.map((t) => UNIT_WORDS[t])).size > 1 || UNIT_WORDS[units[0]] === 'thou') return null;
    if (!units.length && fallbackUnit === 'mm' && said.some(workshopFraction)) return null; // inches or millimetres?
  }
  const read = sizes.map(({ unit }, i) => readSizes([...said[i], ...(unit ? [] : units)].join(' ')));
  if (read.some((r) => r.sizes.length !== 1)) return null; // "one sixty by 40 inches"
  return { before: w.slice(0, sizes[0].from), read };
}

// "It is 160 by 40 by 30" as the lines for the overall length, width and height, or "160 by 40" for two of them.
// Another order than the spoken one counts only when it is the only one that suits the present proportions.
// Of a part without a length, three sizes are the width, depth and height. With a length and a depth it is not clear which three are meant.
// Two sizes are the length and width, unless they are a close match to another pair the part has now.
// Null when that is not clear, or when the sentence is about anything but the whole part.
function overallSizes(spoken, part, fallbackUnit, asked) {
  const { before, read } = sizesByEachOther(spoken, fallbackUnit) ?? {};
  if (!read || !aboutWhole(before, part)) return null;

  const labels = labelled(part).filter(([, p]) => isLength(p) && p.value > 0);
  const ofKind = (kind) => labels.filter(([, , label]) => label.includes(kind) && label.every((t) => t === kind || isOverall(t)));
  const withDepth = read.length === 3 && ofKind('depth').length > 0;
  if (withDepth && ofKind('length').length) return null;
  const fits = (withDepth ? ORDER_WITH_DEPTH : SPOKEN_ORDER).map(ofKind);
  if (fits.some((found, i) => found.length > 1 || (!found.length && i < read.length))) return null;

  const change = (l) => toBase(l.value, l.unit) / toBase(part.params[l.param].value, part.params[l.param].unit);
  const suits = ordersOf(fits.flat().map(([name]) => name), read.length)
    .map((names) => names.map((name, i) => saidLine(name, read[i].sizes[0], read[i].words, part, fallbackUnit)))
    .filter((lines) => {
      if (!lines.every(Boolean)) return false;
      const ratios = lines.map(change);
      return Math.max(...ratios) <= Math.min(...ratios) * SAME_SHAPE * (1 + 1e-9);
    });
  if (!suits.length) return null;
  const [lines] = suits;
  const inOrder = lines.every((l, i) => l.param === fits[i][0][0]);
  // "30 by 50 by 50" gives the same sizes whichever 50 is the length.
  const result = (all) => all.map((l) => `${l.param} ${toBase(l.value, l.unit)}`).sort().join();
  if (!inOrder && suits.some((other) => result(other) !== result(lines))) return null;
  const [height] = fits[2][0] ?? [];
  const withHeight = lines.some((l) => l.param === height);
  if (read.length === 2 && withHeight && lines.some((l) => Math.abs(change(l) - 1) > CLOSE + 1e-9)) return null;
  return !asked.length || lines.some((l) => asked.includes(l.param)) ? lines : null;
}

// "The slot is 6 by 40 mm" as the lines for the length and width of that one thing, or null when it is not clear which sizes are meant.
// The larger number is the length when the length is the larger one now. Otherwise the length comes first, as for the whole part.
function sizesOfThing(spoken, part, fallbackUnit) {
  const { before, read } = sizesByEachOther(spoken.replace(EVERY, 'the '), fallbackUnit) ?? {};
  if (read?.length !== 2 || before.some((t) => /^an?$/.test(t))) return null; // "make a slot 6 by 40" asks for a new one
  const named = before.filter((t) => !FILLER.has(t));
  if (!named.length || named.some((t) => NAMES_SIZE.has(t))) return null;

  const isNamed = (t) => named.some((other) => sameButPlural(other, t));
  const own = labelled(part).filter(([name, p, label]) => isLength(p) && p.value > 0 && isUsed(part, name) && named.every((t) => label.some((other) => sameButPlural(other, t))));
  const [lengths, widths] = ['length', 'width'].map((kind) => own.filter(([, , label]) => label.includes(kind)));
  if (lengths.length !== 1 || widths.length !== 1 || lengths[0] === widths[0]) return null;
  const pair = [lengths[0], widths[0]];
  // The length of a "Left slot" may not be that of "the slot".
  if (!pair.every(([, , label]) => label.every((t) => t === 'length' || t === 'width' || isOverall(t) || isNamed(t)))) return null;

  const now = ([, p]) => toBase(p.value, p.unit);
  const linesFor = (order) => pair.map(([name], i) => saidLine(name, order[i].sizes[0], order[i].words, part, fallbackUnit));
  const inOrder = linesFor(read);
  if (!inOrder.every(Boolean)) return null;
  const [first, second] = inOrder.map((l) => toBase(l.value, l.unit));
  const lines = now(pair[0]) > now(pair[1]) && first < second ? linesFor([...read].reverse()) : inOrder;
  if (!lines.every(Boolean)) return null;

  // In "the slot is 6 by 40" the 6 may be a depth of 6 mm, when the width is far from it now.
  const isClose = (l, size) => Math.abs(toBase(l.value, l.unit) / now(size) - 1) <= CLOSE + 1e-9;
  const others = own.filter((size) => !pair.includes(size));
  return lines.some((l, i) => !isClose(l, pair[i]) && others.some((size) => isClose(l, size))) ? null : lines;
}

// The sentences that give a size by another one, with # for a number: "make the width the same as the height",
// "the width equals the height", "make the width half the length", "set the length to two times the width",
// "make the lid as thick as the wall", "make the lid the same thickness as the wall", "make the arm half as long as the post",
// "make the arm 20 mm shorter than the post", "make the arm 80 percent of the post".
const AS_OTHER = /^(?:(?:(?:make|set|change) (?<made>.+?)(?: to| should be)?|(?<told>.+?) (?:is|are|should be))(?: (?:now|also|just|exactly))* (?:(?:the )?same as|equal to|(?:the )?same (?<kind>\w+) as|(?:# (?:(?<times>times) |(?<percent>percent) )?)?(?:as (?<word>\w+) as|(?<than>(?:less )?\w+) than|(?<=# (?:times |percent )?)(?:of )?(?=the |its )))|(?<equal>.+?) (?:equals|should equal)) ?(?<other>.+)$/;
const NOT_ONE = /(?:^| )(?:and|about|should)(?: |$)/; // more than one size, or not just that size

// The one size with this name, of which only "overall" may be left out, or null.
// With `kinds` it must be of one of these, and the word for that may be left out as well.
function sizeCalled(labels, piece, kinds = null) {
  const named = piece.split(' ').filter((t) => !FILLER.has(t));
  if (!named.length || NOT_ONE.test(piece)) return null;
  if (kinds) {
    const meant = sizeMeant(labels, named, null, kinds, false);
    return meant && { named, meant };
  }
  const fits = sizesNamed(labels, named, isOverall, false);
  return fits.length === 1 ? { named, meant: fits[0] } : null;
}

// The kinds of size that "as thick as", "thicker than" or "the same thickness as" is about. None for "as big as" or "the same colour as".
function kindsCompared({ word, than, kind }) {
  if (than) return [GROWS, SHRINKS].find((table) => Object.hasOwn(table, than))?.[than] ?? [];
  if (word) return Object.hasOwn(TOO_MUCH, word) ? TOO_MUCH[word] : [];
  return KINDS.has(kind) ? [kind] : [];
}

// "It is long", as in "make it as wide as it is long".
const IT_IS = /^(?<whole>.+?)(?: is|'s) (?<word>\w+)$/;

// The two overall sizes in "make it as wide as it is long", or null when it is about anything but the whole part.
function overallCompared(labels, { made, told, other, word, than }, asked) {
  const it = IT_IS.exec(other)?.groups;
  if (!(word || than) || !it || !WHOLE_PART.has(made ?? told) || !WHOLE_PART.has(it.whole)) return null;
  const [first, second] = [[{ word, than }, asked], [{ word: it.word }, []]].map(([said, of]) => overallMeant(labels, kindsCompared(said), of));
  return first && second && [{ named: [], meant: first }, { named: [], meant: second }];
}

const sameKind = (p, other) => (isLength(p) ? isLength(other) : p.unit === other.unit);

// "The arm width" and then "the length" may mean the length of the arm, when that is known too.
function mayShareThing(labels, first, second) {
  const piece = first.named.filter((t) => !SIZE_KINDS.has(t) && !isOverall(t));
  const own = [...piece, ...second.named];
  return piece.length > 0 && labels.some((l) => l !== first.meant && l !== second.meant && own.every((t) => l[2].some((o) => sameButPlural(o, t))));
}

const SWAPS = /^(?<verb>swap|switch) (?<one>.+?) (?:and|with) (?<other>.+?)(?: a?round)?$/;

// "Swap the length and the width" as a line for each, with the value, unit and source of the other, or null when
// either name does not fit exactly one size or they are not of the same kind.
function swappedSizes(text, part) {
  if (text.includes('?')) return null;
  const said = SWAPS.exec(bareSentence(words(asStatement(text))))?.groups;
  const labels = labelled(part);
  if (!said || verbInLabel(labels, said.verb)) return null;
  const [first, second] = [said.one, said.other].map((name) => sizeCalled(labels, name));
  if (!first || !second || first.meant === second.meant || !sameKind(first.meant[1], second.meant[1])) return null;
  if (mayShareThing(labels, first, second) || mayShareThing(labels, second, first)) return null;
  const line = ([param, p], [, { value, unit, source }]) => ({ param, value, unit, source, label: withoutScrew(p.label) });
  return [line(first.meant, second.meant), line(second.meant, first.meant)];
}

// The same part with the size of these kinds that "the forearm" is drawn with called "forearm length", or as it is without exactly one.
function withSizeOfPiece(piece, kinds, part) {
  const name = piece.startsWith('the ') ? pieceWords(piece) : [];
  const steps = name.length ? stepsOfPiece(name, part) : [];
  const drawn = DRAWN_KINDS.filter((kind) => kinds.includes(kind));
  return (steps.length && withDrawnSize(name, steps, drawn, part)) || part;
}

// The sizes of these kinds that the names of two pieces mean, with the labels they were found in. "The forearm" may have its
// length under another name, such as "Elbow to wrist". Without `otherKinds` the second name says itself which size it is.
function sizesCompared(piece, other, kinds, otherKinds, part) {
  const find = (known, name, of) => sizeCalled(labelled(known), name, of);
  let known = !kinds || find(part, piece, kinds) ? part : withSizeOfPiece(piece, kinds, part);
  const ofFirst = find(known, piece, kinds)?.meant[2] ?? [];
  // "Shorter" is about the length of both or the height of both.
  const lying = ['length', 'height'].filter((kind) => otherKinds?.includes(kind) && ofFirst.includes(kind));
  const secondKinds = lying.length ? lying : otherKinds;
  if (secondKinds && !find(known, other, secondKinds)) known = withSizeOfPiece(other, secondKinds, known);
  const labels = labelled(known);
  return { labels, first: sizeCalled(labels, piece, kinds), second: sizeCalled(labels, other, secondKinds) };
}

// The same part with the length of "the forearm" called just "forearm", or as it is when another size of it may be meant.
function withLengthOfPiece(piece, part) {
  const name = piece.startsWith('the ') ? pieceWords(piece) : [];
  if (!name.length) return part;
  const steps = stepsOfPiece(name, part);
  if (steps.length) return withOnlySize(name, steps, part) ?? part;
  const [param, p, label] = onlySizeOf(labelled(part), name) ?? [];
  return label?.includes('length') ? { ...part, params: { ...part.params, [param]: { ...p, label: name.join(' ') } } } : part;
}

// What "20 mm shorter than", "10 percent longer than" or "half as long as" makes of a length or other size `now`, in its base
// unit, or null when the amount is not clear. `w` holds the words of the sentence.
function comparedValue(now, size, { times, percent, than }, w, fallbackUnit) {
  if (!size) return than ? null : now; // "shorter than the upper arm"
  const { value, unit, from, to } = size;
  const said = w.slice(from, to);
  if (!than) return unit || (!times && !percent && value >= 1) ? null : now * (percent ? value / 100 : value); // "10 the length"
  if (times) return null; // "two times longer" may be twice or three times as long
  const way = Object.hasOwn(GROWS, than) ? 1 : -1;
  if (percent) return now * (1 + (way * value) / 100);
  if (!unit && isShare(said, fallbackUnit)) return value === 0.5 ? null : now * (1 + way * value); // "half longer" as in changedBy()
  if (unit ? !Object.hasOwn(MM, unit) : (fallbackUnit === 'mm' && workshopFraction(said)) || (saysHundreds(w, from) && !HUNDREDS_IN.has(fallbackUnit))) return null;
  return now + way * toBase(value, unit ?? fallbackUnit);
}

// "Make the width half the length" as the line for the width, worked out once from the length as it is now, or null when
// either name does not fit exactly one size or they are not of the same kind.
function sizeByOther(text, part, fallbackUnit, asked) {
  if (text.includes('?')) return null;
  const { words: w, sizes } = readSizes(asStatement(text).replace(/\btwice\b/g, 'two times').replace(/\b(double|triple)(?= (?:the|its) )/g, (verb) => `${TIMES[verb]} times`));
  const [size] = sizes;
  if (sizes.length > 1 || QUESTION.test(w.join(' '))) return null;
  const found = AS_OTHER.exec(bareSentence(size ? [...w.slice(0, size.from), '#', ...w.slice(size.to)] : w))?.groups;
  if (!found) return null;
  const kinds = found.word || found.than || found.kind ? kindsCompared(found) : null;
  if (kinds && !kinds.length) return null;
  const piece = found.made ?? found.told ?? found.equal;
  if (MAY_MOVE.has(found.than) && !piece.split(' ').includes('height')) return null; // "20 mm higher than the shelf"
  // "As wide as the length" says itself which size of the other thing it is.
  const otherKinds = found.other.split(' ').some((t) => SIZE_KINDS.has(t)) ? null : kinds;
  let labels = labelled(part);
  let [first, second] = overallCompared(labels, found, asked) ?? [];
  if (!first) ({ labels, first, second } = sizesCompared(piece, found.other, kinds, otherKinds, part));
  // "80 percent of the upper arm" is about the lengths when the two have no other size.
  if (size && !kinds && !first && !second) ({ labels, first, second } = sizesCompared(piece, found.other, null, null, withLengthOfPiece(found.other, withLengthOfPiece(piece, part))));
  if (!first || !second || first.meant === second.meant) return null;
  const [[, p], [, other]] = [first.meant, second.meant];
  if (!sameKind(p, other) || mayShareThing(labels, first, second)) return null;
  const value = comparedValue(toBase(other.value, other.unit), size, found, w, fallbackUnit);
  const changed = value === null ? null : changedLine(first.meant, value / toBase(1, p.unit));
  const line = changed && { ...changed, label: withoutScrew(part.params[changed.param].label) };
  // Worked out from a guess it is no measurement, and as one it would scale the other guesses, also the one it came from.
  return line && other.source !== 'guess' ? { ...line, source: 'said' } : line;
}

// The sentences that report a measurement and name the size, without the opening that READING takes off. The # is the number.
const READER = new RegExp(`^(?:${TOOL}|according to|i|we|it ${SHOWS})(?= |')`); // "that measures 158" may be about anything
const CAME_OUT = ' came (?:out )?(?:at|to)';
const IT_READS = `(?:and )?(?:it|that)(?:${POINTED}| was|${CAME_OUT})`;
const JUST_ABOUT = '(?:(?:about|exactly|just|now|actually) )*';
const MEASURED_NAME = new RegExp(`^(?:and )?(?<name>(?:the|its) .+?)(?: ${IT_READS}|${POINTED}| are|${CAME_OUT}| as| at) ${JUST_ABOUT}#(?<after>.*)$`); // "the width, it's 58"
const MEASURED_FOR = new RegExp(`^${JUST_ABOUT}# for (?!an? )(?<name>.+)$`); // "158 for the length"
const MEASURED_IT = new RegExp(`^(?:(?:it )?${IT_READS} )?${JUST_ABOUT}#(?<after> .+)$`); // "158 long", "it and it's 158 long"
const CAME_OUT_AT = new RegExp(`^(?<name>(?:the|its) .+?)${CAME_OUT} ${JUST_ABOUT}#(?<after>.*)$`);

// "I measured the width, it's 58", "I get 158 for the length" and "the calipers say the wall is 2.4" as "the width is 58" and
// so on, read by quickEdit(), or null when anything else is said or no size is named.
function editAsMeasured(text, part, fallbackUnit, asked) {
  if (text.includes('?')) return null;
  const { words: w, sizes } = readSizes(words(text).join(' '));
  if (sizes.length !== 1) return null;
  const [{ unit, from, to }] = sizes;
  if (!unit && onlyFraction(w.slice(from, to))) return null;
  const said = [...w.slice(0, from), '#', ...w.slice(to)].join(' ').replace(REPLY, '');
  const opening = READER.test(said) ? READING.exec(said)?.[0] : null;
  const rest = said.slice(opening?.length ?? 0);
  const number = w.slice(from, to).join(' ');

  const chosen = opening && MEASURED_FOR.exec(rest)?.groups.name;
  if (chosen) {
    // "We've got two for the lid" may be about two screws.
    if (!unit && /\b(?:got|see|seeing)\b/.test(opening) && !chosen.split(' ').some((t) => NAMES_SIZE.has(t))) return null;
    return quickEdit(`${chosen} is ${number}`, part, fallbackUnit, asked);
  }
  if (!kindSaid(w, to) && !w.slice(to).every((t) => FILLER.has(t))) return null; // "2 mm too thick"
  const named = (opening ? MEASURED_NAME : CAME_OUT_AT).exec(rest)?.groups;
  if (named) return quickEdit(`${named.name} is ${number}${named.after}`, part, fallbackUnit, asked);
  const it = opening && !/\b(?:this|that)\b/.test(opening) && MEASURED_IT.exec(rest)?.groups;
  return it ? quickEdit(`it's ${number}${it.after}`, part, fallbackUnit, asked) : null;
}

// The words between the names of the sizes and the one number they share, and those that may be in a name.
const BEFORE_SHARED = new Set([...FILLER, 'both', 'all', 'each'].filter((t) => t !== 'and'));
const IN_NAME = new Set(['the', 'its', 'of']);

// "The width and height are both 50" as a line for each of the sizes named, each read by quickEdit(), or null when one
// of them is not clear. A kind of size at the end counts for every name: "the lid and the wall are 4 mm thick", "the lid and
// the wall thickness are 4 mm". With no kind said the sizes must be of one kind: "the wall and the hole are 8 mm" may be about others.
function sameForEach(text, part, fallbackUnit, asked) {
  if (text.includes('?')) return null;
  const { words: w, sizes } = readSizes(asStatement(text.split(COMMA).join(' and ')));
  if (sizes.length !== 1 || QUESTION.test(w.join(' '))) return null;
  const [{ from, to }] = sizes;
  const after = w.slice(to).filter((t) => t !== 'each');
  const kindAfter = kindSaid([...w.slice(0, to), ...after], to);
  if (!kindAfter && !after.every((t) => FILLER.has(t))) return null;
  const end = w.slice(0, from).findLastIndex((t) => !BEFORE_SHARED.has(t)) + 1;
  const names = bareSentence(w.slice(0, end)).replace(/^(?:make|set|change) /, '').replace(/^both /, '').split(/(?: and)+ /);
  if (names.length < 2) return null;
  const said = names.map((name) => name.split(' ').filter((t) => !IN_NAME.has(t)));
  if (said.some((name) => !name.length || name.some((t) => FILLER.has(t)))) return null;

  const labels = labelled(part);
  const last = said.at(-1);
  const kind = kindAfter ?? (last.length > 1 && SIZE_KINDS.has(last.at(-1)) ? last.at(-1) : null);
  const number = [...w.slice(from, to), ...(kindAfter ? after : [])].join(' ');
  const lines = names.map((name, i) => {
    const lacksKind = kind && !said[i].some((t) => SIZE_KINDS.has(t)) && !labelledJust(said[i], labels).length;
    if (lacksKind) said[i].push(kind);
    return quickEdit(`${name}${lacksKind && !kindAfter ? ` ${kind}` : ''} is ${number}`, part, fallbackUnit, asked);
  });
  if (!lines.every(Boolean) || new Set(lines.map((l) => l.param)).size < lines.length || new Set(lines.map((l) => l.unit)).size > 1) return null;
  const has = (list, t) => list.some((other) => sameButPlural(other, t));
  const labelOf = (i) => labels.find(([param]) => param === lines[i].param)[2];
  const saysKind = (name, i) => name.some((t) => SIZE_KINDS.has(t)) || labelOf(i).every((t) => isOverall(t) || has(name, t));
  const [first, ...others] = said.map((name, i) => [name, labelOf(i)].map((list) => list.find((t) => SIZE_KINDS.has(t))).find(Boolean));
  const oneKind = first && others.every((other) => other === first);
  // "The upper arm and the forearm are 150" gives two lengths, also when their labels do not say so.
  const areLengths = () => names.every((name, i) => quickEdit(`${name} is ${number} long`, part, fallbackUnit, asked)?.param === lines[i].param);
  if (!oneKind && !said.every(saysKind) && (kind || !areLengths())) return null;
  // "The base width and height" may mean the height of the base.
  const rest = labels.filter(([param]) => !lines.some((l) => l.param === param));
  const unclear = said.some((name) => {
    const more = said.flat().filter((t) => !has(name, t));
    return rest.some(([, , label]) => name.every((t) => has(label, t)) && more.some((t) => has(label, t)));
  });
  return unclear ? null : lines.map(stored);
}

// Half of a sentence that changes two sizes, with # for its number: what it is about and then the change, as in
// "make it | a bit longer", "the wall | thicker", "it's | too long" and "the hole | #".
const CHANGE_SAID = [GROWS, SHRINKS, TOO_LITTLE, TOO_MUCH, ROUNDER, DESCRIBES].flatMap(Object.keys).join('|');
const HALF = new RegExp(`^(?<lead>(?:.+? )??)(?<change>(?:(?:${A_BIT}|#(?: percent)?) )?(?:too )?(?:${CHANGE_SAID})(?: by #(?: percent)?)?|#)$`);
const HALF_VERB = /(?:^| )make |(?: should be| is| are|'s) $/;

// "Make it longer and wider", "make the lid taller and the wall thicker" or "make it a bit longer and 5 mm wider" as a line for
// each size, each read by quickEdit(), or null when one half is not clear. The second half takes over the verb and, when it names
// nothing, the thing and the "a bit" of the first. In "make it 5 mm longer and wider" the 5 mm may count for both, so that is not clear.
// Two halves with a number each are read by splitSizes().
function changedBoth(text, part, fallbackUnit, asked) {
  if (text.includes('?')) return null;
  const { words: w, sizes } = readSizes(bareSentence(words(asStatement(text))));
  const cuts = w.flatMap((t, i) => (t === 'and' && !sizes.some(({ from, to }) => i >= from && i < to) ? [i] : []));
  if (cuts.length !== 1 || sizes.length > 1) return null;
  const [size] = sizes;
  const isFirst = size?.from < cuts[0];
  const number = size && w.slice(size.from, size.to).join(' ');
  const heard = (from, to, numbered) => (numbered ? [...w.slice(from, size.from), '#', ...w.slice(size.to, to)] : w.slice(from, to)).join(' ');
  const first = HALF.exec(heard(0, cuts[0], size && isFirst))?.groups;
  const second = HALF.exec(bareSentence(heard(cuts[0] + 1, w.length, size && !isFirst).split(' ')).replace(/^(?:then|also) /, ''))?.groups;
  const verb = first && HALF_VERB.exec(first.lead)?.[0];
  if (!verb || !second) return null;

  let { lead } = second;
  if (!lead) {
    if (second.change === '#' || (isFirst && !second.bit)) return null;
    lead = first.lead + (first.bit && !second.bit && !second.change.includes('#') ? `${first.bit} ` : '');
  } else {
    // In "make the lid taller and make it wider" it may be the lid or all of it.
    const thing = first.lead.replace(HALF_VERB, '').trim();
    if (/\b(?:it|its|this|that|they|them|their)\b/.test(lead) && !WHOLE_PART.has(thing)) return null;
    if (!HALF_VERB.test(lead)) lead = verb.endsWith('make ') ? `make ${lead}` : `${lead.trim()}${verb === "'s " ? ' is ' : verb}`;
  }
  const lines = [first.lead + first.change, lead + second.change].map((half) => quickEdit(half.replace('#', number), part, fallbackUnit, asked));
  return lines.every(Boolean) && lines[0].param !== lines[1].param ? lines.map(stored) : null;
}

// The words between a size and the one that replaces it: "170, no, 180", "170 no wait 180", "170... I mean 180".
// A full stop is no such pause, as the sentence ends there, nor is the minus of "-4".
const PAUSE = '(?:[\\s,;–—…]|\\.{2,}|-(?!\\.?\\d))+';
const SLIP = new RegExp(`${PAUSE}(?:(?:um|uh|oh)${PAUSE})*(?:(?:no|wait|sorry|i mean|i meant|actually|or rather)${PAUSE}(?:(?:um|uh|oh)${PAUSE})*)+`, 'gi');

// "Make the length 170, no, 180" as "make the length 180": the last size said takes the place of the one before it, and
// the words around that one stay. The sentence as it was when more than a size follows, as in "170, no holes".
function withLastSize(text) {
  const slip = [...text.matchAll(SLIP)].at(-1);
  if (!slip) return text;
  const ahead = text.slice(0, slip.index);
  if (/[.!?]$/.test(ahead)) return text;
  // The pieces before a comma are other sizes, and stay as they are.
  const tail = ahead.split(COMMA).at(-1);
  const { words: w, sizes } = readSizes(equalsAsWord(tail));
  const { words: next, sizes: [last] } = readSizes(text.slice(slip.index + slip[0].length).replace(/(?:\s+(?:please|now|instead))+(?=\W*$)/i, ''));
  const old = sizes.at(-1);
  if (!old || last?.from !== 0) return text;

  const [behind, after] = [w.slice(old.to), next.slice(last.to)];
  if (behind.some((t) => /^(?:and|is|are)$/.test(t))) return text; // "the wall is 3 mm and the length actually 170"
  const sameWords = !after.length || after.join(' ') === behind.join(' ');
  if (!sameWords && (behind.length || !kindSaid(next, last.to))) return text;
  const [was, said] = [w.slice(old.from, old.to), next.slice(0, last.to)];
  if (!last.unit && onlyFraction(said) && !onlyFraction(was)) return text; // "3 mm, no, half" may be half of it
  if (!last.unit && old.unit) {
    const units = was.filter((t) => Object.hasOwn(UNIT_WORDS, t));
    if (units.length !== 1 || /^an?$/.test(said.at(-1))) return text; // "6 feet 2 inches, no, 3"
    said.push(units[0]);
  }
  const fixed = [...w.slice(0, old.from), ...said, ...(after.length ? after : behind)].join(' ');
  return withLastSize(`${ahead.slice(0, ahead.length - tail.length)} ${fixed}${text.includes('?') ? '?' : ''}`);
}

// The words around a sentence that add nothing to a size: "let's say the wall is 3 mm", "make the wall 3 mm for me then".
// After "and then" more is to come. The commas and the end mark stay, as they tell sizes apart and mark a question.
const SAY = /^((?:(?:okay|ok|so|um|uh|oh|and|now|actually|just|please|no|yeah|yes)[\s,.]+)*)(?:let['’]?s\s+)?(?:(?:just|now)\s+)?say[\s,:]+/i;
const ENDING = /(?<!\b(?:and|or|but)[\s,]*)(?:[\s,]+(?:for\s+(?:me|now)|then|again|please|now))+(?=[\s,.!?]*$)/i;
function withoutExtras(spoken) {
  const text = spoken.replace(SAY, '$1');
  return againCounts(text) ? text : text.replace(ENDING, '');
}

// "Half as big again" is one and a half times as big, and "make the wall thinner again" may ask for the size it had before.
function againCounts(text) {
  const w = words(text);
  if (!w.includes('again')) return false;
  if (w.some((t, i) => t === 'as' && w[i + 2] === 'again')) return true;
  return w.some((t) => Object.hasOwn(GROWS, t) || Object.hasOwn(SHRINKS, t) || /^(?:further|farther|closer|rounder|softer|sharper|round|rounded|sharp)$/.test(t)) && !readSizes(text).sizes.length;
}

// "Put the length back to 150" as "set the length to 150", and "bring the length back up to 150" as "bring the length up to 150".
// "Set the back to 150" is about the back itself, and so may "set the wall back to 4" be when there is a "Back wall thickness".
const BACK_TO = /\b(?:put|set|change|bring)\s+(?<name>(?:(?!\b(?:and|then|put|set|change|bring|make)\b)[^\d,.;:!?])+?)(?<!\b(?:the|its|left|right|at|on|of))\s+back\s+(?<way>(?:up|down)\s+)?(?=to\s)/gi;
function withoutBack(text, part) {
  return text.replace(BACK_TO, (all, name, way) => {
    const named = words(name).filter((t) => !FILLER.has(t));
    if (labelled(part).some(([, , label]) => label.includes('back') && named.every((t) => label.some((other) => sameButPlural(other, t))))) return all;
    return `${way ? 'bring' : 'set'} ${name} ${way ?? ''}`;
  });
}

// Words at the end of a name that are no thing of their own: "the top" of a "Table top" may be a side of it.
const NO_NOUN = new Set([...FILLER, ...NAMES_SIZE, ...[TOO_MUCH, TOO_LITTLE, GROWS, SHRINKS, UNIT_WORDS, ONES, TENS].flatMap(Object.keys),
  'top', 'bottom', 'left', 'right', 'front', 'back', 'side', 'end', 'middle', 'inside', 'outside']);

// What the part is called, each as a list of words: its name in full, and the last word of it that counts, as "box" for "Hinged box".
// None that a step, a group or the label of a size has too, as it may mean only that piece, and none before the part is named.
function ownNames(part) {
  if (!part.name || part.name === emptyPart().name) return [];
  const full = spokenWords(part.name);
  if (['the', 'this'].includes(full[0])) full.shift();
  const isClear = (name) => name.length > 1 || (/^\p{L}{2,}$/u.test(name[0] ?? '') && !NO_NOUN.has(name[0]));
  const others = [...part.features.flatMap((f) => [f.id, f.label, f.group]), ...Object.values(part.params).map(namesIn(part))]
    .map((text) => spokenWords(String(text ?? '').replaceAll('_', ' ')));
  const isTaken = (name) => others.some((other) => name.every((t) => other.some((o) => sameButPlural(o, t))));
  return [full, nameWords(part.name).slice(-1)].filter((name) => isClear(name) && !isTaken(name));
}

// The sentence with "the part" for the part's own name: "the stapler is 160 mm long" as "the part is 160 mm long".
function withoutOwnName(spoken, part) {
  const names = ownNames(part).map((name) => name.join('[^\\p{L}\\p{N}]+'));
  return names.length ? spoken.replace(new RegExp(`\\b(?:the|this)\\s+(?:${names.join('|')})(?=['’]s\\s|(?![\\p{L}\\p{N}'’-]))`, 'giu'), 'the part') : spoken;
}

// The openings of someone who is still deciding, ahead of a size: "how about 3 mm walls", "let's try a 3 mm wall", "what if the wall was 3 mm".
// A question mark after those that ask is part of the wish. The other ones are no question by themselves, so there it stays.
const STILL = '(?:(?:just|please|now|actually)\\s+)*';
const TRYING = `^(?<lead>(?:(?:${POLITE}|no|oh|well)${GAP})*)`;
const TRIES = new RegExp(`${TRYING}(?:(?<asks>(?:how|what)\\s+about|(?:can|could)\\s+we\\s+${STILL}(?:try|do))|(?:let['’]?s\\s+)?${STILL}(?:try|do|go\\s+for))[\\s,]+(?=\\S)`, 'i');
const MAKES_SURE = new RegExp(`${TRYING}make\\s+sure\\s+(?:that\\s+(?=(?:the|its?|there|this|that|all|both)\\b))?`, 'i');
const WHAT_IF = new RegExp(`${TRYING}what\\s+if\\s+(?=[^?]*\\b(?:was|were)\\b)`, 'i');
const CAN_BE = new RegExp(`${TRYING}(?<name>(?:the|its?|this|that|these|those|all|both)\\b[^,.;:!?]*?)\\s+can\\s+be\\b`, 'i');
// "How about 3 mm walls, would that hold?" does ask something.
const ASKS_MORE = /[,.;:!?]\s*(?:(?:and|or|but|so)\s+)?(?:is|are|will|would|can|could|does|do|should|how|what|why)\b/i;

// Such a sentence in the words of a clear wish, or as it was. What names no size there, or may be a new thing, is not clear after it either.
function withoutTrying(spoken) {
  const text = spoken.replace(CORRECTING_START, '');
  const asWish = (rest) => (ASKS_MORE.test(rest) ? null : rest.replace(/[\s?]+$/, ''));
  const tries = TRIES.exec(text);
  if (tries) {
    const said = text.slice(tries[0].length);
    const rest = tries.groups.asks ? asWish(said) : said;
    // A bare "do" is no opening: "do 3 mm walls fit".
    return rest === null || /^\s*do\s/i.test(text.slice(tries.groups.lead.length)) ? spoken : `${tries.groups.lead}let's go with ${rest}`;
  }
  const whatIf = WHAT_IF.exec(text);
  if (whatIf) {
    const rest = asWish(text.slice(whatIf[0].length));
    return rest === null ? spoken : whatIf.groups.lead + rest.replace(/\b(?:was|were)\b/gi, 'should be');
  }
  const plain = text.replace(MAKES_SURE, '$<lead>');
  return plain.includes('?') ? spoken : plain.replace(CAN_BE, '$<lead>$<name> should be');
}

// "That wall", "this wall" and "those walls" as "the wall" and "the walls". In "that is" and "this 3 mm wall" no name follows.
const POINTED_NAME = new RegExp(`\\b(?:this|that|these|those)\\s+(?=${NAMED})`, 'gi');

// The lines for a sentence that points at a thing, or null when another size has the same name in it, as either may be meant.
function editsPointed(spoken, part, fallbackUnit, asked) {
  const plain = spoken.replace(POINTED_NAME, 'the ');
  const lines = plain === spoken ? null : editsAsSaid(plain, part, fallbackUnit, asked);
  return lines?.some((l) => hasOthers(l.param, part)) ? null : lines;
}

// The sentences that name a size only by the value it has now, with # for both numbers.
const NEW_FOR_OLD = /^(?:(?:make|set) (?:it|this|that)(?: to)?|(?:let's )?(?:go with|use)|(?:it|this|that) (?:should|must|has to|needs to) be) # (?:instead of|rather than|(?:and )?not) (?:the )?#$/;
const OLD_TO_NEW = /^(?:change (?:(?:it|this|that) )?(?:from )?(?:the )?# (?:in)?to #|(?:make|set|turn) the # (?:(?:in)?to )?#|the # (?:should|must|has to|needs to) be #)$/;

// The line for "make it 100 instead of 80" or "change the 80 to 100" when exactly one size reads 80 on the page, or null.
// Sizes are shown in `shownIn`, or each in its own unit when that is null.
function editByValue(spoken, part, shownIn) {
  const { words: w, sizes } = readSizes(withLastSize(withoutExtras(spoken.replace(CORRECTING_START, ''))));
  if (sizes.length !== 2) return null;
  const [first, second] = sizes;
  const said = bareSentence([...w.slice(0, first.from), '#', ...w.slice(first.to, second.from), '#', ...w.slice(second.to)]);
  const [start, asks] = PLEASE.exec(said);
  if (spoken.includes('?') && !asks) return null;
  const sentence = said.slice(start.length);
  const newFirst = NEW_FOR_OLD.test(sentence);
  if (!newFirst && !OLD_TO_NEW.test(sentence)) return null;

  const { was, wanted } = oldAndNew(w, ...(newFirst ? [second, first] : [first, second]));
  if (was.sizes.length !== 1 || wanted.sizes.length !== 1) return null; // "from one sixty to 5 inches"
  const [[old], [next]] = [was.sizes, wanted.sizes];
  const reads = ([, p]) => {
    if (old.unit && wrongKind(p, old.unit)) return false;
    const { value, unit } = shownSize(p, old.unit ?? shownIn);
    return formatSize(value, unit) === formatSize(old.value, unit);
  };
  const fits = Object.entries(part.params).filter(reads);
  if (fits.length !== 1 || !(next.value > 0)) return null;

  const [[name, p]] = fits;
  const unit = next.unit ?? shownSize(p, shownIn).unit;
  if (wrongKind(p, unit) || (!p.unit && !Number.isInteger(next.value))) return null;
  // "Half" may be half of it, and "two fifty" 2.50 inches.
  if (!next.unit && (onlyFraction(wanted.words) || (saysHundreds(wanted.words, 0) && isLength({ unit }) && !HUNDREDS_IN.has(unit)))) return null;
  return { param: name, value: next.value, unit, source: 'said', label: withoutScrew(p.label) };
}

// Every size in a sentence that names one or more, as a list of lines, each read by quickEdit().
// "160 by 40 by 30" is read by overallSizes(), and "the slot is 6 by 40" by sizesOfThing().
// "Make the width half the length" and "make it as wide as it is long" are read by sizeByOther(),
// and so are "20 mm shorter than the post" and "half as long as the post".
// "Swap the length and the width" is read by swappedSizes().
// "The inside wall height" is the "Wall height (inside)", see readWithNotes().
// "The width and height are both 50" is read by sameForEach().
// "Make it a bit longer and 5 mm wider" is read by changedBoth().
// "I measured the width, it's 58" is read by editAsMeasured().
// "Make it a bit wider and taller" is taken apart by splitChanges().
// Words such as "roughly" and "I think" are read by withoutDoubt(), and those that add nothing are dropped by withoutExtras().
// "170, no, 180" is read by withLastSize(), ahead of all of these.
// A start such as "sorry" or "no wait" is left out, and the "back" of "put the length back to 150" by withoutBack().
// It is all or nothing: when any piece is not clear, or two name the same size, this is null and Claude gets the sentence.
// What is not clear as it was said is read once more with "the part" for the part's own name, see withoutOwnName().
// "How about 3 mm walls?" and the like are read once more as a clear wish, see withoutTrying(), and "that wall" as "the wall", see editsPointed().
// "Change the 80 to 100" names a size only by its value on the page, which shows sizes in `shownIn`, see editByValue().
// "Keep the width at 80" and "the width stays as it is" hold on to a size, see sizeHeld().
// After a yes or no `question` that is not about these sizes, "yeah" is its answer, so Claude gets that sentence too.
export function quickEdits(said, part, fallbackUnit = 'mm', asked = [], question = '', shownIn = fallbackUnit) {
  return readWithNotes(said, part, (known, text) => quickEditsIn(text, known, fallbackUnit, asked, question, shownIn));
}

function quickEditsIn(said, part, fallbackUnit, asked, question, shownIn) {
  const start = reactingStart(said);
  const spoken = withFullIs(said.slice(start.length));
  const wish = withoutTrying(spoken);
  let lines = null;
  for (const text of new Set([spoken, wish, withoutOwnName(wish, part)])) lines ??= editsAsSaid(text, part, fallbackUnit, asked);
  lines ??= editsPointed(wish, part, fallbackUnit, asked);
  const byValue = lines ? null : editByValue(wish, part, shownIn);
  if (byValue) lines = [byValue];
  lines ??= sizeHeld(wish, part, fallbackUnit, asked);
  return lines && answersYesNo(start, question) && !lines.some((l) => asked.includes(l.param)) ? null : lines;
}

function editsAsSaid(spoken, part, fallbackUnit, asked) {
  const said = withLastSize(withoutExtras(withoutBack(spoken.replace(CORRECTING_START, ''), part)));
  const text = withoutDoubt(equalsAsWord(uncounted(said)));
  if (changesInstead(text)) return null;
  const one = quickEdit(text, part, fallbackUnit, asked) ?? editAsMeasured(text, part, fallbackUnit, asked);
  if (one) return [one];
  const overall = overallSizes(text, part, fallbackUnit, asked);
  if (overall) return overall;
  const ofThing = sizesOfThing(text, part, fallbackUnit);
  if (ofThing) return ofThing;
  const byOther = sizeByOther(said, part, fallbackUnit, asked); // a typed "length = width" may be meant to hold from then on
  if (byOther) return [byOther];
  const swapped = swappedSizes(said, part);
  if (swapped) return swapped;
  const same = sameForEach(text, part, fallbackUnit, asked);
  if (same) return same;
  if (text.includes('?')) return null;
  const changes = splitChanges(text, part);
  if (changes) return editsOfPieces(changes, part, fallbackUnit, asked);
  const both = readSizes(text).sizes.length ? changedBoth(text, part, fallbackUnit, asked) : null; // without a number, splitChanges() has the say
  if (both) return both;
  const pieces = splitSizes(text);
  if (!pieces) return null;
  // In "the hole is 8 mm and 5 mm from the edge" it is not clear what each size is about.
  if (pieces.some((p) => {
    const { words: w, sizes } = readSizes(asStatement(p.text));
    return edgeSaid(w, sizes[0]);
  })) return null;
  // "Two more ribs and two holes" may mean two more holes as well.
  const counted = pieces.map((p) => p.text.replace(LEAD, '')).filter((said) => readSizes(said).sizes[0].from === 0);
  if (new Set(counted.map((said) => /\b(?:more|fewer|less)\b/.test(said))).size > 1) return null;
  // A unit given once counts for the bare numbers after it. With two units, or another one than
  // the page has only after the number, it is not clear what a bare number is in. Nor is it after thousandths of an inch.
  const units = new Set(pieces.flatMap((p) => p.units));
  const [unit = fallbackUnit] = units;
  const given = pieces.findIndex((p) => p.units.length);
  if (pieces.some((p, i) => p.bare && (units.size > 1 || units.has('thou') || (i < given && unit !== fallbackUnit)))) return null;
  return editsOfPieces(pieces.map((p) => p.text), part, unit, asked);
}

// The lines for sentences with one size each, or null when one is not clear or two name the same size.
function editsOfPieces(texts, part, unit, asked) {
  const read = (asked) => {
    const lines = texts.map((text) => quickEdit(text, part, unit, asked));
    return lines.every(Boolean) && new Set(lines.map((l) => l.param)).size === lines.length ? lines.map(stored) : null;
  };
  const lines = read(asked);
  if (lines || !asked.length) return lines;
  // "It's 160 long and 60 wide" is about what Claude asked when one of the two answers it.
  const all = read([]);
  return all?.some((l) => asked.includes(l.param)) ? all : null;
}

// The ways to correct the size that was just changed, which is the # in them: "no, 4 mm", "actually 5 mm", "make that 5 mm".
const CORRECTS = /^(?:(?:okay|ok|so|um|uh|oh|wait|and|now|just|please) )*(?:(?:(?:no|actually|sorry|i mean|i meant)(?: (?:um|uh|oh|wait))* )+(?:(?:make (?:that|it)|change (?:that|it) to) )?|(?:make (?:that|it)|change (?:that|it) to) )#(?: (?:please|now|instead))*$/;

// The line that sets the size `name`, changed just before, to the new number in a short correction, or null when anything else is said.
export function correctedSize(spoken, part, fallbackUnit, name) {
  if (spoken.includes('?') || !Object.hasOwn(part.params, name ?? '')) return null;
  const { words: w, sizes } = readSizes(withoutExtras(spoken));
  if (sizes.length !== 1) return null;
  const [{ value, unit, from, to }] = sizes;
  if (!(value > 0) || !CORRECTS.test([...w.slice(0, from), '#', ...w.slice(to)].join(' '))) return null;
  if (!unit && onlyFraction(w.slice(from, to))) return null; // "make it half"
  const p = part.params[name];
  if (unit ? wrongKind(p, unit) : !p.unit && !Number.isInteger(value)) return null;
  return saidLine(name, sizes[0], w, part, fallbackUnit);
}

// What a correction after this sentence is about, when it gave `lines`: the name of the size, and the unit a bare number is in then.
// Null after more than one size, and when the number said was not the size itself: after "1 mm thicker" or a radius
// for a size kept as a diameter, "no, 2 mm" is not the new size either. After "add a rib", "no, two" is not the new count.
export function correctable(spoken, lines, fallbackUnit) {
  if (lines.length !== 1) return null;
  const [{ param: name, value, unit }] = lines;
  const { words: w, sizes } = readSizes(spoken);
  if (!sizes.length && w.includes('add')) return null;
  const isNew = sizes.length === 1 && wrongBefore(w, sizes[0]);
  if (sizes.length && ((!isNew && saysAmount(w)) || !sizes.some((size) => size.value === value))) return null;
  return { name, unit: sizes.length && unit ? unit : fallbackUnit };
}

// The short sentences that go on with the change made just before: "a bit more", "even longer", "still too thin".
const GOES_ON = [
  new RegExp(`^(?:(?:make (?:it|that) )?even |${A_BIT} )?(?<word>more|${WORD_FIRST}|${Object.keys(ROUNDER).join('|')})$`),
  new RegExp(`^(?:(?:it|that)(?:'s| is) )?still(?: ${A_BIT})? too (?<wrong>\\w+)$`),
];
// And those that take part of it back.
const GOES_BACK = new RegExp(`^(?:(?:${A_BIT} )?(?<less>less)|not (?:quite )?(?:that|so) much)$`);

// What such a sentence says, or null when it says anything else.
function stepSaid(spoken) {
  if (spoken.includes('?')) return null;
  const sentence = bareSentence(words(withoutExtras(spoken)));
  const back = GOES_BACK.exec(sentence)?.groups;
  if (back) return { back: true, less: Boolean(back.less) };
  return GOES_ON.map((pattern) => pattern.exec(sentence)?.groups).find(Boolean) ?? null;
}

// Whether "longer" or "too short" asks to go on the way this size went, and is about its kind of size.
function goesOn({ word, wrong }, [name, p, label], grows) {
  if (word === 'more') return true;
  if (Object.hasOwn(ROUNDER, word ?? '')) return ROUNDER[word] === grows && isRounding([name, p, label]);
  const [up, down, said] = wrong ? [TOO_LITTLE, TOO_MUCH, wrong] : [GROWS, SHRINKS, word];
  const kinds = grows ? up : down;
  return Object.hasOwn(kinds, said) && (!kinds[said].length || kinds[said].some((k) => label.includes(k)));
}

// The step that `spoken` made when it gave this one line: the size, which way it went (1 or -1) and by how much, in mm or degrees.
// `was` is the size before it, and `last` the step before. After "a little less" the way stays that of the step it took back from.
// It is `unclear` when a size was made smaller by its number: "a bit more" after "make the wall 2 mm" may ask for a thicker wall.
export function stepMade(spoken, line, was, last) {
  const moved = toBase(line.value, line.unit) - toBase(was.value, was.unit);
  if (Math.abs(moved) < 1e-6) return null;
  const on = last?.name === line.param && stepSaid(spoken);
  const { words: w, sizes } = readSizes(spoken);
  const unclear = !on && moved < 0 && sizes.length > 0 && !saysAmount(w);
  return { name: line.param, way: on ? last.way : Math.sign(moved), by: Math.abs(moved), unclear };
}

// The line for "a bit more", "even longer" or "a little less" right after the step `last`, or null. Going on takes the same step
// again, or a small one after "a bit", and going back undoes half of it. It is never a count.
export function steppedSize(spoken, part, { name, way, by, unclear }) {
  const said = stepSaid(spoken);
  const size = labelled(part).find(([param]) => param === name);
  if (!said || !size || !Object.hasOwn(FINE_STEP, size[1].unit)) return null;
  if (unclear && (said.less || said.word === 'more')) return null;
  if (!said.back && !goesOn(said, size, way > 0)) return null;
  const { value, unit } = size[1];
  const step = by / (MM[unit] ?? 1);
  if (said.back) {
    const fine = FINE_STEP[unit];
    const half = step / fine > 2 - 1e-6 ? Math.round(+(step / 2 / fine).toFixed(6)) * fine : step / 2;
    return changedLine(size, value - way * half);
  }
  const small = said.bit ? Math.abs(someMore(value, unit, SOME_PERCENT.bit, way > 0) - value) : step;
  return changedLine(size, value + way * Math.min(small, step)); // "a bit more" is never more than the step before
}

// "Yes, the length and the width are right", with nothing before or after it. A bare "that's right" names no size.
const CONFIRMS = /^(?:(?:okay|ok|so|um|uh|and|now|actually|yes|yeah|yep) )*(?<both>both (?=the |its ))?(?<names>.+) (?:is|are(?: all)?) (?:(?:exactly|just) )?(?:right|correct)$/;
// The names that stand for every size: "all the sizes", "the guesses", "every measurement".
const EVERY_SIZE = /^(?:(?:all (?:of )?)?(?:(?:the|its) )?(?:guessed )?(?:sizes|guesses|measurements|dimensions)|(?:every|each) (?:guessed )?(?:size|guess|measurement|dimension))$/;
const NAME_JOINS = new Set(['the', 'its', 'of', 'a', 'an', 'to', 'at']);

// The sizes with just these words as their label.
const labelledJust = (said, labels) => labels.filter(([, , label]) => label.length === said.length && label.every((t) => said.includes(t)));
const wordsOfName = (name) => name.split(' ').filter((t) => !NAME_JOINS.has(t));

// The one size a name means, by its label as in quickEdit(), or null. No number helps to tell here, so
// "the hole" is clear only when a single size is about a hole.
function sizeConfirmed(name, labels) {
  const said = wordsOfName(name);
  if (!said.length) return null;
  if (!said.some((t) => SIZE_KINDS.has(t)) && labels.filter(([, , label]) => said.every((t) => label.some((other) => sameButPlural(other, t)))).length > 1) return null;
  const exact = labelledJust(said, labels);
  const fits = exact.length ? exact : sizesNamed(labels, said, (t) => GENERAL.has(t), false);
  return fits.length === 1 ? fits[0] : null;
}

// The ways to ask for the size from before without its number: "put the length back", "change the wall back to what it was",
// "make the length what it was before". Without a `value` in it the sentence may be about a place, as in "set the shelf back".
const PLEASE = new RegExp(`^(?:(?:${POLITE}|no|oh) )*(?<asks>(?:(?:can|could|would) you|(?:can|could) we|i(?: want|'d like| would like)(?: you)? to) (?:(?:just|please|now) )*)?`);
const IT_WAS = '(?:it|they) (?:was|were|used to be|had been)';
const SIZE_BACK = new RegExp(`^(?:put|set|change|bring|make) (?<name>.+?) (?:(?:back )?(?:to )?(?:(?<value>what ${IT_WAS}|(?:the|its|their) (?:old|previous|last|former) (?:size|value))|how ${IT_WAS}|the way ${IT_WAS})(?: before)?|back)$`);

// The line that gives the size named in such a sentence the value it had before its last change, or null when it says
// anything else, when the name fits no size or several, or when the size never changed. `past` holds the undo steps, the newest last.
export function sizeBefore(spoken, part, past) {
  return readWithNotes(spoken, part, (known, text) => sizeBeforeIn(text, known, past));
}

function sizeBeforeIn(spoken, part, past) {
  const said = words(withoutExtras(spoken.replace(CORRECTING_START, ''))).join(' ');
  const [start, asks] = PLEASE.exec(said);
  const { name, value } = SIZE_BACK.exec(said.slice(start.length))?.groups ?? {};
  if (!name || (spoken.includes('?') && !asks)) return null;
  if (!value && !name.split(' ').some((t) => NAMES_SIZE.has(t))) return null;
  const [param, now] = sizeConfirmed(name, labelled(part)) ?? [];
  if (!param) return null;
  for (const version of past.toReversed()) {
    if (version.partEnds) return null; // from here on it is another part
    const old = Object.hasOwn(version.params, param) ? version.params[param] : null;
    if (!old || Math.abs(toBase(old.value, old.unit) - toBase(now.value, now.unit)) < 1e-6) continue;
    // The source stays as it is: a guess put back is no measurement, which would scale the other guesses.
    return wrongKind(now, old.unit) ? null : { param, value: old.value, unit: old.unit, source: now.source, label: withoutScrew(now.label) };
  }
  return null;
}

// The ways to hold on to a size, where # is a number: "keep the width at 80", "leave the wall as it is", "the width should stay 80".
// "Keep a wall at 3" may be about a new one.
const AS_NOW = '(?:as|the way|how|what) (?:it|they) (?:is|are)(?: (?:right )?now)?|as is|the same|alone';
const HELD_AT = `(?:(?:at|to) )?(?:(?:about|exactly) )?(?:(?<size>#(?: (?:in )?(?:${[...KINDS, ...Object.keys(DESCRIBES)].join('|')}))?)|${AS_NOW})$`;
const HOLDS = [
  new RegExp(`^(?:let's (?:just )?)?(?:keep|leave|hold) (?!an? )(?<name>.+?) ${HELD_AT}`),
  new RegExp(`^(?<name>(?:it|(?:the|its|this|that|these|those) .+?)) (?:(?:should|must|can|will|has to|have to|needs? to) )?(?:stays?|remains?) ${HELD_AT}`),
];

// The line for such a sentence, which makes a guess a size they gave, or null when more is said or not exactly one size fits.
// The size is the one that "make the width 80" changes. Without a number that is tried with the value each size has now, and the name
// must say a kind of size or be the whole label, as "leave the lid as it is" is about all of the lid.
function sizeHeld(spoken, part, fallbackUnit, asked) {
  const { words: w, sizes } = readSizes(withoutDoubt(withLastSize(withoutExtras(spoken))));
  if (sizes.length > 1) return null;
  const [size] = sizes;
  const said = size ? [...w.slice(0, size.from), '#', ...w.slice(size.to)].join(' ') : w.join(' ');
  const [start, asks] = PLEASE.exec(said);
  if (spoken.includes('?') && !asks) return null;
  const held = HOLDS.map((pattern) => pattern.exec(said.slice(start.length))?.groups).find(Boolean);
  if (!held) return null;
  if (held.size) {
    const number = w.slice(size.from, size.to);
    if (!size.unit && onlyFraction(number)) return null; // "keep the width at half"
    const line = quickEdit(`make ${held.name} ${held.size.replace('#', number.join(' '))}`, part, fallbackUnit, asked);
    return line && [line];
  }
  const labels = labelled(part);
  if (!held.name.split(' ').some((t) => NAMES_SIZE.has(t)) && !labelledJust(wordsOfName(held.name), labels).length) return null;
  const fits = labels.filter(([param, { value, unit }]) => quickEdit(`make ${held.name} ${value} ${unit}`, part, fallbackUnit)?.param === param);
  return fits.length === 1 ? fits.map(([param, { value, unit, label }]) => ({ param, value, unit, source: 'said', label: withoutScrew(label) })) : null;
}

// The guesses that a sentence such as "the wall thickness is right" confirms, as lines with the values they have.
// "All the sizes are right" confirms every guess, unless a size is called just that.
// Null when it says anything else, when a name fits no size or more than one, or when none of them is a guess.
export function guessesConfirmed(spoken, part) {
  return readWithNotes(spoken, part, (known, text) => guessesConfirmedIn(text, known));
}

function guessesConfirmedIn(spoken, part) {
  if (spoken.includes('?')) return null;
  const { both, names } = CONFIRMS.exec(words(spoken.replaceAll(',', ' and ')).join(' '))?.groups ?? {};
  if (!names) return null;
  const labels = labelled(part);
  const every = !both && EVERY_SIZE.test(names) && !labelledJust(wordsOfName(names), labels).length;
  const sizes = every ? labels : names.split(/(?: and)+ /).map((name) => sizeConfirmed(name, labels));
  if (!sizes.every(Boolean)) return null;
  const lines = [...new Set(sizes)].filter(([, p]) => p.source === 'guess').map(([param, { value, unit, label }]) => ({ param, value, unit, source: 'said', label }));
  return lines.length ? lines : null;
}

// The sentences that change the size of the whole part, where # is a number and % a percentage. Each gives
// the factor for a number n, or null when it may mean something else, as "scale it by 10 percent" does.
const WHICH_SIZE = '(?:(?:current|present|original|overall) )?size';
const THE_SIZE = `(?:of )?(?:(?:the|its) )?${WHICH_SIZE}`;
const IS = "(?: is| should be|'s)?";
const less = (n) => 1 - n / 100;
const more = (n) => 1 + n / 100;
const WHOLE_BY = [
  [new RegExp(`^(?:make )?(?<piece>.+?)${IS} (?:(?<times># times)|#) (?:as (?:big|large)|${THE_SIZE})$`), (n, { times }) => (times || n < 1 ? n : null)],
  [new RegExp(`^(?:make )?(?<piece>.+?)${IS} % (?:as (?:big|large)|${THE_SIZE})$`), (n) => n / 100],
  [new RegExp(`^(?:make )?(?<piece>.+?)${IS} (?:% (?<word>bigger|larger|smaller)|(?<by>bigger|larger|smaller) by %)$`), (n, { word, by }) => ((word ?? by) === 'smaller' ? less(n) : more(n))],
  [/^(?:enlarge|increase) (?<piece>.+?) by %$/, more],
  [/^(?:shrink|reduce|decrease) (?<piece>.+?) by %$/, less],
  [/^scale (?<piece>.+?) (?<way>up|down) (?:by )?%$/, (n, { way }) => (way === 'up' ? more(n) : less(n))],
  [/^scale (?<piece>.+?)(?: (?<way>up|down))? to %$/, (n, { way }) => (way && (way === 'up') !== n > 100 ? null : n / 100)],
  [/^scale (?<piece>.+?) by #(?: times)?$/, (n) => n],
  [/^scale (?<piece>.+?) up (?:by #(?: times)?|# times)$/, (n) => (n > 1 ? n : null)],
  [/^scale (?<piece>.+?) down (?:by #(?: times)?|# times)$/, (n) => (n > 1 ? 1 / n : n === 0.5 ? n : null)],
  [/^(?:scale (?<piece>.+?)(?: down)? to|(?:shrink|reduce) (?<other>.+?) (?:by|to)) #$/, (n) => (n === 0.5 ? n : null)],
];
const WHOLE_TIMES = new RegExp(`^(?<verb>double|triple|halve) (?:(?<size>(?:the|its) ${WHICH_SIZE})|(?:the ${WHICH_SIZE} of )?(?<piece>.+))$`);
// The end of "make it 10% bigger all round". It goes before the sizes are read, as the "in" of "by two in every direction" would be inches.
const EVERYWHERE = /[\s,]+(?:all[\s-]+(?:a?round|over)|overall|in\s+(?:every\s+direction|all\s+directions))(?=[\s,.!?]*$)/i;
const withoutEverywhere = (spoken) => withoutExtras(withoutExtras(spoken).replace(EVERYWHERE, ''));
// Those without a number, besides the ones in BY_SOME_MORE: "scale it up a bit", "shrink it".
const WHOLE_BY_SOME = [
  new RegExp(`^scale (?<piece>.+?) ${HOW_MUCH} (?<way>up|down)$`),
  new RegExp(`^scale (?<piece>.+?) (?<way>up|down)${SOME}$`),
  new RegExp(`^(?<way>enlarge|shrink) (?<piece>.+?)${SOME}$`),
];

// Whether these words mean the whole part. Its own name does too, unless a step or a piece has the same one.
export function isWhole(piece, part) {
  if (WHOLE_PART.has(piece) || ['this', 'everything', 'its size'].includes(piece)) return true;
  const plainName = (text) => words(String(text ?? '').replaceAll('_', ' ')).join(' ').replace(/^(?:the|this) /, '');
  const name = plainName(piece);
  return name !== '' && name === plainName(part.name) && !part.features.some((f) => [f.id, f.label, f.group].some((other) => plainName(other) === name));
}

// The factor for "make it bigger", "it is a bit too big" or "scale it down", by the same shares as for a single size, or null.
function wholeBySome(sentence, part) {
  const { piece, bit, lot, even, way, word, wrong } = [...WHOLE_BY_SOME, ...BY_SOME_MORE].map((pattern) => pattern.exec(sentence)?.groups).find(Boolean) ?? {};
  const said = way ?? word ?? wrong;
  if (even) return null; // "make it even bigger" goes on with the size changed just before, which may be of one piece
  if (!said || !(way || ANY_KIND.has(said)) || !isWhole(piece, part)) return null;
  const grows = way ? ['up', 'enlarge'].includes(way) : Object.hasOwn(wrong ? TOO_LITTLE : GROWS, said);
  return (grows ? more : less)(somePercent({ bit, lot }, grows));
}

// The factor in a sentence that makes the whole part bigger or smaller and says nothing else, or null:
// 2 for "the whole thing is twice as big", 0.8 for "make it 20 percent smaller" and for "make it smaller".
export function wholeFactor(spoken, part) {
  if (spoken.includes('?') || !part.features.length) return null;
  const { words: w, sizes } = readSizes(asStatement(withoutEverywhere(spoken)).replace(/\btwice\b/gi, 'two times').replace(/\bby a factor of\b/gi, 'by'));
  const [size] = sizes;
  if (sizes.length > 1 || size?.unit) return null;
  if (!size) {
    const sentence = bareSentence(w);
    const { verb, size: theSize, piece } = WHOLE_TIMES.exec(sentence)?.groups ?? {};
    const isOneSize = theSize === 'the size' && labelled(part).some(([, , label]) => label.join(' ') === 'size');
    return verb && (theSize ? !isOneSize : isWhole(piece, part)) ? TIMES[verb] : wholeBySome(sentence, part);
  }
  const percent = w[size.to] === 'percent';
  const said = bareSentence([...w.slice(0, size.from), percent ? '%' : '#', ...w.slice(size.to + (percent ? 1 : 0))]).replace(ROUGH_WAY, '');
  for (const [pattern, factorOf] of WHOLE_BY) {
    const found = pattern.exec(said)?.groups;
    if (!found || !isWhole(found.piece ?? found.other, part)) continue;
    const factor = factorOf(size.value, found);
    return factor > 0 && Math.abs(factor - 1) > 1e-6 ? +factor.toPrecision(12) : null;
  }
  return null;
}

// Whether a sentence that wholeFactor() reads may be about one piece just as well, as it only says "double the size" or "halve its size".
export function saysOnlySize(spoken) {
  const { size } = WHOLE_TIMES.exec(bareSentence(words(asStatement(withoutEverywhere(spoken)))))?.groups ?? {};
  return Boolean(size) && !words(spoken).includes('overall');
}

// Whether a sentence named or changed just one size or piece. `was` is the part from when it was said, and `part` as it is now.
// What the first words about a part made is no change, and neither is the only step there is a piece of it.
// Not for a sentence that resized the whole part on the spot, as that may have changed the only size there is.
export function aboutOne(spoken, was, part) {
  if (!was.features.length) return false;
  const said = words(spoken);
  const found = new Map(); // the steps that each word means, by the last word of their names: "the hole" for a "Mounting hole"
  for (const t of said) {
    const isNamed = (name) => sameButPlural(words(String(name ?? '').replaceAll('_', ' ')).findLast((other) => !/^\d+$/.test(other)), t);
    const steps = was.features.filter((f) => [f.id, f.label, f.group].some(isNamed)).map((f) => f.id);
    if (steps.length && steps.length < was.features.length) found.set(t, steps);
  }
  // "The hole in the lid" is the hole, when that is a step of the lid.
  const lists = new Map([...found.values()].map((steps) => [steps.join(), steps]));
  const pieces = [...lists.values()].filter((steps) => ![...lists.values()].some((other) => other.length < steps.length && other.every((id) => steps.includes(id))));
  const sizes = labelled(was).filter(([, , label]) => {
    const kept = label.filter((t) => !GENERAL.has(t));
    const name = kept.length ? kept : label.filter((t) => !isOverall(t));
    return name.length > 0 && name.every((t) => said.some((other) => sameButPlural(other, t))) && !name.some((t) => [...found.keys()].some((other) => sameButPlural(other, t)));
  });
  if (pieces.length + sizes.length === 1) return true;
  const changed = changedNames(was, part);
  return changed.steps.length ? changed.steps.length === 1 && part.features.length > 1 : changed.sizes.length === 1;
}

// The wish to keep the shape, before or after the size: "and keep the proportions", "with the same proportions", "but keep it in proportion".
const IN_SHAPE = '(?:(?:keep|keeping|maintain|maintaining|with) (?:(?:all|the|its|same) )*(?:proportions?|aspect ratio|shape)(?: (?:the same|as (?:it|they) (?:is|are)))?|(?:keep(?:ing)? (?:everything(?: else)?|it|all|the rest) )?(?:in proportion|proportional|proportionally|to scale))';
const SHAPE_AFTER = new RegExp(`^(?<rest>.+?)(?: (?:and|but|while|also|just|please|still))* ${IN_SHAPE}$`);
const SHAPE_BEFORE = new RegExp(`^${IN_SHAPE}(?: (?:and|but))* (?<rest>.+)$`);

// The sentences that give the whole part one overall size, which is the # in them. "Scale" is about all of it by itself,
// but "scale the length to 200" may be about the length only, so that one needs the wish as well, as all the others do.
const TO_NUMBER = '(?:(?:about|exactly) )?#';
const ITS_KIND = `(?:(?:overall|total|full|entire|whole) )?(?<kind>${[...new Set(Object.values(DESCRIBES))].join('|')})`;
const OF_SIZE = [`${TO_NUMBER} (?<kind>${Object.keys(DESCRIBES).join('|')})`, `${TO_NUMBER} in ${ITS_KIND}`, `an? ${ITS_KIND} of ${TO_NUMBER}`];
const RESIZES = '(?<verb>make|set|change|bring|take|scale|enlarge|shrink|increase|reduce|decrease)';
const UP_DOWN = '(?: (?<way>up|down))?';
const SO_IT_IS = "so (?:that )?it(?: is|'s| has| should be| becomes| will be|'ll be)";
const SCALES_TO = [
  ...OF_SIZE.map((size) => new RegExp(`^scale (?<piece>.+?)${UP_DOWN} (?:to(?: be)?|${SO_IT_IS}) ${size}$`)),
  new RegExp(`^scale (?<piece>.+?)${UP_DOWN} so (?:that )?(?:the|its) ${ITS_KIND} (?:is|should be|becomes) ${TO_NUMBER}$`),
];
const SIZED_IN_SHAPE = [
  ...SCALES_TO,
  new RegExp(`^(?:${RESIZES} )?(?:(?:the|its) )?${ITS_KIND}(?: of (?<piece>.+?))?${UP_DOWN}(?: to(?: be)?| is| should be| equals)? ${TO_NUMBER}$`),
  ...OF_SIZE.map((size) => new RegExp(`^(?:${RESIZES} )?(?<piece>.+?)${UP_DOWN}(?: to(?: be)?| is|'s| should be)? ${size}$`)),
];
const GROWS_TO = new Set(['up', 'enlarge', 'increase']);
const SHRINKS_TO = new Set(['down', 'shrink', 'reduce', 'decrease']);

// "Make it 200 mm long and keep the proportions" or "scale it to a width of 80" as the factor for the whole part and the line
// for the size that was said, or null when it says anything else, or when that overall size is not known or not clear.
export function wholeToSize(spoken, part, fallbackUnit = 'mm') {
  if (spoken.includes('?') || !part.features.length) return null;
  const all = bareSentence(words(asStatement(withoutDoubt(withoutExtras(spoken.replace(CORRECTING_START, '')))))).replace(/^let's /, '');
  const { rest } = (SHAPE_AFTER.exec(all) ?? SHAPE_BEFORE.exec(all))?.groups ?? {};
  const { words: w, sizes } = readSizes(withLastSize(rest ?? all));
  const [size] = sizes;
  if (sizes.length !== 1 || (!size.unit && onlyFraction(w.slice(size.from, size.to)))) return null;
  const said = bareSentence([...w.slice(0, size.from), '#', ...w.slice(size.to)]).replace(ROUGH_WAY, '');
  const found = (rest ? SIZED_IN_SHAPE : SCALES_TO).map((pattern) => pattern.exec(said)?.groups).find((groups) => groups && isWhole(groups.piece ?? 'it', part));
  if (!found) return null;

  const name = outsideSize(DESCRIBES[found.kind] ?? found.kind, part);
  const p = name && part.params[name];
  if (!p || !isLength(p) || !(p.value > 0) || !(size.value > 0)) return null;
  const line = saidLine(name, size, w, part, fallbackUnit);
  if (!line) return null;
  const factor = +(toBase(line.value, line.unit) / toBase(p.value, p.unit)).toPrecision(12);
  if (Math.abs(factor - 1) < 1e-6) return null;
  const wrongWay = factor > 1 ? SHRINKS_TO : GROWS_TO;
  return wrongWay.has(found.way) || wrongWay.has(found.verb) ? null : { factor, line };
}

// The name of the one size of this kind that the whole part has, also when it goes by the name of its main thing, or null.
// A thickness is mostly that of a wall, so it counts only when it is called the overall one.
function outsideSize(kind, part) {
  const overall = overallOf(kind, part);
  if (overall || kind === 'thickness') return overall;
  const outside = withOutside(part, part.features.find(isBody)) ?? part;
  return overallMeant(labelled(outside), [kind], [])?.[0] ?? null;
}

// "The overall length is now 200 mm, and everything else grew with it."
export function wholeSizedSaid({ factor, line }) {
  return `The ${line.label.toLowerCase().replace(/^the /, '')} is now ${formatSize(line.value, line.unit)}, and everything else ${factor > 1 ? 'grew' : 'shrank'} with it.`;
}

// "Everything is twice as big."
export function factorSaid(factor) {
  const percent = +(Math.abs(factor - 1) * 100).toFixed(1);
  const how = factor === 2 ? 'twice as big' : factor === 0.5 ? 'half as big' : factor > 2 ? `${+factor.toFixed(2)} times as big` : `${percent} percent ${factor > 1 ? 'bigger' : 'smaller'}`;
  return `Everything is ${how}.`;
}

// A size is never stored in metres or feet.
function stored(line) {
  const [times, unit] = { m: [100, 'cm'], ft: [12, 'in'] }[line.unit] ?? [1, line.unit];
  return times === 1 ? line : { ...line, value: +(line.value * times).toFixed(6), unit };
}

// The one size in an answer such as "I think it's 160 or so", with its words, or null when it says anything else.
function readOff(text) {
  if (text.includes('?')) return null;
  // The end goes first, as the "in" of "160 in total" would be read as inches.
  const { words: w, sizes } = readSizes(words(text).join(' ').replace(SPAN, '').replace(THIS_ONE, ''));
  if (sizes.length !== 1) return null;
  const { unit, from, to } = sizes[0];
  if (!unit && onlyFraction(w.slice(from, to))) return null;
  const before = w.slice(0, from).map((t) => `${t} `).join('').replace(REPLY, '').replace(HEDGES, '').replace(READING, '');
  if (QUESTION.test(before)) return null;
  const rest = [...before.split(' ').filter(Boolean), ...w.slice(to)];
  return rest.every((t) => FILLER.has(t)) ? { words: w, size: sizes[0] } : null;
}

const WHOLE = /^(?:(?:okay|ok|so|um|uh|and|now|actually|just|please|let's|make|set) )*the (?:part|whole thing|whole part)(?: (?:is|to|be|should|now|about|actually|exactly|just|measures))*$/;

// "The whole thing is 30 tall" names the one overall height. Returns the name of that size or null.
function wholeSize(w, from, to, part, sizeOf = overallOf) {
  const kind = kindSaid(w, to);
  return kind && WHOLE.test(w.slice(0, from).join(' ')) ? sizeOf(kind, part) : null;
}

// The name of the one size that is the overall one of this kind, or null.
function overallOf(kind, part) {
  const fits = labelled(part).filter(([, , label]) => label.length > 1 && label.includes(kind) && label.every((t) => t === kind || isOverall(t)));
  return fits.length === 1 ? fits[0][0] : null;
}

// The name of the one size that is just called "Length" or the like, or null. Null too when the main thing of the part has
// such a size of its own, as a "Body length" next to it may be meant. A thickness is mostly that of a wall.
function plainOverallOf(kind, part) {
  const [name] = kind === 'thickness' ? [] : overallMeant(labelled(part), [kind], []) ?? [];
  if (!name) return null;
  const { [name]: own, ...params } = part.params;
  const outside = withOutside({ ...part, params }, part.features.find(isBody))?.params ?? params;
  return Object.keys(params).some((other) => outside[other] !== params[other] && outside[other].label === `Overall ${kind}`) ? null : name;
}

// The line that gives a size what was said, or null when the unit does not fit it or is not clear.
function saidLine(name, { value, unit: given, from, to }, w, part, fallbackUnit) {
  const p = part.params[name];
  const lengthUnit = Object.hasOwn(MM, p.unit);
  if (given && Object.hasOwn(MM, given) !== lengthUnit) return null;
  const unit = given ?? (lengthUnit ? unitUnsaid(w.slice(from, to), value, p, fallbackUnit) : p.unit);
  return unit === null ? null : { param: name, value, unit, source: 'said', label: withoutScrew(p.label) };
}

// With `clear` the sentence can only be about this size, so a guess may change by more.
function answer(name, size, w, part, fallbackUnit, clear = false) {
  const p = Object.hasOwn(part.params, name) ? part.params[name] : null;
  const line = p && saidLine(name, size, w, part, fallbackUnit);
  return line && (isNear(line, p) || (clear && correctsGuess(line, p, size.unit))) ? line : null;
}

// The other lengths, in mm, that draw a thing whose thickness is this size, when `said` names the thing and not its thickness:
// "make the base 60 mm" may be about how wide it is. None when no step is that thing: the wall of a box is not as wide as the box.
function sizesBesideThickness([name, , label], said, part) {
  if (!label.includes('thickness') || said.includes('thickness')) return [];
  // Rounded corners and the wall of something hollow are no width, length, height or diameter of it.
  const drawn = ({ at, rot, repeat, round, hollow, shape, ...f }) => {
    const { r, ...outline } = shape ?? {};
    return { ...f, shape: outline };
  };
  const uses = (f) => paramsUsed(drawn(f), part).has(name);
  const isAsThick = (f) => [f, f.shape ?? {}].some((fields) => Object.values(fields).includes(name));
  const called = stepsOfPiece(said, part);
  const using = called.filter(uses);
  const steps = using.length ? using : called.length ? called : part.features.filter((f) => isBody(f) && !f.off && isAsThick(f));
  const scope = scopeOf(part);
  return steps.flatMap((f) => [
    ...[...paramsUsed(drawn(f), part)].filter((other) => other !== name && isLength(part.params[other])).map((other) => scope[other]),
    ...plainSizes(drawn(f)).filter((size) => size.unit === undefined).map((size) => size.value),
  ]).filter((value) => value > 0);
}

// Whether the new size in `line` is nearer to one of the `others`, by ratio, than to the present size.
function isNearerToOther(line, p, others) {
  if (!line) return false;
  const next = toBase(line.value, line.unit);
  const awayFrom = (value) => Math.abs(Math.log(next / value));
  return others.some((other) => awayFrom(other) < awayFrom(toBase(p.value, p.unit)) - 1e-9);
}

const timesPresent = (line, p) => toBase(line.value, line.unit) / toBase(p.value, p.unit);

// Far from the present size, they may be talking about something else.
function isNear(line, p) {
  const ratio = timesPresent(line, p);
  return ratio > 0.4 && ratio < 2.5;
}

// Claude's first guess can be far off, so a clear sentence with a unit corrects it, up to where the number is more likely misheard.
const MISHEARD = 20;
function correctsGuess(line, p, unitSaid) {
  const ratio = timesPresent(line, p);
  return p.source === 'guess' && Boolean(unitSaid) && ratio > 1 / MISHEARD && ratio < MISHEARD;
}

// "Make the wall 10 mm" and "the wall should be 10 mm" order a size. "Make a 10 mm hole" may ask for a new one.
function isOrder(w) {
  const said = bareSentence(w);
  return /^(?:make|set|change) |(?:^| )should be /.test(said) && !sizeFirst(said);
}

// "The wall is 5 mm" and "the slot is 20 mm deep", where # is the number. "There is a 10 mm hole" may be about a new one.
const STATES = new RegExp(`^(?:the|its|this|that|these|those) (?!.*\\ban? )(?:.+ )?(?:is|are|measures?|equals?)(?: (?:now|actually|about|exactly|just))* #(?: (?:${Object.keys(DESCRIBES).join('|')}|in (?:${[...KINDS].join('|')})))?$`);

// "Use 30 mm for the wall" is read as "the wall is 30 mm", but states nothing about the part they hold.
const SAYS_IS = /\b(?:is|are|measures?|equals?)\b/i;

// Whether a sentence states this size of a thing by its name, and no other size can be meant: without a kind of size,
// "the wall is 5 mm" may be about any size of a wall, and "the wall is 5 mm thick" only about a thickness.
function statesOnly([name, , label], w, { from, to }, kind, labels) {
  if (!STATES.test(bareSentence([...w.slice(0, from), '#', ...w.slice(to)]))) return false;
  const thing = w.slice(0, from).filter((t) => !FILLER.has(t) && !KINDS.has(t));
  if (!thing.length) return false;
  const own = label.filter((t) => KINDS.has(t));
  const kinds = [kind, ...own, ...own.map((t) => ROUND[t]?.other)];
  return !labels.some(([other, p, words]) => {
    if (other === name || !isLength(p) || !thing.every((t) => words.some((o) => sameButPlural(o, t)))) return false;
    const its = words.filter((t) => KINDS.has(t));
    return !kind || !its.length || its.some((t) => kinds.includes(t));
  });
}

// ---------- talk that says nothing ----------

const spokenWords = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

const SOUNDS = 'u+m+|u+h+(?: huh)?|h+m+|okay|ok|right|alright|all right|yeah|so|well|oh|there you go';
const THINKING = 'and|but|then|now|later|let ?s see|let me see|you know|i mean|like|hold on|wait';
const PRAISE = '(?:(?:that|this|it) ?i?s )?(?:(?:pretty|really|very) )?(?:perfect|nice|great|cool|good|(?:(?:a lot|much) )?better)';
const THANKS = 'thanks|thank you|(?:good|nice|great) work(?: on (?:that|this|it))?';
const ONLY_REMARKS = new RegExp(`^(?:(?:${SOUNDS}|${THINKING}|${THANKS}|${PRAISE})(?: |$))+$`);

// "Um", "Okay so", "Let's see", "Oh, that's a lot better": nothing in it for Claude to act on.
// Every word must belong to such a remark, as "nice round corners" asks for something.
export function onlyFiller(text) {
  return ONLY_REMARKS.test(spokenWords(text).join(' '));
}

// "Yeah" or "Perfect" is a real answer when Claude's last question was a yes or no one.
export function answersYesNo(text, question) {
  const asked = spokenWords(question);
  const yesNo = /^(is|are|does|do|did|has|have|can|could|should|would|will|was)$/.test(asked[0]) && !asked.includes('or');
  return yesNo && spokenWords(text).some((w) => /^(yes|yeah|yep|yup|okay|ok|right|alright|huh|perfect|nice|great|cool|good|better)$/.test(w));
}

// ---------- commands ----------

// A sentence without the polite words around it: "Okay, can you undo that please?" is "undo that".
// "Start again" keeps its last word, which is the command itself.
export function plainWords(text) {
  return text.toLowerCase().replace(/’/g, "'").replace(/[!?]|[.,](?!\d)/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:(?:okay|ok|um|uh|now|please|so|can you|could you|let's) )+/, '')
    .replace(/(?: (?:please|now|for me)|(?<!^start) again)+$/, '');
}

// What people say to what they see, or to go on, ahead of a command: "yeah, undo that", "great, now open it".
// "Right" may also begin a name, as in "right side view" or "right door", so it counts only before what begins a command.
// A verb that may be a thing too, as in "right slide", needs a word such as "the" behind it.
const OOPS = "oops|oopsie|whoops|whoopsie|(?:i['’]?m )?sorry(?: about that)?|my bad|h+m+|a+h+|u+gh+|argh";
const POLITE_START = `no|oh|wait|actually|hey|okay|ok|um|uh|now|please|so|${OOPS}`;
const START = new RegExp(`^(?:(?:${POLITE_START})[\\s,.!]+)+`, 'i');
const GOING_ON = 'alright|all right|well|then|great|cool|nice|perfect';
const YES = 'yeah|yes|yep|yup';
const ACTION = "undo|redo|revert|scratch|take|cancel|never ?mind|forget|ignore|put|hide|show|unhide|isolate|bring|zoom|explode|disassemble|(?:re)?assemble|close|shut|open|go|animate|start|save|export|download|load|try|retry|use|switch|change|new|next|begin|do|clear|delete|remove|erase|lose|get|throw|name|call|rename|check|compare|freeze|measure|read|limit|raise|lower|move|shift|nudge|look|help|mark|finish|rotate|straighten|reset|continue|carry on|keep going|pick up where"
  + '|(?:slide|pull|push|scoot|swing|lift|fold|flip|tilt|turn|spin|stop|pause|play|hold|scrap|ditch) (?:the|it|that|this|those|them|both|everything|on|off|listening|reading)|(?:stop|pause)$';
const COMMAND_VERB = `${ACTION}|make|let|let['’]s|the|its?|that|this|i|we|in|from|what|how|where|which|is|are|does|can|could`;
// "I want to undo that", "just undo that": a wish counts only before a verb that begins a command. "Make" is not one of them, as
// "I want to make the lid open" is about the design, and "just show the lid" may mean only the lid. "Let me open the lid" tells what they do with the real part.
const HANDLES = "open|close|shut|take(?! (?:it|that|everything) back)|put|pull|push|scoot|slide|swing|lift|raise|lower|fold|flip|tilt|turn|spin|rotate|move|shift|nudge|hold|show|get|bring|remove";
const WISH_START = "(?:i|we)(?: just)? (?:want|need)(?: you)? to|(?:i|we)(?:['’]d| would)(?: just)? like(?: you)? to|(?:can|could) (?:i|we|you)|(?:would|will) you|go ahead and"
  + `|let me(?! (?:just )?(?:${HANDLES})\\b)|just(?! show\\b)`;
const startWith = (reactions) => {
  const wish = `(?:${WISH_START})[\\s,]+`;
  const before = `(?:(?:${POLITE_START}|${reactions})[\\s,.!]+|${wish}(?=(?:${wish}|(?:${POLITE_START})[\\s,]+)*(?:${ACTION})(?![\\w'’-])))`;
  return new RegExp(`^(?:${before}|right[\\s,.!]+(?=(?:${before}|right[\\s,.!]+)*(?:${COMMAND_VERB})(?![\\w'’-])))+`, 'i');
};
const COMMAND_START = startWith(`${GOING_ON}|${YES}`);
const START_BUT_YES = startWith(GOING_ON);
const commandStart = (question) => (answersYesNo('yes', question) ? START_BUT_YES : COMMAND_START);

// What is left of plain words after a start such as "no, wait" or "yeah": "no undo that" is "undo that".
// Only for finding a command, because in "no holes on this side" the "no" matters.
// After a yes or no `question` a "yes" or "yeah" is its answer, so that stays.
export function withoutStart(plain, question = '') {
  return plainWords(plain.replace(commandStart(question), ''));
}

const BREAK = /\s*[,.;!?]+(?!\d)\s*|\s+(?:and|then)\b[\s,]*/gi;
const PIECE = "(?:(?:the|a|an|both|its|my|these|those) [\\w'-]+(?: [\\w'-]+)?|(?:the )?(?:front|back|left|right|top|bottom|underside|side|inside)(?: side)?(?: of .+)?)";
// What can't stand alone: "the drawer" in "open the lid and the drawer", "but keep the hole" in "undo that, but keep the hole", "out" in "slide the tray in and out".
const NO_SENTENCE = new RegExp(`^(?:${PIECE}(?: (?:and )?${PIECE})*|(?:but|except|apart from|only|not|unless|until|if|or|without)\\b.*|(?:back )?(?:in|out))$`);

const FAR_FIRST = '(?:half(?:[ -]?way)?|fully|completely)[ -]'; // in front of the verb, as in "half open the lid"

// The start of a command that may name several pieces.
export const LISTS_PIECES = new RegExp(`^(?:(?:hide|show|unhide|bring(?: back)?) the|(?:${FAR_FIRST})?(?:open|close|shut)(?: up)? (?:the|both))\\b`);
const MOVES_ONE = new RegExp(`^(?:(?:(?:(?:${FAR_FIRST})?(?:open|close|shut)|lift|raise)(?: up)?|swing|lower|flip|fold|(?:slide|pull|push)(?:(?: back)? (?:out|in))?) the |(?:turn|rotate|spin|twist|roll) the .+(?:deg|degrees?|°)$)`);

const afterGap = (said, gap) => said.slice(gap.index + gap[0].length).replace(/^(?:(?:and|then)\b[\s,]*)+/i, '');

// A longer sentence as its first half and the rest: "undo that and make the wall 3 mm" is ["undo that", "make the wall 3 mm"].
// Null when there is no rest, or when the two halves only make sense together. Whether the first half is a command is not looked at.
// A "yeah" stays in the first half, as it may answer a question.
export function splitSentence(text) {
  const said = text.trim().replace(START, '');
  const begins = COMMAND_START.exec(said)?.[0].length ?? 0;
  const numbers = (part) => readSizes(part).sizes.length;
  for (const gap of said.matchAll(BREAK)) {
    if (gap.index < begins) continue;
    const first = said.slice(0, gap.index);
    const rest = afterGap(said, gap);
    if (!first || !rest) continue;
    if (numbers(first) + numbers(rest) > numbers(said)) continue; // inside "an inch and a half"
    const [plain, after] = [withoutStart(plainWords(first)), plainWords(rest)];
    if (LISTS_PIECES.test(plain) && NO_SENTENCE.test(plainWords(rest.split(BREAK)[0]))) continue; // one more piece, and then the rest
    if (plain === 'go back' || NO_SENTENCE.test(after)) return null; // "go back" may mean the back of the real part
    if (MOVES_ONE.test(plain) && /^\w+ its?\b/.test(after)) return null; // "it" is the piece just named
    return [first, rest];
  }
  return null;
}

// A sentence as all that comes before its ending and that ending, however many things come before it, or null when no ending `fits`:
// "add a slot, round the edges and save it" is ["add a slot, round the edges", "save it"] for one that fits "save it".
export function splitBefore(text, fits) {
  const said = text.trim().replace(START, '');
  for (const gap of said.matchAll(BREAK)) {
    const first = said.slice(0, gap.index);
    const rest = afterGap(said, gap);
    if (first && rest && fits(rest)) return [gap[0].includes('?') ? `${first}?` : first, rest];
  }
  return null;
}

const UNDO_ONE = /^(undo( once)?|(undo|revert) (it|that|this)|(undo|revert|take back) ((the|that|this|my) )?((last|previous) )?(change|one|step|thing)|undo what you just did|reverse that|step back|go back( one( step)?| a step)?|(go back|revert) to the (previous|last) version|revert|scratch that|take (that|it) back|never ?mind that|cancel (that|it))$/;
const UNDO_ALL = /^((undo|revert) (everything|it all|all(( of)? (it|that|this))?|all( of)?( the| my| your)? changes)|take (everything|it all) back)$/;
const UNDO_MANY = /^((undo|revert|take back) ((the )?(last|previous) )?#( (changes?|things?|steps?|edits?))?( you( just)? (made|did))?|(undo|revert)( it| that)? # times?|go back # ?(steps?|changes?|versions?|times?)?)$/;

const REJECTING = "i (didn't|did not) mean that|(that's|that is|that was) not what i meant|that wasn't what i meant|(it|that) (was|looked) better before|i liked (it|that) better before|i liked the old (one|version) better|the old (one|version) was better|that made it worse|(that's|that is) worse|change (it|that) back|(put it back (to )?|go back to )(the way|how) it was( before)?";
const REJECTS = new RegExp(`^(?:${REJECTING})$`);

// Whether a whole sentence in plain words rejects the last change without saying undo. What follows it in a longer one says what they do want.
export const rejectsLast = (plain) => REJECTS.test(plain);

const VERDICT = "(?:(?:that|this|it)(?:'s| is| was| looks| looked)(?: (?:just|all|so|still|completely|totally))* (?:wrong|not right|not it|bad|worse|a mistake)|(?:that|this|it) (?:isn't|wasn't|is not|was not) (?:right|it)|wrong|(?:i|we) (?:don't|do not|didn't|did not) (?:like|want) (?:it|that|this))";
const VERDICT_START = new RegExp(`^(?:(?:${VERDICT}|${REJECTING})[\\s,.;!]+(?:(?:so|and)[\\s,]+)?)+(?=\\S)`, 'i');

// What follows a verdict, "undo it" in "no, that's wrong, undo it", or null when the sentence starts with none.
export function afterVerdict(text, question = '') {
  const said = text.trim().replace(commandStart(question), '');
  const verdict = VERDICT_START.exec(said.replace(/’/g, "'"));
  return verdict && said.slice(verdict[0].length);
}

// How many steps a whole sentence in plain words asks to undo: 2 for "undo the last two changes", Infinity for "undo everything".
// Null for anything else, such as "undo the two holes on the left".
export const stepsToUndo = (plain) => (rejectsLast(plain) ? 1 : stepsAsked(plain, UNDO_ONE, UNDO_ALL, UNDO_MANY));

const REDO_ONE = /^(redo( once)?|redo (it|that)|redo ((the|that|this|my) )?((last|next|previous) )?(change|step)|redo (the )?(last|next) (one|thing)|put (it|that( change)?) back)$/;
const REDO_ALL = /^redo (everything|it all|all(( of)? (it|that|this))?|all( of)?( the| my| your)? changes)$/;
const REDO_MANY = /^redo (((the )?(last|next|previous) )?#( (changes?|things?|steps?|edits?))?( you( just)? (made|did))?|((it|that) )?# times?)$/;

// The same for redo: 2 for "redo the last two changes". Null for "redo the lid", which asks to make it anew.
export const stepsToRedo = (plain) => stepsAsked(plain, REDO_ONE, REDO_ALL, REDO_MANY);

// `many` is matched with # in place of the number.
function stepsAsked(plain, one, all, many) {
  if (one.test(plain)) return 1;
  if (all.test(plain)) return Infinity;
  const { words: w, sizes } = readSizes(plain.replace(/\btwice$/, 'two times'));
  if (sizes.length !== 1) return null;
  const [{ value, unit, from, to }] = sizes;
  if (unit || !Number.isInteger(value) || value < 1) return null;
  return many.test([...w.slice(0, from), '#', ...w.slice(to)].join(' ')) ? value : null;
}

// Speech recognition also writes the letters apart: "s t l", "s-t-l", "three m f", "mp 4".
export const FILE_KINDS = { step: 'step|stp|s[ -]t[ -]e[ -]p', stl: 'stl|s[ -]t[ -]l', '3mf': '\\.?(?:3|three)[ -]?m[ -]?f', glb: 'glb|g[ -]l[ -]b', json: 'project', film: 'animation|film|movie|video|m[ -]?p[ -]?(?:4|four)' };
const THE_MODEL = '(?:it|this|that|(?:the|this|my) (?:model|part|file))';
const SAVE_IT = `(?:save|export|download)(?: ${THE_MODEL})?`;
const asKind = (names) => `(?:(?:as|to)(?: (?:an?|the|my))? (?:${names})(?:[ -]file)?(?:[ -]format)?|in(?: (?:an?|the|my))? (?:${names})(?:[ -]file)?[ -]format)`;
// The kinds whose names mean nothing else. "Save a step of the part" and "make a project" may be about something else.
const ONLY_FILES = ['stl', '3mf', 'glb'];
const ofModel = (format) => (ONLY_FILES.includes(format) ? `(?: of ${THE_MODEL})?` : '');
const SAVE_AS = Object.entries(FILE_KINDS).map(([format, names]) => [format, new RegExp(
  `^(?:${SAVE_IT} ${asKind(names)}|(?:save|export|download)(?: (?:an?|the|my|this))? (?:${names})(?:[ -]file)?${ofModel(format)})$`,
)]);
const ASK_FOR = "(?:give me|send me|get(?: me)?|i need|i want|(?:i'd|i would) like|(?:can|could) i (?:get|have))";
const MAKE = '(?:make|create|generate)';
// "Give me the step" may be about a step of the part, and "make a project" about anything, so there it takes "file".
const askedFor = (names, { asks = true, makes = false } = {}) => {
  const bare = [asks && ASK_FOR, makes && MAKE].filter(Boolean).join('|');
  const kind = `(?: (?:an?|the|my|this))? (?:${names})`;
  return `(?:(?:${ASK_FOR}|${MAKE})${kind}[ -]file${bare && `|(?:${bare})${kind}`})`;
};
// The same with the model named first: "can I get this as an STL", "turn it into an STL". "I need it to step" is about the part.
// Unless `bare`, it takes "file" or "format", as "turn it into a step" may be about the part too. "Convert it to STEP" is not.
const askedAs = (names, { bare = true } = {}) => {
  const intoKind = `(?:convert ${THE_MODEL} (?:to|into)|turn ${THE_MODEL} into)(?: (?:an?|the|my))? (?:${names})(?:[ -]file)?(?:[ -]format)?`;
  return `(?:${ASK_FOR} ${THE_MODEL} (?!to )${asKind(names)}|${intoKind})${bare ? '' : `(?<=[ -](?:file|format)|^convert .+ (?:to|into) (?:${names}))`}`;
};
const GIVE_ME = Object.entries(FILE_KINDS).map(([format, names]) => [format, new RegExp(
  `^(?:${askedFor(names, { asks: format !== 'step', makes: ONLY_FILES.includes(format) })}${ofModel(format)}|${askedAs(names, { bare: format !== 'step' })})$`,
)]);
// "Save a film of it moving". "Record a video" alone may be about the session, and "of this" about what the camera sees, so those take more words.
const FILM_SHOWS = `of (?:it|${THE_MODEL} (?:moving|working|in motion|in action)|how ${THE_MODEL} (?:moves|works)|(?:the|its) (?:movement|motion))`;
const FILM_OF = new RegExp(`^(?:${SAVE_IT} ${asKind(FILE_KINDS.film)}|(?:save|export|download|record|${MAKE}|${ASK_FOR})(?: (?:an?|the|my|this))? (?:${FILE_KINDS.film})(?:[ -]file)?) ${FILM_SHOWS}$`);
// Where a file goes says nothing about its kind: "save it to my desktop as an STL" is "save it as an STL".
const ON_COMPUTER = '(?:to|on) (?:my|the|this) (?:computer|laptop|desktop|mac|pc)';
const SAVED_WHERE = new RegExp(`^((?:save|export|download) .+?) ${ON_COMPUTER}(?=$| (?:as|to|in|for) )`);
const withoutPlace = (plain) => plain.replace(SAVED_WHERE, '$1');
// What a file is for, said in place of its kind: "for 3D printing", "as a CAD file".
const THREE_D = '(?:(?:3|three)[ -]?d[ -])?';
const CAD = '(?:cad|c[ -]a[ -]d)';
const FILE_USES = {
  stl: `for ${THREE_D}printing|for (?:the|my) ${THREE_D}printer|to ${THREE_D}print`,
  step: `for (?:fusion(?:[ -]?360| three[ -]sixty)?|solid[ -]?works|on[ -]?shape|free[ -]?${CAD}|${CAD})|as a ${CAD}[ -]file`,
};
const usePatterns = (start) => Object.entries(FILE_USES).map(([format, uses]) => [format, new RegExp(`^${start}(?:${uses})$`)]);
const SAVE_FOR = usePatterns(`${SAVE_IT} `);
// The project file is the one to go on with.
const MY_WORK = /^(?:save|export|download) (?:my|the|our) (work|progress)(?: for later)?$/;
const WANT_TO = "(?:(?:i|we) (?:want|need|would like)|(?:i'd|we'd) like|(?:i'm|i am|we're|we are) ready) to";
const PRINT_IT = new RegExp(`^(?:${WANT_TO} )?(?:${THREE_D}print ${THE_MODEL}|(?:get|make) ${THE_MODEL} ready (?:${FILE_USES.stl})|send ${THE_MODEL} to (?:the|my) ${THREE_D}printer)$|^(?:${ASK_FOR}|${MAKE}) (?:an?|the|my|this) file (?:${FILE_USES.stl})$`);
const AS_STL = asKind(FILE_KINDS.stl);
const AS_3MF = asKind(FILE_KINDS['3mf']);
const PIECES = '(?:all )?(?:(?:the|my|its) )?pieces';
const EVERY_PIECE = '(?:(?:each|every) piece|all (?:of )?(?:(?:the|my|its) )?pieces)';
const SET_APART = '(?:side[ -]by[ -]side|apart|separately|on (?:its|their) own)';
// "Save the pieces" alone does not say that they go apart.
const SAVE_PIECES = new RegExp(`^(?:save|export|download) (?:${EVERY_PIECE}(?: ${SET_APART})?(?: ${AS_STL})?|${PIECES} (?:${SET_APART}(?: ${AS_STL})?|${AS_STL}))$`);
// A 3MF holds each piece by itself anyway.
const PIECES_3MF = new RegExp(`^(?:save|export|download) (?:${EVERY_PIECE}|${PIECES})(?: ${SET_APART})? ${AS_3MF}$`);
const PRINT_PIECES = new RegExp(`^(?:${WANT_TO} )?${THREE_D}print (?:${EVERY_PIECE}|${PIECES})(?: ${SET_APART})?$`);

const PRINT_AS = new RegExp(`(?<=\\bprint .+) (?:${AS_STL}|(?<threeMf>${AS_3MF}))$`);
const withoutPrintKind = (plain) => plain.replace(PRINT_AS, '');

// Whether a whole sentence in plain words asks to print the model: "print it", "I want to 3D print this", "get it ready for printing", "send it to my printer", "I need a file for my printer", "print all the pieces".
// It may say as what: "print it as a 3MF".
// Not "print the name on the lid", which is about the part, or "can I print this", which is a question.
export const printAsked = (plain) => [PRINT_IT, PRINT_PIECES].some((pattern) => pattern.test(withoutPrintKind(plain)));

// The kind of file a whole sentence in plain words asks for: 'stl' for "save it as an STL" or "print it", '3mf' for "save each piece as a 3MF" or "print it as a 3MF", 'step' for "export it for Fusion" or "get the STEP file", 'json' for "save the project" or "save my work", 'pieces' for "save the pieces side by side" or "print each piece", 'film' for "save the animation" or "record a video of it moving".
// Null for anything else. "Save the step" may be about a step of the part, so there it takes "file", and "save the work" is about the step or piece of `part` with that very name.
export function fileAsked(said, part = null) {
  const plain = withoutPlace(said);
  if (/^save (?:a|the|my|this) step$/.test(plain)) return null;
  if (PIECES_3MF.test(plain) || (printAsked(plain) && PRINT_AS.exec(plain)?.groups.threeMf)) return '3mf';
  if (SAVE_PIECES.test(plain) || PRINT_PIECES.test(withoutPrintKind(plain))) return 'pieces';
  if (printAsked(plain)) return 'stl';
  const [, work] = MY_WORK.exec(plain) ?? [];
  if (work) return part && hasNamed(work, part) ? null : 'json';
  return [...SAVE_AS, ...GIVE_ME, ...SAVE_FOR, ['film', FILM_OF]].find(([, pattern]) => pattern.test(plain))?.[0] ?? null;
}

const LETTERS_KIND = ['step', ...ONLY_FILES].map((format) => FILE_KINDS[format]).join('|');
// Speech recognition writes no commas: "save it as STEP STL and GLB". Only these kinds are split there, as "the video project" may be one thing.
const NO_COMMA = new RegExp(`\\b(${LETTERS_KIND}) (?=(?:(?:an?|the|my) )?(?:${LETTERS_KIND})\\b)`, 'g');

// Plain words with an "and" for each comma, which only `text` still has.
function withAnds(plain, text) {
  const wordsOf = (said) => said.split(' ').filter((w) => w !== 'and').join(' ');
  const all = plainWords(text.replace(/,(?!\d)/g, ' and ')).split(' ');
  const from = all.findIndex((w, i) => w !== 'and' && wordsOf(all.slice(i).join(' ')) === wordsOf(plain)); // plain words may have lost their start
  return from < 0 ? plain : all.slice(from).join(' ');
}

// The things listed in plain words, split at "and" and at the commas.
function listedIn(plain, text) {
  return withAnds(plain, text).replace(NO_COMMA, '$1 and ').split(/(?:^| )and(?: also)?(?= |$)/).map((item) => item.trim()).filter(Boolean);
}

// The kinds of file, in the order said, when a whole sentence in plain words asks for two or more: ['stl', 'step'] for "save it as STL and STEP" or "save both the STL and the STEP".
// Null for anything else, also when one of them is no kind of file that can be made. `text` is the sentence with its commas.
// Each kind is read as if it were the only one: "the STL" in "export the STEP and the STL" is "export the STL".
export function filesAsked(plain, part = null, text = plain) {
  const items = listedIn(plain, text).map((item) => item.replace(/\bboth\b/, '').replace(/\b(file|format)s$/, '$1').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (items.length < 2) return null;
  const start = items[0].split(' ');
  const starts = start.map((_, i) => start.slice(0, start.length - 1 - i).join(' '));
  // Beside another kind of file "the step" is one too, and "in STEP and STL format" says "format" once.
  const ends = ['', ' file', ...(items.at(-1).endsWith('format') ? [' format'] : [])];
  const formats = items.map((item, i) => {
    for (const end of ends) for (const before of i ? starts : ['']) {
      const alone = `${before} ${item}${end}`.trim();
      const format = printAsked(alone) ? null : fileAsked(alone, part); // printing may need another file than the one named
      if (format) return format;
    }
    return null;
  });
  const different = [...new Set(formats)];
  if (different.length < 2 || different.includes(null)) return null;
  // "Make a step and a film" names no file: one of them has to ask for one without the "file" put in here.
  return items.some((item, i) => (i ? starts : ['']).some((before) => fileAsked(`${before} ${item}`.trim(), part))) ? different : null;
}

// The kinds of file that one piece can be saved as.
export const PIECE_FILES = ['step', ...ONLY_FILES];
const ALL_BUT = '(?:everything|all(?: of it| (?:of )?(?:the )?(?:pieces|parts))?|the whole thing|(?:each|every) piece)(?: and)? (?:except(?: for)?|but|apart from|other than)'; // the "and" may stand for a comma
const ONE_PIECE = `(?:(?:only|just) )?(?:(?<allBut>${ALL_BUT}) (?:the )?|the )(?<piece>.+?)`;
const SAVE_PIECE = `(?:save|export|download) ${ONE_PIECE}`;
const PRINT_PIECE = `(?:${WANT_TO} )?${THREE_D}print ${ONE_PIECE}`;
// Each with the kind of file, and whether it is to print.
const SAVE_PIECE_AS = [
  ...PIECE_FILES.map((format) => [format, new RegExp(`^${SAVE_PIECE} ${asKind(FILE_KINDS[format])}$`)]),
  ...usePatterns(`${SAVE_PIECE} `),
  [null, new RegExp(`^${SAVE_PIECE}$`)],
  ['3mf', new RegExp(`^${PRINT_PIECE} ${AS_3MF}$`), true],
  ['stl', new RegExp(`^${PRINT_PIECE}(?: ${AS_STL})?$`), true],
];

// The piece that a whole sentence in plain words asks to save, and as what: { piece: 'lid', format: 'stl' } for "save only the lid as an STL".
// For a list such as "the lid, the base and the arm" `piece` is an array of the names, and for "everything except the lid" it is { except: ['lid'] }. `text` is the sentence with its commas.
// "Print the lid" gives the same with `toPrint`, and "print the name on the lid" fits no piece. The format is null when none is said, as in "save the lid". Null for anything else, also when a name fits no piece or means the whole part.
export function pieceFileAsked(plain, part, text = plain) {
  if (fileAsked(plain, part)) return null;
  for (const said of new Set([plain, withAnds(plain, text)])) {
    for (const [format, pattern, toPrint] of SAVE_PIECE_AS) {
      const { piece, allBut } = pattern.exec(said)?.groups ?? {};
      if (!piece) continue;
      const meansAll = (name) => /^(?:model|part|file)$/.test(name)
        || (name === 'design' && (!format || toPrint) && !hasNamed(name, part)); // also with a piece called "design plate"
      const names = piecesListed(/^the /, `the ${piece}`, `the ${piece}`, (all) => !all.some(meansAll) && aloneNamed(all, part) !== null);
      if (names) return { piece: allBut ? { except: names } : names.length > 1 ? names : names[0], format, ...(toPrint && { toPrint }) };
    }
  }
  return null;
}

// Kinds of file that people ask for and the app cannot make, with what it can make in their place.
const FOR_PRINTING = 'Say "save it as an STL" or "save it as a 3MF" for 3D printing.';
const FOR_CAD = 'Say "save it as a STEP" for CAD programs.';
const ALL_KINDS = 'I can save STEP, STL, 3MF, GLB or a project.';
const NOT_MADE = [
  ['obj|o[ -]b[ -]j', `I cannot make an OBJ. ${FOR_PRINTING}`],
  ['dxf|d[ -]x[ -]f', `I cannot make a DXF. ${FOR_CAD}`],
  ['dwg|d[ -]w[ -]g', `I cannot make a DWG. ${FOR_CAD}`],
  ['ige?s|i[ -]g[ -](?:e[ -])?s', `I cannot make an IGES. ${FOR_CAD}`],
  ['pdf|p[ -]d[ -]f', `I cannot save a PDF. ${ALL_KINDS}`],
  ['svg|s[ -]v[ -]g', `I cannot save an SVG. ${ALL_KINDS}`],
  ['drawing', `I cannot save a drawing. ${ALL_KINDS}`],
  ['picture|image|screen[ -]?shot|png|p[ -]n[ -]g|jpe?g|j[ -]p[ -](?:e[ -])?g', `I cannot save a picture. ${ALL_KINDS}`],
].map(([names, answer]) => [answer, new RegExp(
  `^(?:${SAVE_IT} ${asKind(names)}|(?:save|export|download)(?: (?:an?|the|my|this))? (?:${names})(?:[ -]file)?|${askedFor(names)}|${askedAs(names)})(?: of ${THE_MODEL})?$`,
)]);

// What to say to a whole sentence in plain words that asks for a kind of file the app cannot make: "save it as an OBJ", "I want a PDF", "save a picture of it".
// Null for anything else, such as "add a picture frame".
export function fileRefused(said) {
  const plain = withoutPlace(said);
  return NOT_MADE.find(([, pattern]) => pattern.test(plain))?.[0] ?? null;
}

const ONLY_KIND = Object.entries(FILE_KINDS).map(([format, names]) => [format, new RegExp(`^(?:(?:as|to) )?(?:(?:an?|the|my|this) )?(?:${names})(?:[ -]file)?$`)]).concat(usePatterns(''));

// The kind of file that is all a sentence in plain words names: 'stl' for "the STL", 'step' for "as STEP" or "for Fusion". Null for anything else.
// Only for the answer to which file to save, because "the step" can be about the part.
export function fileNamed(plain) {
  return ONLY_KIND.find(([, pattern]) => pattern.test(plain))?.[0] ?? null;
}

const THE_SIZES = '(?:all )?(?:of )?(?:the )?(?:sizes|dimensions|measurements)';
// "Put in feet" adds feet to the part, so "put" needs to say what to put.
const SHOW_UNITS = `(?:in|(?:(?:can|could) (?:i|we) |let me |i want to )?(?:use|work in|(?:switch|change|go(?: back)?|(?:change|switch) the units|convert(?: (?:it|${THE_SIZES}))?) to|(?:(?:show|see|display)(?: me)?|(?:show|see|put|display) (?:it|(?:me )?${THE_SIZES})) in))`;
// These name the unit like a thing, so "feet" after them is what the part stands on: "I want feet".
const WANT_UNITS = "(?:i want(?: it in)?|(?:(?:can|could) (?:i|we) |let me |i want to )?(?:show(?: me)?|see))";
const UNITS_ASKED = { in: 'inch(?:es)?|imperial', mm: 'millimet(?:er|re)s?|mm|metric' };
const UNITS_NOT_SHOWN = 'centimet(?:er|re)s?|cms?|met(?:er|re)s?';

// Whether plain words ask for one of the `units`. A unit alone answers a question, so it counts only when the `text` they come from has a "please".
// "No, inches please" corrects a size.
const asksUnits = (plain, text, units) => new RegExp(`^(?:${SHOW_UNITS} |${WANT_UNITS} ${/^(?!\s*no\b).*\bplease\b/i.test(text) ? '|' : ''})(?:${units})$`).test(plain);

// The unit a whole sentence in plain words asks to see the sizes in: 'in' for "show it in inches", and for "inches" when the `text` is "inches please".
// Null for anything else, such as "make it 5 inches", which is a size.
export function unitsAsked(plain, text = '') {
  return Object.keys(UNITS_ASKED).find((unit) => asksUnits(plain, text, UNITS_ASKED[unit])) ?? null;
}

// Whether a whole sentence in plain words asks to see the sizes in a unit that the page does not show: "show it in centimetres".
export const otherUnitsAsked = (plain, text = '') => asksUnits(plain, text, UNITS_NOT_SHOWN) || new RegExp(`^${SHOW_UNITS} (?:feet|foot)$`).test(plain);

// Whether a sentence says that something came out wrong: "the top is wrong", "that doesn't look right".
// "Not right at the edge" and "not the right side" are about a place.
export function saysWrong(text) {
  return /\b(?:wrong|incorrect)\b|(?:\bnot|n't)(?: (?:look|looks|looking|seem|quite|really|at all|exactly|all))* (?:right|correct)\b(?! (?:side|hand|here|there|now|at|in|on|by|next|under|above|below|behind|beside)\b)/.test(plainWords(text));
}

const SURELY = "(?: (?:still|just|really|quite|also|even|definitely|clearly|completely|totally|all|yet))*";
const MODEL_IT = "(?:it|that|this|the (?:whole )?(?:model|thing))";
const AMOUNT = '(?:(?:a (?:lot|bunch|couple|number)|lots|plenty|loads|some|most|many|all) of (?:the |its )?|(?:a few|(?:so |too )?many|some|several|most|more|all the|the|its) )?(?:(?:other|small|smaller|little|tiny|fine|finer|important|more) )*';
const UNNAMED = `(?:${AMOUNT}(?:details?|parts|pieces|bits|things|stuff|features)|a (?:part|piece|detail|bit)|something(?: else)?|some of it|half of it|a lot|lots|so much|too much)`;
const FAULTY = '(?:wrong|incorrect|not(?: (?:quite|really|at all|exactly|all))* (?:right|correct))';
const FAULTS = [
  `(?:${MODEL_IT}|we|you)(?:'s| is|'re| are)?${SURELY} (?:missing|lacking) ${UNNAMED}`,
  `(?:${MODEL_IT}|we|you)(?:'ve| have|'s| has)?${SURELY} (?:missed|misses|lacks|forgot|forgotten|left out) ${UNNAMED}`,
  `(?:there(?:'s| is| are|'re)${SURELY} )?${UNNAMED}(?: is| are|'s)?${SURELY} missing`,
  `${MODEL_IT}(?:'s| is)${SURELY} (?:incomplete|not complete)`,
  `(?:${MODEL_IT}|something)(?:'s| is| looks| seems)${SURELY} ${FAULTY}`,
  `${MODEL_IT} (?:isn't|(?:doesn't|does not)${SURELY} (?:look|seem))(?: (?:quite|really|at all|exactly|all))* (?:right|correct)`,
  `${MODEL_IT} (?:doesn't|does not)${SURELY} (?:match|look like)(?: (?:it|the (?:part|pictures?|photos?|real (?:part|thing|one))))`,
  `${MODEL_IT} (?:doesn't|does not)${SURELY} match`,
];
const FINDS_FAULT = new RegExp(`^(?:(?:(?:and|but|because|also|still|no|yeah|well|i (?:just )?(?:think|feel like)(?: that)?|it (?:looks|seems) like) )*(?:${FAULTS.join('|')})(?: (?:yet|still|at all|to me|(?:from|in|on) (?:it|the model)))*(?: |$))+$`);

// Whether all of a sentence in plain words says that the model is incomplete or wrong without naming what:
// "and it's missing a lot of the details", "it doesn't look right". "It's missing the slot" names it.
export const findsFault = (plain) => FINDS_FAULT.test(plain);

// Whether such a sentence may answer what Claude asks: "Is the lid flat?" or "Point at a missing detail.", but not "How long is it?" or "Turn it over."
export function asksAboutFault(question) {
  return /\b(?:missing|missed|wrong|incorrect|correct|match(?:es)?|details?|fix|change|(?:look|looks|it|that|this) right)\b/i.test(question)
    || question.split(/[.!?]\s+/).some((asked) => answersYesNo('yes', asked));
}

// The working joints that "open it" means: the hinges, or the slides on a part that has nothing else, such as a drawer.
export function jointsOpened(part) {
  const joints = workingJoints(part);
  const hinges = joints.filter((j) => j.type !== 'slide');
  return hinges.length ? hinges : joints;
}

// Whether a joint goes both ways from 0, as an elbow from -60 to 60 does.
export const goesBothWays = ({ min, max }) => min < 0 && max > 0;

// Where a joint stands when it is closed: in the middle, at 0, when it goes both ways, or else at the start of its way.
export const closedPlace = (j) => (goesBothWays(j) ? 0 : j.min);

const plain = (text) => text.toLowerCase().replace(/[.,!?]/g, '').replace(/[-_\s]+/g, ' ').trim();

const hasWords = (group, said) => said.split(' ').every((w) => plain(group).split(' ').includes(w));
const isCalled = (f, said) => [f.id, f.label ?? ''].some((n) => plain(n) === said);

// The steps that a name means: all of the group with that name, or else with these words in its name, or else only the step called just that.
export function stepsNamed(name, part) {
  const said = plain(name);
  const ways = [(f) => f.group && plain(f.group) === said, (f) => f.group && hasWords(f.group, said), (f) => isCalled(f, said)];
  return ways.map((fits) => part.features.filter(fits)).find((steps) => steps.length) ?? [];
}

// Whether any step or piece of the part has just this name.
export const hasNamed = (name, part) => part.features.some((f) => isCalled(f, plain(name)) || (f.group && plain(f.group) === plain(name)));

// Whether the part itself or any of its steps or pieces has all of these words in its name.
export const isNameIn = (said, part) => [part.name, ...part.features.flatMap((f) => [f.id, f.label, f.group])].some((name) => name && hasWords(name, said));

const POINTS = /\b(?:this|that|here|it)\b/;

// Whether a sentence points at something without naming a step, as in "make this thicker". What comes right after "this" or
// "that" is what they point at, so "make this hole bigger" names none.
export function pointsOnly(text, part) {
  const said = plain(text.replace(/’/g, "'"));
  if (!POINTS.test(said)) return false;
  const rest = ` ${said.replace(/\b(this|that) (?!the\b)[\w'-]+/g, '$1')} `;
  const one = (name) => name.replace(/s$/, '');
  return !part.features.some((f) => [f.id, f.label, f.group].some((name) => name && [one(plain(name)), `${one(plain(name))}s`].some((n) => rest.includes(` ${n} `))));
}

// The groups that a step, joint or tie names, its own among them.
const NAMES_GROUP = ['group', 'on', 'of', 'for', 'to'];
export const groupsIn = (v) => [...NAMES_GROUP.map((key) => v[key]), ...[v.groups ?? []].flat()].filter((name) => typeof name === 'string');

// A copy of the part in which the group `old` is called `name`, wherever a step, joint or tie names it.
// Ids, labels and sizes stay as they are, also those that are the same word.
export function renameGroup(part, old, name) {
  const next = clone(part);
  const renamed = (group) => (group === old ? name : group);
  for (const v of [next.features, next.joints ?? [], next.ties ?? []].flat()) {
    for (const key of NAMES_GROUP) if (v[key] === old) v[key] = name;
    if (v.groups) v.groups = Array.isArray(v.groups) ? v.groups.map(renamed) : renamed(v.groups);
  }
  return next;
}

// The pieces that a sentence names after a start such as /^hide the /: one, or a list such as "the lid, the spring and base".
// `words` is the sentence in plain words, and `text` as it was said, with its commas. `fits` tells whether names can be meant.
// It is asked about the whole as one name first, for a piece called "nut and bolt". Null when neither fits.
export function piecesListed(start, words, text, fits) {
  const [verb] = start.exec(words) ?? [];
  if (!verb) return null;
  const whole = words.slice(verb.length);
  if (fits([whole])) return [whole];
  const said = text.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ');
  const at = said.indexOf(verb);
  if (at < 0) return null;
  const names = said.slice(at + verb.length).split(/,(?!\s*(?:please|now|for me|again)\b)|\band\b/).map((name) => plainWords(name).replace(/^the /, '')).filter(Boolean);
  return names.length > 1 && fits(names) ? [...new Set(names)] : null;
}

// The same for "bring back the lid and the spring" and "bring the lid and the spring back".
export function piecesBrought(words, text, fits) {
  const backFirst = (said) => said.replace(/\bbring\s+(the\b.*)\sback\b/is, 'bring back $1');
  return piecesListed(/^bring back the /, /^bring the .+ back$/.test(words) ? backFirst(words) : words, backFirst(text), fits);
}

const NAMES_PIECE = /^(?:(?<moves>open|close|shut)|hide|show|unhide|remove|delete|get rid of) (?=.)/;
const BEFORE_NAME = /^(?:(this|that)|my|the) /;

// "Open lid", "hide my lid" or "remove lid and spring" in plain words as "open the lid", "hide the lid" and "remove the lid and the spring", which the commands know.
// Null unless all that follows the verb is names, each of one thing on the part. For what opens or closes that is what moves with it.
// While they may be `pointing` at something, "this hole" counts only when nothing else is like it.
export function withThe(words, text, part, pointing = false) {
  const [verb] = NAMES_PIECE.exec(words) ?? [];
  if (!verb) return null;
  const { moves } = NAMES_PIECE.exec(words).groups;
  const bare = (name) => name.replace(BEFORE_NAME, '');
  const isKnown = (name) => {
    if (moves) return movesOnePiece(bare(name), part);
    const steps = stepsNamed(bare(name), part);
    const isOne = steps.length === 1 || (steps.length > 1 && steps.every((f) => f.group && f.group === steps[0].group));
    return isOne && !(pointing && BEFORE_NAME.exec(name)?.[1] && !isOnlyNamed(bare(name), part));
  };
  const names = piecesListed(new RegExp(`^${verb}`), words, text, (all) => all.every(isKnown));
  return names && `${verb}the ${names.map(bare).join(' and the ')}`;
}

const ONE_NAME = /^(?!.*\b(?:it|that|them)$)(?:[\w'-]+(?: [\w'-]+)?|the(?: (?!(?:is|are|was|were|has|have|should|must|needs?|can|goes|looks?)\b)[\w'-]+){1,4})$/;

// Whether what is said after "hide the lid and" may start with one more name, as in "handle" or "the big red handle".
// A remark such as "thank you" is none, and neither is "thicken it".
export function mayStartWithName(rest) {
  const [first] = rest.replace(START, '').split(BREAK);
  return ONE_NAME.test(plainWords(first)) && !onlyFiller(first);
}

// The steps that one name to remove or move means, or null unless it is one whole group or one step.
function stepsMeant(name, part) {
  const said = plain(name);
  const steps = stepsNamed(name, part);
  const [first] = steps;
  if (!first) return null;
  const inGroup = (f) => (f.group ?? '') === (first.group ?? '');
  const others = part.features.filter((f) => !steps.includes(f));
  if (steps.length > 1 && (others.some(inGroup) || !steps.every(inGroup))) return null;
  // "The hole" is not all of "hole_plate", though "the lid" is all of "top_lid".
  if (!(steps.length === 1 && isCalled(first, said)) && !plain(first.group ?? '').endsWith(said)) return null;
  return others.some((f) => isCalled(f, said)) ? null : steps;
}

// Whether one name to remove means one whole group or one step, and nothing else has these words in its name or is of that type.
export function isOnlyNamed(name, part) {
  const steps = stepsMeant(name, part);
  const has = (f, t) => [f.group, f.label, f.id, f.type].some((own) => plain(own ?? '').split(' ').some((w) => sameButPlural(w, t)));
  return steps !== null && !part.features.some((f) => !steps.includes(f) && plain(name).split(' ').every((t) => has(f, t)));
}

// Whether these steps hold the first body of a piece without all the rest of it, which is built on that body.
function leavesRest(steps, part) {
  const inGroup = (group) => part.features.filter((f) => (f.group ?? '') === group);
  return [...new Set(steps.map((f) => f.group ?? ''))].map(inGroup).some((all) => steps.includes(all.find(isBody)) && !all.every((f) => steps.includes(f)));
}

// The names of a step as lists of words, without numbers, and whether one of them ends in these words.
const namesOf = (f) => [f.group, f.label, f.id].map((n) => plain((n ?? '').replace(/\d+/g, ' ')).split(' '));
const nameEndsIn = (f, said) => namesOf(f).some((own) => own.length >= said.length && said.every((t, i) => sameButPlural(own.at(i - said.length), t)));

// The steps that "all the holes" means: each one whose own name or group ends in these words, as "Screw hole" and "hole_2" do.
// Null when there is none, or when one more has to do with them, such as a "Hole for the pin" or a hole that is called "Drain".
function everyStepMeant(name, part) {
  const said = plain(name).split(' ');
  const has = (list, t) => list.some((other) => sameButPlural(other, t));
  const steps = part.features.filter((f) => nameEndsIn(f, said));
  const unsure = part.features.some((f) => !steps.includes(f) && said.every((t) => has([...namesOf(f).flat(), f.type], t)));
  return steps.length && !unsure ? steps : null;
}

// What "remove the lid and the spring" takes out: { steps: their ids, groups: those left empty, whose joints go too }.
// Null unless each name means one whole group or one step, and nothing that stays needs any of them.
// With `all`, as in "remove all the holes", the first name may mean several. "All of the lid" is still one lid.
export function removalNamed(names, part, all = false) {
  const found = names.map((name, i) => (all && i === 0 && isPlural(name) ? everyStepMeant : stepsMeant)(name, part));
  return found.includes(null) ? null : removalOf(found.flat().map((f) => f.id), part);
}

// The same for the steps with these ids. Null when something that stays needs any of them.
export function removalOf(ids, part) {
  const steps = part.features.filter((f) => ids.includes(f.id));
  const stay = part.features.filter((f) => !steps.includes(f));
  const groupOf = (v) => v.group ?? '';
  const touched = [...new Set(steps.map(groupOf))];
  const emptied = touched.filter((group) => !stay.some((f) => groupOf(f) === group));
  if (leavesRest(steps, part)) return null;
  const joints = (part.joints ?? []).filter((j) => !emptied.includes(groupOf(j)));
  if ([...stay, ...joints].some((v) => groupsIn(v).some((group) => emptied.includes(group)))) return null;
  if (stay.some((v) => steps.some((f) => f.id === v.outside))) return null;
  return { steps: steps.map((f) => f.id), groups: emptied.filter(Boolean) };
}

// Takes out the steps `ids`, and the joints of `groups` with the ties and moves that need them.
// Returns the names of the sizes that all of it used.
export function takeOut(part, ids, groups = []) {
  const all = () => [...part.features, ...(part.joints ?? []), ...(part.ties ?? [])];
  const before = all();
  part.features = part.features.filter((f) => !ids.includes(f.id));
  if (groups.length && part.joints) {
    part.joints = part.joints.filter((j) => !groups.includes(j.group));
    const { joints } = part;
    keepTies(part, (t) => (t.joints ? t.joints.every((id) => joints.some((j) => j.id === id)) : t.groups.some((g) => hasJoint(joints, g)) && !t.groups.some((g) => groups.includes(g))));
    fitMotion(part);
  }
  const left = new Set(all());
  return new Set(before.filter((v) => !left.has(v)).flatMap((v) => [...paramsUsed(v, part)]));
}

// What the change from `was` to `part` took off the screen: { steps, groups } as removalOf() gives them when it removed steps,
// { hidden: their ids } when it hid some. Null when it did neither, or changed another step or a size too.
export function lastGone(was, part) {
  const now = new Map(part.features.map((f) => [f.id, f]));
  const shown = ({ off, ...f }) => f;
  const stayed = was.features.filter((f) => now.has(f.id));
  if (stayed.length < now.size || stayed.some((f) => !same(shown(f), shown(now.get(f.id))))) return null;
  if (Object.entries(part.params).some(([name, p]) => p.value !== was.params[name]?.value)) return null;
  const gone = was.features.filter((f) => !now.has(f.id));
  const hidden = stayed.filter((f) => !f.off && now.get(f.id).off).map((f) => f.id);
  if (Boolean(gone.length) === Boolean(hidden.length)) return null;
  if (hidden.length) return { hidden };
  const left = [...part.features, ...(part.joints ?? [])]; // the Remove button at a step leaves its joint
  const groups = [...new Set(gone.map((f) => f.group))].filter((group) => group && !left.some((v) => v.group === group));
  return { steps: gone.map((f) => f.id), groups };
}

// Puts `v` from the list `old` into `list`, right after the nearest one before it that is still there.
function intoPlace(list, old, v) {
  const at = (id) => list.findIndex((x) => x.id === id);
  const earlier = old.slice(0, old.indexOf(v)).findLast((x) => at(x.id) >= 0);
  list.splice(earlier ? at(earlier.id) + 1 : 0, 0, clone(v));
}

// The part with what was taken out of it since it was `was`: { steps, groups } as removalNamed() finds them there, with the
// sizes, joints, ties and moves that went along. A size that is still there keeps its value, and a tie to a piece that is gone stays out.
// Null when a step or joint needs something that is gone, or when an id or group is in use again.
export function putBackIn(part, was, { steps, groups }) {
  const next = clone(part);
  const without = clone(was);
  takeOut(without, steps, groups);
  const lists = ['features', 'joints', 'ties'];
  const back = Object.fromEntries(lists.map((key) => [key, (was[key] ?? []).filter((v) => !without[key]?.some((w) => w.id === v.id))]));
  if (lists.some((key) => back[key].some((v) => next[key]?.some((w) => w.id === v.id)))) return null;
  if ([...next.features, ...(next.joints ?? [])].some((v) => groups.includes(v.group))) return null;

  for (const f of back.features) intoPlace(next.features, was.features, f);
  const before = (list, f) => list.slice(0, list.findIndex((x) => x.id === f.id));
  const holds = (list, group) => list.some((f) => (f.group ?? '') === group);
  const loses = (v, old, now) => [v.group ?? '', ...groupsIn(v)].some((group) => holds(old, group) && !holds(now, group));
  if ([...back.features, ...back.joints].some((v) => loses(v, was.features, next.features))) return null;
  if (back.features.some((f) => loses(f, before(was.features, f), before(next.features, f)))) return null; // a hole with no body left to cut
  if (back.features.some((f) => f.outside && !next.features.some((x) => x.id === f.outside))) return null;
  for (const f of next.features) if (steps.includes(f.id)) delete f.off;

  if (back.joints.length) next.joints ??= [];
  for (const j of back.joints) intoPlace(next.joints, was.joints, j);
  const ties = back.ties.filter((t) => (t.joints ? t.joints.every((id) => next.joints?.some((j) => j.id === id)) : t.groups.every((group) => holds(next.features, group))));
  if (ties.length) next.ties ??= [];
  for (const t of ties) intoPlace(next.ties, was.ties, t);
  for (const name of [...back.features, ...back.joints, ...ties].flatMap((v) => [...paramsUsed(v, was)])) {
    if (!Object.hasOwn(next.params, name)) next.params[name] = clone(was.params[name]);
  }
  if (was.motion && same(without.motion, next.motion)) next.motion = clone(was.motion); // else it was changed since
  fitLimits(next);
  if (next.joints) fitMotion(next);
  return next;
}

const WAY = '(?:to(?:wards?)? the )?(?:left|right)|up|down|forwards?|back(?:wards?)?|to(?:wards?)? the (?:front|back)';
// The "over" of "move the hole over 5 mm to the left" adds nothing. In "by over 5 mm" it is more than that, so there it doesn't fit.
const moveBy = (way) => new RegExp(`^(?:move|shift|slide|nudge|push|pull|bring|scoot) the (?<name>.+?) (?:(?:over )?(?:by )?# (?<after>${way})|(?<before>${way}) (?:over )?(?:by )?#)$`);
const MOVE = moveBy(WAY);
const MOVE_HIGHER = moveBy('higher|lower');
const RAISE = /^(?<verb>raise|lift|lower) the (?<name>.+?) (?:by )?#$/;
const NUDGE = new RegExp(`^nudge the (?<name>.+?) (?<before>${WAY})$`);
const BY_A_BIT = new RegExp(`(?<= )${A_BIT}(?= |$)`);
// "The hole needs to go 5 mm to the left" and "put the hole 5 mm higher" as a "move the hole ...". In "should be over 5 mm to the left" it is more than that.
const WISHED = /^(?:put the (?<put>.+?)|the (?<name>.+?) (?:should|must|(?:needs?|has|have|ought) to) (?:be moved|move|(?<loose>go|be(?! over))))(?= )/;
const FURTHER_ON = new RegExp(` (?:further|farther)(?= (?:${WAY})(?: (?:by )?#)?$)`); // "5 mm further left", "further to the left by 5 mm"
// "The slot is 5 mm too high" or "too far left by 5 mm": it is to go the opposite way.
const MISPLACED = new RegExp(`^the (?<name>.+?)(?: is| are|'s) (?:# )?too (?<wrong>high|low|far (?:${WAY}))(?: by #)?$`);
const OPPOSITE = { high: 'lower', low: 'higher', up: 'down', down: 'up', left: 'to the right', right: 'to the left', forward: 'back', front: 'back', back: 'forward' };
export const sideOf = (way) => way.split(' ').at(-1).replace(/(?<=back)wards?$|s$/, '');
export const WAYS = { left: [0, -1], right: [0, 1], forward: [1, -1], front: [1, -1], back: [1, 1], up: [2, 1], higher: [2, 1], down: [2, -1], lower: [2, -1] }; // the axis, and which way along it

// Whether all copies of a step go the same way when its "at" moves along axis `k`. Those turned about a fixed point or mirrored along that axis do not.
function movesStraight(f, k) {
  const along = (axis) => Boolean(axisVector(axis)[k]);
  if (f.rot?.about && !along(f.rot.axis ?? '+Z')) return false;
  return [f.repeat ?? []].flat().every(({ circle, mirror }) => (circle ? along(circle.axis ?? '+Z') : !mirror || !along(mirror)));
}

// Whether edges are picked by where they are along axis `k`, so that they are others after a move.
const picksByPlace = (edges, k) => [edges ?? []].flat().some((e) => e?.near || e?.['xyz'[k]] !== undefined);

function movedAt(at, k, by) {
  if (Array.isArray(at[0])) return at.map((spot) => movedAt(spot, k, by));
  const sum = (v) => (typeof v === 'number' ? +(v + by).toFixed(6) : `${v} ${by < 0 ? '-' : '+'} ${Math.abs(by)}`);
  return at.map((v, i) => (i === k ? sum(v) : v));
}

// How far "a bit" is, in `unit`: about 2 percent of the longest side in mm, as 1, 2 or 5 times a power of ten, or in inches as on a ruler.
function littleWay(longest, unit) {
  const share = (0.02 * longest) / MM[unit];
  if (unit === 'in') return Math.max(1 / 32, 2 ** Math.round(Math.log2(share)));
  const ten = 10 ** Math.floor(Math.log10(share));
  const [nearest] = [1, 2, 5, 10].map((n) => +(n * ten).toFixed(6)).sort((a, b) => Math.abs(a - share) - Math.abs(b - share));
  return Math.max(0.5 / MM[unit], nearest);
}

// The move in a sentence that says where a thing should be or what is wrong with its place, with # for the distance, or null.
function moveWished(sentence, asks) {
  const { name, wrong } = MISPLACED.exec(sentence)?.groups ?? {};
  if (name) return asks ? null : { name, after: OPPOSITE[sideOf(wrong)], loose: !wrong.startsWith('far ') };
  const wish = WISHED.exec(sentence)?.groups;
  if (!wish || (wish.name && asks)) return null; // "the hole should be 5 mm higher?"
  const far = sentence.includes('#');
  const move = sentence.replace(WISHED, `move the ${wish.put ?? wish.name}`).replace(FURTHER_ON, far ? '' : ' #');
  const wished = MOVE.exec(move) ?? MOVE_HIGHER.exec(move);
  return wished && { ...wished.groups, loose: Boolean(wish.loose) };
}

// The move that a sentence asks for, or null: { value, unit, name, and the way as `before` or `after` the distance, `before` when there is none }.
// `loose` is whether it only says where the thing should go or be, which up or down may be about its height or depth.
// `mayResize` has the words, without "about" and the like, when they can also be about a size, and `numbered` is the name with a bare number that may belong to it, as in "raise the rib 2".
export function moveAsked(spoken, fallbackUnit, longest, question) {
  const { words: w, sizes } = readSizes(withoutStart(plainWords(spoken), question));
  const asks = /\?\s*$/.test(spoken);
  if (!sizes.length) {
    if (!(longest > 0)) return null;
    const little = { value: littleWay(longest, fallbackUnit), unit: fallbackUnit };
    const sentence = w.join(' ').replace(BY_A_BIT, '#');
    const asked = MOVE.exec(sentence) ?? NUDGE.exec(w.join(' '));
    if (asked) return { ...asked.groups, ...little };
    const wished = moveWished(sentence, asks);
    // Any small number shows whether "the slot is too high" can be about a size.
    return wished && { ...wished, ...little, mayResize: (sentence.includes('#') ? sentence : `${sentence} by #`).replace('#', '0.1 mm') };
  }
  if (sizes.length > 1) return null;
  const [{ value, unit: given, from, to }] = sizes;
  const said = w.slice(from, to);
  const unit = given ?? fallbackUnit;
  if (!(value > 0) || !Object.hasOwn(MM, unit) || (!given && (workshopFraction(said) || (saysHundreds(said, 0) && !HUNDREDS_IN.has(unit))))) return null;
  const sentence = [...w.slice(0, from), '#', ...w.slice(to)].join(' ').replace(ROUGH_WAY, '');
  const mayResize = sentence.replace('#', said.join(' '));
  const wished = moveWished(sentence, asks);
  if (wished) return { ...wished, value, unit, mayResize };
  const asked = MOVE.exec(sentence);
  if (asked) return { ...asked.groups, value, unit };
  const higher = MOVE_HIGHER.exec(sentence);
  if (higher) return { ...higher.groups, value, unit, mayResize };
  const { verb, name } = RAISE.exec(sentence)?.groups ?? {};
  return name ? { name, after: verb === 'lower' ? 'down' : 'up', value, unit, mayResize, numbered: given ? null : `${name} ${value}` } : null;
}

const hasPlace = (f) => !['copy', 'pocket', 'shell', 'fillet', 'chamfer'].includes(f.type) && !f.within && groupsIn(f).every((group) => group === f.group);

// Whether these steps can move along each of the `axes` by a change of their "at" alone, with nothing else that goes by where they are.
function mayMove(steps, part, axes) {
  const groups = new Set(steps.map((f) => f.group).filter(Boolean));
  const needs = [...part.features.flatMap((f) => groupsIn(f).filter((group) => group !== f.group)), ...[...(part.joints ?? []), ...(part.ties ?? [])].flatMap(groupsIn)];
  if (needs.some((group) => groups.has(group)) || !steps.every(hasPlace)) return false;
  const inGroup = part.features.filter((f) => (f.group ?? '') === (steps[0].group ?? ''));
  return axes.every((k) => steps.every((f) => movesStraight(f, k) && !picksByPlace(f.round?.edges, k)) && !inGroup.some((f) => picksByPlace(f.edges, k)));
}

const ACROSS = '(?: (?:from )?(?:(?<x>left to right|right to left|side to side)|(?<y>front to back|back to front)))?';
const CENTER = new RegExp(`^(?:re ?)?cent(?:er|re) (?:the (?<name>.+?)|it)${ACROSS}$`);
const TO_MIDDLE = new RegExp(`^(?:move|shift|slide|put) the (?<name>.+?) (?:(?:back|over) )?(?:right )?(?:in|into|to) the (?:middle|cent(?:er|re))(?: of the (?<on>.+?))?${ACROSS}$`);
const THE_BODY = /^(?:box|body|part|model)$/; // what the body may be called whatever its own name is

// What "center the slot" or "move the rib to the middle of the box" asks for: { name, on, only }, or null. `on` is the body it names, `only` the one axis
// of "left to right" or "front to back". Without a name it is "it", which takes such a direction, as a plain "center it" may be about the view.
function centerSaid(spoken, question) {
  const said = withoutStart(plainWords(spoken), question).replace(/-/g, ' ');
  const { name, on, x, y } = (CENTER.exec(said) ?? TO_MIDDLE.exec(said))?.groups ?? {};
  const only = x ? 0 : y ? 1 : null;
  return name || only !== null ? { name, on, only } : null;
}

// ---------- the middle of a step, as an expression ----------

const inBrackets = (v) => (/^\w+$/.test(v) ? v : `(${v})`);
function plus(a, b, sign = 1) {
  if (typeof a === 'number' && typeof b === 'number') return +(a + sign * b).toFixed(6);
  if (b === 0) return a;
  if (typeof b === 'number') return `${a} ${sign * b < 0 ? '-' : '+'} ${Math.abs(b)}`;
  if (a === 0) return sign > 0 ? b : `-${inBrackets(b)}`;
  return `${a} ${sign < 0 ? '-' : '+'} ${inBrackets(b)}`;
}
const times = (v, by) => (typeof v === 'number' ? +(v * by).toFixed(6) : by === 1 ? v : by === 0.5 ? `${inBrackets(v)}/2` : `${inBrackets(v)}*${by}`);

// The lowest and highest of some places as the part is now.
function endsAmong(list, num) {
  const sorted = [...list].sort((a, b) => num(a) - num(b));
  return [sorted[0], sorted.at(-1)];
}
function halfwayAmong(list, num) {
  const [low, high] = endsAmong(list, num);
  return low === high ? low : times(plus(low, high), 0.5);
}

const unread = () => {
  throw new Error('its middle cannot be read');
};
// The corners of an outline or profile of straight sides. Where an arc or curve reaches is not in its points.
const cornersOf = (list) => list.filter(Boolean).map((p) => (Array.isArray(p) ? p : p.line ?? unread()));
const outlineOf = (shape) => cornersOf([shape.start, ...(shape.to ?? shape.points ?? unread())]);
const axisOfStep = (f) => axisVector(f.axis ?? (f.type === 'hole' ? '-Z' : '+Z'));
const shapesOf = (f) => (f.sections ? f.sections.map((x) => x.shape) : f.shape ? [f.shape] : []);

// Where the middle of a rack that is not turned is along its direction `n`. It is drawn around a tooth on its pitch line, not around its middle.
const rackMiddle = ({ teeth, module, h }, n, num) => (n ? times(plus(module, h, -1), 0.5) : times(module, rackAside(num(teeth))));

// How far the middle of an outline is from where it is drawn, along its direction `n`.
function shapeMiddle(shape, n, num) {
  if (shape.also?.length || shape.band || shape.kind === 'belt') unread();
  const c = shape.c?.[n] ?? 0;
  if (!['path', 'rack'].includes(shape.kind)) return c;
  if (shape.angle) unread();
  if (shape.kind === 'rack') return plus(c, rackMiddle(shape, n, num));
  return plus(c, halfwayAmong(outlineOf(shape).map((p) => p[n]), num));
}

// Where a step begins and ends along its own axis, counted from its "at".
function lengthwise(f, num) {
  if (f.profile) return endsAmong(cornersOf(f.profile).map((p) => p[1]), num);
  if (f.sections) return endsAmong(f.sections.map((x) => x.h), num);
  const length = f.type === 'extrude' || f.type === 'hole' ? f.depth : f.h;
  return f.both ? [times(length, -0.5), times(length, 0.5)] : [0, length];
}

// How far the middle of one solid of a step is from its "at" along axis `k`. Throws when that can't be read.
function middleFrom(f, k, num) {
  if (f.type === 'sphere' && !f.hollow && !f.rot) return 0;
  if (f.type === 'sheet' && !f.rot) return halfwayAmong(f.rows.flat().map((p) => p[k]), num);
  if (!['extrude', 'cylinder', 'hole', 'revolve', 'loft', 'spring', 'thread', 'gear'].includes(f.type) || f.within || f.wrap || f.dome) unread();
  if (f.type === 'revolve' && num(f.angle ?? 360) !== 360) unread();
  const dir = axisOfStep(f);
  const own = dir.findIndex(Boolean);
  const aside = (n) => {
    const all = shapesOf(f).map((shape) => shapeMiddle(shape, n, num));
    return all.every((v) => v === all[0]) ? all[0] ?? 0 : unread();
  };
  // Turned about its own axis it stays where it is, if it is drawn around that.
  if (f.rot && (f.rot.about || !axisVector(f.rot.axis)[own] || aside(0) !== 0 || aside(1) !== 0)) unread();
  if (k !== own) return aside([0, 1, 2].filter((i) => i !== own).indexOf(k));
  return f.both ? 0 : times(halfwayAmong(lengthwise(f, num), num), dir[k]);
}

// The same for all copies that a step makes in rows from one position.
function rowMiddle(f, k, num) {
  return [f.repeat ?? []].flat().reduce((sum, { linear }) => {
    const step = linear?.step[k] ?? 0;
    if (step === 0 || linear.centered) return sum;
    const gaps = plus(linear.count, 1, -1);
    return plus(sum, typeof gaps === 'number' ? times(step, gaps / 2) : `${inBrackets(step)}*(${gaps})/2`);
  }, middleFrom(f, k, num));
}

// How far one solid of a step reaches from its middle along axis `k`, in mm.
function reachOf(f, k, num) {
  if (f.type === 'sphere') return num(f.size?.[k] ?? f.d) / 2;
  if (f.type === 'sheet') {
    const [low, high] = endsAmong(f.rows.flat().map((p) => p[k]), num);
    return (num(high) - num(low) + num(f.t)) / 2;
  }
  const own = axisOfStep(f).findIndex(Boolean);
  if (k === own) {
    const [from, to] = lengthwise(f, num).map(num);
    return Math.abs(to - from) / 2;
  }
  if (f.type === 'gear') return num(gearAcross(f)) / 2;
  if (f.profile) return Math.max(...cornersOf(f.profile).map((p) => num(p[0])));
  const n = [0, 1, 2].filter((i) => i !== own).indexOf(k);
  const across = (shape) => {
    if (shape.kind === 'belt') unread();
    if (shape.kind === 'text') return 0; // its width is not known here
    if (shape.kind === 'gear') return num(gearAcross(shape)) / 2;
    if (shape.kind === 'path') {
      const [low, high] = endsAmong(outlineOf(shape).map((p) => p[n]), num);
      return (num(high) - num(low)) / 2;
    }
    const [w, h] = shape.kind === 'rack' ? rackSize(shape) : shape.kind === 'slot' ? [shape.len, shape.w] : [shape.w ?? shape.d ?? shape.af, shape.h ?? shape.d ?? shape.af];
    const turned = (num(shape.angle ?? 0) * Math.PI) / 180;
    const [along, over] = [Math.abs(Math.cos(turned)), Math.abs(Math.sin(turned))];
    return (n ? num(w) * over + num(h) * along : num(w) * along + num(h) * over) / 2;
  };
  return Math.max(...(shapesOf(f).length ? shapesOf(f).map(across) : [num(f.d) / 2, num(f.d2 ?? f.d) / 2]));
}

const spotsOf = (f) => (Array.isArray(f.at?.[0]) ? f.at : [f.at ?? [0, 0, 0]]);

// The axis that is square to the face of `body` that a step sits on, or null when that is not clear.
// A cut goes in along it. Something added stands out of the body that way, whichever way it is drawn.
function faceAxis(f, body, num) {
  if (cutsAway(f)) return f.type === 'sphere' ? null : axisOfStep(f).findIndex(Boolean);
  const axes = [0, 1, 2];
  const [middle, reach, own] = [axes.map((k) => num(spotsOf(body)[0][k]) + num(middleFrom(body, k, num))), axes.map((k) => reachOf(body, k, num)), axes.map((k) => reachOf(f, k, num))];
  const found = spotsOf(f).map((spot) => {
    const away = axes.map((k) => Math.abs(num(spot[k]) + num(rowMiddle(f, k, num)) - middle[k]));
    const outside = axes.filter((k) => away[k] > reach[k] - 1e-6);
    const [first, ...more] = outside.length ? outside : axes.filter((k) => away[k] + own[k] > reach[k] + 1e-6);
    if (more.length) return null;
    return first ?? (f.type !== 'sphere' && axisOfStep(f)[2] ? 2 : null); // inside a hollow body it stands on the floor
  });
  return found.every((k) => k === found[0]) ? found[0] : null;
}

// An expression as a plain number when none of the sizes in it matter, as in "w/2 - w/2 + 30".
function settled(v, part) {
  if (typeof v !== 'string' || /[a-z]\w*\s*\(/i.test(v)) return v;
  const scope = scopeOf(part);
  const other = (by) => Object.fromEntries(Object.entries(scope).map(([name, size], i) => [name, size * (1 + by / (i + 2)) + by]));
  const [now, ...others] = [scope, other(0.37), other(1.13)].map((sizes) => evaluate(v, sizes));
  return others.every((w) => Math.abs(w - now) < 1e-6) ? +now.toFixed(6) : v;
}

// The steps with their middle on that of `body` along axis `k`, or null when they are not alike on both sides of their own middle.
function centeredAlong(steps, body, k, part, num) {
  const alike = ({ id, label, at, group, ...rest }) => JSON.stringify(rest);
  const all = steps.flatMap((f) => spotsOf(f).map((spot) => {
    const place = plus(spot[k], rowMiddle(f, k, num));
    return { place, now: num(place), kind: alike(f) };
  }));
  const middle = halfwayAmong(all.map(({ place }) => place), num);
  const sideways = (sign) => all.map(({ now, kind }) => ({ far: sign * (now - num(middle)), kind })).sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.far - b.far));
  const back = sideways(-1);
  if (!sideways(1).every(({ far, kind }, i) => kind === back[i].kind && Math.abs(far - back[i].far) < 1e-6)) return null;
  const target = plus(spotsOf(body)[0][k], middleFrom(body, k, num));
  return steps.map((f) => {
    const own = rowMiddle(f, k, num);
    const spots = spotsOf(f).map((spot) => {
      const place = plus(spot[k], own) === middle ? plus(target, own, -1) : plus(target, settled(plus(spot[k], middle, -1), part));
      return spot.map((v, i) => (i === k ? settled(place, part) : v));
    });
    return { ...f, at: Array.isArray(f.at?.[0]) ? spots : spots[0] };
  });
}

// What "center the slot" does: { name, steps: as they are after it, centered: true, already: whether they were there }. The middle is that of the first body
// in the same group, or of the body that is named, in the two directions of the face that the steps sit on. It follows the sizes of that body.
// Null when the names are not clear, the steps can't move alone, or a middle can't be worked out.
function stepsCentered({ name, on, only }, part, pointed) {
  const meant = (said) => {
    if (said) return stepsMeant(said, part);
    const first = part.features.find(isBody);
    const loose = part.features.filter((f) => (pointed ? f.id === pointed : f !== first && hasPlace(f)));
    return loose.length === 1 ? loose : null;
  };
  let steps = meant(name);
  // In "center the hole in the lid" the lid may be what it goes by.
  const [, thing, place] = (!steps && !on && /^(.+?) (?:in|on) the (.+)$/.exec(name ?? '')) || [];
  if (thing) [steps, on] = [meant(thing), place];
  if (!steps || leavesRest(steps, part)) return null;
  const named = on && stepsNamed(on, part).length ? stepsMeant(on, part) : !on || THE_BODY.test(on) ? part.features.filter((f) => (f.group ?? '') === (steps[0].group ?? '')) : null;
  const body = named?.find(isBody);
  if (!body || steps.includes(body) || body.repeat || spotsOf(body).length > 1) return null;
  const scope = scopeOf(part);
  const num = (v) => evaluate(v, scope);
  try {
    // With a direction given, a face that is not clear does not matter.
    const faces = [...new Set(steps.map((f) => faceAxis(f, body, num)))];
    if (only === null ? faces.length > 1 || faces[0] === null : faces.includes(only)) return null;
    const axes = only === null ? [0, 1, 2].filter((k) => k !== faces[0]) : [only];
    if (!mayMove(steps, part, axes)) return null;
    const moved = axes.reduce((list, k) => list && centeredAlong(list, body, k, part, num), steps);
    if (!moved) return null;
    return { name: name ? thing ?? name : plain(steps[0].label || steps[0].id), steps: moved, centered: true, already: moved.every((f, i) => same(spotsOf(f), spotsOf(steps[i]))) };
  } catch {
    return null; // a place or size that can't be read
  }
}

// What "move the holes 5 mm to the left", "shift the ribs up by 3 mm" or "raise the lid 2 mm" does: { name, steps: as they are after it, value, unit, way }.
// So do wishes with a number: "the hole needs to go 5 mm to the left", "the hole should be 5 mm higher", "put the hole 5 mm higher".
// So does what is wrong with a place: "the slot is 5 mm too high", "the rib is too far left".
// Without a number, as in "move the holes a bit to the left", "nudge the ribs up" or "the rib should be further left", it goes by `longest`, the longest side of the model in mm.
// Null for anything else, and when the name is not clear, the piece is on a joint, or more would have to change than where the steps are.
// After a yes or no `question` a "yeah" is its answer, see withoutStart().
// "Center the slot" gives { name, steps, centered, already }, see stepsCentered(). `pointed` is the id of the step that "it" means there, when they clicked on one.
export function stepsMoved(spoken, part, fallbackUnit = 'mm', longest = 0, question = '', pointed = null) {
  const centered = centerSaid(spoken, question);
  if (centered) return stepsCentered(centered, part, pointed);
  const { name, before, after, value, unit, mayResize, numbered, loose } = moveAsked(spoken, fallbackUnit, longest, question) ?? {};
  // In "slide the seat back 5 mm" the piece may be called "seat back", and then no direction is given.
  if (!name || (before && stepsNamed(`${name} ${before}`, part).length)) return null;
  if (numbered && stepsNamed(numbered, part).length) return null;
  const steps = stepsMeant(name, part);
  if (!steps || leavesRest(steps, part)) return null;
  if (mayResize && quickEdits(mayResize, part, fallbackUnit)) return null; // "lower the height by 5 mm"

  const side = sideOf(before ?? after);
  const [k, sign] = WAYS[side];
  // "The rib should be 5 mm higher" or "is 5 mm too low" may mean a taller rib, and "the hole needs to go 5 mm down" a deeper hole.
  if (loose && k === 2 && (side === 'down' || !steps.every(cutsAway))) return null;
  if (!mayMove(steps, part, [k])) return null;
  const by = +(sign * toBase(value, unit)).toFixed(6);
  return { name, steps: steps.map((f) => ({ ...f, at: movedAt(f.at ?? [0, 0, 0], k, by) })), value, unit, way: before ?? after };
}

// ---------- how many copies a step has ----------

// "There should be 6 feet" as "there should be 6 feet_", so that readSizes() takes no name of a step for a unit.
const withoutUnits = (text) => words(text).map((t) => (Object.hasOwn(UNIT_WORDS, t) ? `${t}_` : t)).join(' ');
const MANY_INSTEAD = new RegExp(`^(?:make|make it|make that|there should be|${WISHES}) # (?<thing>.+) instead of #$`);
const ASKS_LENGTH = /\b(?:long|wide|high|tall|deep|thick|big|large|far|size|length|width|height|depth|thickness|diameter)\b/;

// "Another foot" and "an extra foot" are one more. Any copy will do for "one of the feet", as those left stand evenly again, but not for "the left one of the feet".
const ONE_MORE = /\b(?:another|an (?:extra|additional))\b/;
const SOME_LESS = /^(?:remove|delete|get rid of|erase|take away|scrap|ditch) # (?:of the )?(?!of )(?<less>.+)$/;

// The count that a sentence asks for, or null: { thing, to } for a new one, with `was` in "four feet instead of six", or { thing, by } for "two more feet".
function countAsked(spoken, question) {
  if (/\?\s*$/.test(spoken)) return null;
  const { words: w, sizes } = readSizes(withoutUnits(withoutStart(plainWords(spoken), question).replace(ONE_MORE, 'one more')));
  if (!sizes.length || sizes.length > 2 || sizes.some(({ value, unit }) => unit || !Number.isInteger(value))) return null;
  const numberAt = new Map(sizes.map((size) => [size.from, size]));
  const sentence = bareSentence(w.flatMap((t, i) => (numberAt.has(i) ? ['#'] : sizes.some(({ from, to }) => i > from && i < to) ? [] : [t])).map((t) => t.replace(/_$/, '')));
  const [{ value }, second] = sizes;
  if (second) {
    const { thing } = MANY_INSTEAD.exec(sentence)?.groups ?? {};
    return thing ? { thing, to: value, was: second.value } : null;
  }
  const { more, less } = [...COUNT_BY, SOME_LESS].map((pattern) => pattern.exec(sentence)?.groups).find(Boolean) ?? {};
  if (more ?? less) return { thing: more ?? less, by: more ? value : -value };
  const { thing } = (!sentence.startsWith('#') && HOW_MANY.exec(sentence)?.groups) || {}; // a bare "6 feet" may be a length
  if (!thing || (Object.hasOwn(UNIT_WORDS, thing) && ASKS_LENGTH.test(plain(question)))) return null;
  return { thing, to: value };
}

// The one step whose id or label ends in these words, or null when another one of its kind has them in its name too. The "Foot holes" are no feet.
function stepCounted(thing, part) {
  const said = pieceWords(thing);
  const namesOf = (f) => [f.id, f.label ?? ''].map((name) => plain(name.replace(/\d+/g, ' ')).split(' '));
  const endsSo = (own) => own.length >= said.length && said.every((t, i) => sameButPlural(own.at(i - said.length), t));
  const has = (own) => said.every((t) => own.some((other) => sameButPlural(other, t)));
  const [step, ...more] = said.length ? part.features.filter((f) => namesOf(f).some(endsSo)) : [];
  if (!step || more.length) return null;
  const alike = part.features.some((f) => f !== step && cutsAway(f) === cutsAway(step) && [...namesOf(f), [f.type]].some(has));
  return alike ? null : step;
}

// The count of a step that is repeated once, round a full circle or in a row, when it is a plain number, or else null.
function plainCount(f, scope) {
  const [rep, ...more] = [f.repeat ?? []].flat();
  const { count } = rep?.linear ?? rep?.circle ?? {};
  if (more.length || spotsOf(f).length > 1 || !Number.isInteger(count)) return null;
  return rep.circle && Math.abs(evaluate(rep.circle.angle ?? 360, scope) - 360) > 1e-6 ? null : count;
}

function withCount(f, count) {
  const again = (rep) => (rep.linear ? { ...rep, linear: { ...rep.linear, count } } : { ...rep, circle: { ...rep.circle, count } });
  return { ...f, repeat: Array.isArray(f.repeat) ? f.repeat.map(again) : again(f.repeat) };
}

// The other steps cut at each copy of `step`, such as the screw holes through the feet, which need the same count.
// Null when something else is repeated there, or when the cuts would not follow the copies.
function cutsAtCopies(step, count, part, scope) {
  const spots = (f) => {
    try {
      return standsAt(f, scope) ?? [];
    } catch {
      return []; // a size it uses is not there; the engine reports it
    }
  };
  const [now, next] = [step, withCount(step, count)].map(spots);
  if (!now.length || !next.length) return null;
  const size = sizesAcross(step, scope);
  const across = size.across.filter((v) => v !== undefined);
  const reach = across.length ? Math.max(...across) / 2 : 1;
  // Something of another height that only passes over a copy is not at it. A cut right through has no height.
  const reachAlong = (f) => (f.depth === 'through' || step.depth === 'through' ? Infinity : ((size.long ?? Infinity) + (sizesAcross(f, scope).long ?? Infinity)) / 2 + 1);
  const isAt = (f) => {
    const far = reachAlong(f);
    return (a, b) => {
      const apart = a.mid.map((v, k) => v - b.mid[k]);
      const along = dot(apart, b.dir);
      return Math.abs(along) <= far && Math.hypot(...apart.map((v, k) => v - along * b.dir[k])) <= reach;
    };
  };
  const follow = (f, copies) => {
    const theirs = spots(f);
    return theirs.length === copies.length && theirs.every((spot, i) => isAt(f)(spot, copies[i]));
  };
  const there = part.features.filter((f) => {
    const theirs = f === step || f.off ? [] : spots(f);
    return theirs.length > 1 && theirs.some((spot) => now.some((copy) => isAt(f)(spot, copy)));
  });
  const fits = (f) => cutsAway(f) && plainCount(f, scope) !== null && follow(f, now) && follow(withCount(f, count), next);
  return there.every(fits) ? there : null;
}

// What "there should be 6 feet", "make four feet instead of six" or "add two more feet" does to a step that is repeated round a full circle, which
// stays full, or in a row, which keeps its spacing: { name, count, steps: as they are after it, along: the names of the cuts that go with it }.
// Null when it is not clear which step is meant, when it has no plain count or has that many already, and when more would have to change.
// After a yes or no `question` a "yeah" is its answer, see withoutStart(). After one for a length, "make it 6 feet" gives that.
export function stepsCounted(spoken, part, question = '') {
  const asked = countAsked(spoken, question);
  const step = asked && !countsOf(asked.thing, part) ? stepCounted(asked.thing, part) : null;
  if (!step || step.off) return null;
  const inOther = (f) => step.group && f.group !== step.group && groupsIn(f).includes(step.group); // a copy of the whole piece has them too
  if (part.features.some((f) => inOther(f) || ((f.group ?? '') === (step.group ?? '') && [f.edges ?? []].flat().some((e) => e?.near)))) return null;
  try {
    const scope = scopeOf(part);
    const now = plainCount(step, scope);
    const count = asked.to ?? now + asked.by;
    if (now === null || count < 1 || count === now || (asked.was ?? now) !== now) return null;
    const cuts = cutsAtCopies(step, count, part, scope);
    return cuts && { name: pieceWords(asked.thing).join(' '), count, steps: [step, ...cuts].map((f) => withCount(f, count)), along: cuts.map((f) => plain(f.label || f.id)) };
  } catch {
    return null; // a place or size that can't be read
  }
}

// "Six feet", "One foot", "24 ribs".
function manySaid(count, name) {
  const all = name.split(' ');
  const last = all.pop();
  const [single] = Object.entries(IRREGULAR).find(([, many]) => many === last) ?? [isPlural(last) ? last.replace(/ies$/, 'y').replace(/(?<=[sxz]|ch|sh)es$|(?<=[^y])s$/, '') : last];
  return [count <= 12 ? Object.keys(ONES)[count] : count, ...all, count === 1 ? single : plural(single)].join(' ');
}

export function countedSaid({ name, count, along }) {
  const said = [name, ...along].map((thing) => manySaid(count, thing));
  const list = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0];
  return `${list[0].toUpperCase()}${list.slice(1)} now.`;
}

// Whether `steps`, as stepsMoved() gives them, stand anywhere else than now. The same place can be written in two ways, as "w/2" and "w - w/2".
export function reallyMoves(steps, part) {
  const scope = scopeOf(part);
  const places = (f) => spotsOf(f).flat();
  return steps.some((f) => {
    const now = places(part.features.find(({ id }) => id === f.id));
    return places(f).some((v, i) => v !== now[i] && Math.abs(evaluate(v, scope) - evaluate(now[i], scope)) > 1e-6);
  });
}

// Whether the step `id` is one of those that a quick answer may add under the id `standIn`.
export const isStandIn = (standIn, id) => [standIn, `${standIn}_2`, `${standIn}_3`].includes(id);

// Takes out the stand-ins that the full answer did not send itself, with the guesses only they used.
// `sent` has the ids of its steps, and `sizes` the names of the sizes that came with the stand-ins. Returns the ids taken out.
export function dropStandIns(part, standIn, sent = new Set(), sizes = []) {
  const ids = part.features.map((f) => f.id).filter((id) => isStandIn(standIn, id) && !sent.has(id));
  dropGuesses(part, new Set([...takeOut(part, ids), ...sizes]));
  return ids;
}

export const isBody = (f) => (f.op ?? 'add') === 'add' && !['hole', 'pocket', 'fillet', 'chamfer', 'shell', 'spring'].includes(f.type);
/** Whether a step adds a part that is bought, and not the opening for one. */
export const isBought = (f) => f.type === 'bought' && (f.op ?? 'add') === 'add';
/** Whether a step adds a coil spring. It is bought too, though it is in a file for printing. */
export const isSpring = (f) => f.type === 'spring' && (f.op ?? 'add') === 'add';
export const cutsAway = (f) => ['hole', 'pocket'].includes(f.type) || f.op === 'cut';

const isSolid = (f) => isBody(f) || f.type === 'spring';

// What "show only the lid" leaves: { shown: the steps of that name, rest: those to hide }. Null when the name finds only cuts or roundings, or nothing.
// For a list of names it is all of them together, and null when any one finds nothing.
// For { except: names } `shown` is all else that is on screen, which may be nothing. Cuts and roundings with no body left are not in it.
export function aloneNamed(name, part) {
  if (name.except) {
    const left = aloneNamed(name.except, part)?.rest.filter((f) => !f.off);
    if (!left) return null;
    const shown = left.filter((f) => left.some((other) => isSolid(other) && (other.group ?? '') === (f.group ?? '')));
    return { shown, rest: part.features.filter((f) => !shown.includes(f)) };
  }
  const found = [name].flat().map((one) => stepsNamed(one, part));
  return found.every((steps) => steps.some(isSolid)) ? aloneSteps(found.flat(), part) : null;
}

// The same for these steps. Null when there are only cuts or roundings among them.
export function aloneSteps(steps, part) {
  if (!steps.some(isSolid)) return null;
  const shown = part.features.filter((f) => steps.includes(f));
  const groupOf = (f) => f.group ?? '';
  // With all the bodies of its group a piece is whole, so the cuts and roundings in it stay as they are.
  const whole = new Set(shown.map(groupOf).filter((group) => part.features.every((f) => groupOf(f) !== group || shown.includes(f) || !isSolid(f))));
  return { shown, rest: part.features.filter((f) => !shown.includes(f) && !whole.has(groupOf(f))) };
}

// A copy of the part for a file with only the piece of that name, or the pieces of a list of names, or all on screen but { except: names }: { part, steps: those of the pieces }. Null when a name fits no piece.
// Hidden steps of a piece that is named are in it. What the piece is copied from, or has a pocket for, is still built, but stays out of the file as one of the groups in `aside`.
export function pieceAlone(name, part) {
  const alone = aloneNamed(name, part);
  if (!alone) return null;
  const rest = new Set(alone.rest.map((f) => f.id));
  const names = [name.except ?? name].flat().join(', ').replace(/, (?=[^,]*$)/, ' and ');
  const out = { ...clone(part), name: `${part.name || 'part'} ${name.except ? 'without ' : ''}${names}` };
  const steps = out.features.filter((f) => !rest.has(f.id));
  const own = new Set(steps.map((f) => f.group));
  const needed = new Set(); // grows while it is walked
  const need = (list) => list.forEach((f) => {
    const source = { copy: f.of, pocket: f.for }[f.type];
    if (source && !own.has(source)) needed.add(source);
  });
  need(steps);
  for (const group of needed) need(out.features.filter((f) => f.group === group && !f.off));
  for (const f of out.features) {
    if (!rest.has(f.id)) delete f.off;
    else if (!needed.has(f.group)) f.off = true;
  }
  out.aside = [...needed];
  return { part: out, steps };
}

// Whether all that these steps add is bought, or a copy of what is.
export function onlyBought(steps, part, met = []) {
  const solid = steps.filter((f) => isBody(f) || f.type === 'spring');
  const copied = (f) => part.features.filter((x) => x.group === f.of && !x.off);
  return solid.length > 0 && solid.every((f) => isBought(f) || (f.type === 'copy' && !met.includes(f) && onlyBought(copied(f), part, [...met, f])));
}

const ONLY_SIDE = /^(?:front|back|left|right|top|bottom|side|inside|outside)$/;

// The piece that a sentence is about: "lid" for "make the hole in the lid bigger". Null when it names several, undefined when it names none.
export function pieceNamed(text, part) {
  const words = plainWords(text).replace(/[,;:]/g, '').split(' ');
  const found = new Map(); // by its steps, as "the lid" and "the top lid" can be the same piece
  words.forEach((word, i) => {
    if (word !== 'the') return;
    for (let end = Math.min(i + 5, words.length); end > i + 1; end--) {
      const name = words.slice(i + 1, end).join(' ');
      if (ONLY_SIDE.test(name)) continue;
      const alone = aloneNamed(name, part);
      if (alone) return found.set(alone.shown.map((f) => f.id).join(), name);
    }
  });
  return found.size > 1 ? null : [...found.values()][0];
}

// What to call a piece in "hide the ...", or null while fewer than two named pieces are to be seen.
// It is the last one that its name finds, and nothing else with it, as the first is mostly the body that holds the rest.
export function pieceToHide(part) {
  const groups = [...new Set(part.features.filter((f) => f.group && !f.off && !cutsAway(f)).map((f) => f.group))];
  if (groups.length < 2) return null;
  const spoken = (group) => group.replaceAll('_', ' ');
  const found = groups.findLast((group) => {
    const [, name] = /^hide the (.+)$/.exec(plainWords(`hide the ${spoken(group)}`)) ?? [];
    const steps = name ? stepsNamed(name, part) : [];
    return steps.length > 0 && steps.every((f) => f.group === group);
  });
  return found ? spoken(found) : null;
}

// Whether a name that is no group's own still means this one: its words are in the group's name, as "lid" in "top_lid", or a step on it is called just that.
// A hole or another cut is no piece, so "close the slot" does not mean the lid that the slot is in.
function meansGroup(name, group, part) {
  const said = plain(name);
  return hasWords(group, said)
    || part.features.some((f) => f.group === group && !f.off && !cutsAway(f) && isCalled(f, said));
}

// Which of the groups in `out` a name means: the one called that, or else those it can stand for.
export function outNamed(name, part, out) {
  const exact = out.filter((group) => plain(group) === plain(name));
  return exact.length ? exact : out.filter((group) => meansGroup(name, group, part));
}

const jointsCalled = (name, part) => workingJoints(part).filter((j) => [j.id, j.group].some((n) => plain(n) === plain(name)));

// The working joints that "the lid" means as the name of one piece: those with that name or moving a group with it, for the name of the whole part the same as "it", or else those whose group it can stand for.
function jointsOfOne(name, part) {
  const exact = jointsCalled(name, part);
  if (exact.length) return exact;
  return plain(name) === plain(part.name) ? jointsOpened(part) : workingJoints(part).filter((j) => meansGroup(name, j.group, part));
}

// "Doors" as the working joints of every "door".
function jointsOfPlural(name, part) {
  const [, start, last] = /^(.* )?(.+)$/.exec(plain(name)) ?? [];
  if (!last) return [];
  const ones = [last.slice(0, -1), last.slice(0, -2), `${last.slice(0, -3)}y`, ...Object.keys(IRREGULAR)].filter((one) => one && plural(one) === last);
  return workingJoints(part).filter((j) => ones.some((one) => meansGroup(`${start ?? ''}${one}`, j.group, part)));
}

const LISTED = / and the | and | the /; // plain words have lost their commas: "lid the drawer and the box"

// The names in "lid and the drawer". A side alone goes with the last word, so "left and right doors" are the "left doors" and the "right doors".
function namesListed(name, part) {
  const names = plain(name).replace(/^the /, '').split(LISTED);
  const kind = names.at(-1).split(' ').at(-1);
  return names.map((one) => (ONLY_SIDE.test(one) && !jointsCalled(one, part).length ? `${one} ${kind}` : one));
}

// The joints of a list, or none when one of its names fits no moving piece.
function jointsOfList(name, part) {
  if (!/ and /.test(plain(name))) return [];
  const found = namesListed(name, part).map((one) => [jointsNamed(one, part), jointsOfPlural(one, part)].find((joints) => joints.length) ?? []);
  return found.every((joints) => joints.length) ? [...new Set(found.flat())] : [];
}

// Whether a tie of the part moves a joint along with another. A pin in a piece that is fastened to the group of the joint counts as one in that group.
export const movedByTie = (j, part) => (part.ties ?? []).some((t) => (t.joints ? movedBy(t) === j.id : t.groups.some((g) => groupsAtPin(part, g).includes(j.group))));

// Leaves out the joints that another one of them takes along. Sent to its own end, a mirrored door would bring the first one back.
function withoutTakenAlong(joints, { ties = [] }) {
  const leaders = (id, seen = [id]) => ties.filter((t) => t.joints && movedBy(t) === id).flatMap(leadersOf)
    .flatMap((leader) => (seen.includes(leader) ? [] : [leader, ...leaders(leader, [...seen, leader])]));
  return joints.filter((j) => !leaders(j.id).some((id) => joints.some((other) => other.id === id)));
}

// The words that people use for each other for the end of an arm. "Finger" also stands in labels such as "Finger notch", so there it has to be the noun.
const GRIPPER = /^(?:gripper|grabber|claw|jaw|finger|pincer|tong)s?$/;
export const isGripper = (name) => plain(name).split(' ').some((w) => GRIPPER.test(w));
const labelsGripper = (f) => !f.off && !cutsAway(f) && GRIPPER.test(plain(f.label ?? '').split(' ').findLast((w) => !ONLY_SIDE.test(w) && !/^\d+$/.test(w)) ?? '');

// The joints that open the gripper of a part, whichever of those words it is called by. None when the name is that of something else on the part,
// or when a singular fits several joints. A joint that only turns or tilts the gripper as a whole does not open it.
function jointsOfGripper(name, part) {
  const said = plain(name);
  if (!GRIPPER.test(said) || sizesNamed(labelled(part), [said], () => false, true).length) return [];
  const joints = freeJoints(part).filter((j) => !TURN_WAYS.some(({ ends }) => ends.test(plain(j.id)))
    && (isGripper(j.id) || isGripper(j.group) || part.features.some((f) => f.group === j.group && labelsGripper(f))));
  const steps = stepsNamed(name, part);
  if (steps.length && !steps.some((f) => joints.some((j) => j.group === f.group))) return [];
  const isClear = said.endsWith('s') && !joints.some((j) => joints.some((other) => other !== j && carriedBy(j.group, part).includes(other.group)));
  return joints.length === 1 || isClear ? joints : [];
}

// The working joints that a name means where it is about moving: those called so, or else those of a gripper by another word for it.
export function jointsNamed(name, part) {
  const called = jointsCalledSo(name, part);
  return called.length ? called : jointsOfGripper(name, part);
}

// The working joints that are called by a name: those of one piece, or else of several, as "lid and the drawer", "doors", "both doors", "both" and "everything" do.
// Everything is what no tie moves. A plural takes at least two joints, "both" exactly two, and each name in a list at least one.
function jointsCalledSo(name, part) {
  const one = jointsOfOne(name, part);
  if (one.length) return one;
  const said = plain(name);
  const all = workingJoints(part);
  const free = all.filter((j) => !movedByTie(j, part));
  if (said === 'everything') return free;
  const several = (words) => {
    const many = jointsOfPlural(words, part);
    return many.length > 1 ? many : jointsOfList(words, part);
  };
  const [both, two] = /^both(?: (?:of )?(?:the )?(.+))?$/.exec(said) ?? [];
  const pair = both && (two ? [several(two)] : [all, free]).find((joints) => joints.length === 2);
  return withoutTakenAlong(pair || several(said), part);
}

const AN_ARM = /^(?:(?:whole|entire|robot|robotic) )*(?:arm|robot)$/;

// The working joints that "straighten it" or "straighten the arm" sends back to their closed place: all that no tie moves.
// None when no joint goes both ways, as such words are then about the shape, or when the name is not that of the whole part.
export function jointsStraightened(name, part) {
  return meansWhole(name, part) && workingJoints(part).some(goesBothWays) ? freeJoints(part) : [];
}

const freeJoints = (part) => workingJoints(part).filter((j) => !movedByTie(j, part));
export const meansWhole = (name, part) => !name || AN_ARM.test(plain(name)) || (isNameIn(plain(name), { name: part.name, features: [] }) && !hasNamed(name, part));
const isPartName = (name, part) => plain(name) === plain(part.name);

const START_PLACE = '(?:start|starting|rest|resting|home) position';
const RESETS = [
  /^reset (?:(?:all )?(?:the |its )?(?:joints?|joint angles|pose|positions?)|the (?<name>.+))$/,
  new RegExp(`^(?:put|move|bring|send) (?:it|everything|the (?<name>.+)) back (?:in)?to (?:(?:the|its) ${START_PLACE}|the start)$`),
  new RegExp(`^go (?:back )?to (?:the|its) ${START_PLACE}$`),
  /^put the (?<whole>.+) back$/,
];
const RESETS_ALONE = new RegExp(`^(?:(?:back )?to )?(?:(?:the|its) )?${START_PLACE}$`);
const ZEROED = '(?:(?:(?:all|every|each)(?: of)?(?: the| its)?|the|its) (?:joints|joint angles)|(?:every|each) joint|everything|the (?<name>.+?))';
const TO_ZERO = [
  new RegExp(`^(?<verb>set|move|put|turn|bring|send) ${ZEROED}(?: back)? to (?:zero|0)(?<degrees>°| degrees?)?$`),
  new RegExp(`^(?<verb>zero) ${ZEROED}$`),
];

// What "reset the arm", "go back to the start position" or "home position" sends back to its closed place, as { name, joints }: all that no tie moves,
// or for the name of a moving piece only that. `bare` is true for words without a verb, which may also answer a question or begin a description.
// "Put the lid back" is null, as it is about a lid that is gone, and so is "put the arm back" while that is hidden. Null too when nothing named moves.
// "Set all joints to zero" and "zero the elbow" give `places` as well, see zeroedTo().
export function resetAsked(plain, part) {
  const zeroed = zeroedTo(plain, part);
  if (zeroed) return zeroed;
  const bare = RESETS_ALONE.test(plain);
  const said = bare ? {} : RESETS.map((way) => way.exec(plain)).find(Boolean);
  if (!said) return null;
  const { name, whole } = said.groups ?? {};
  const isPiece = whole && !AN_ARM.test(whole) && jointsNamed(whole, { ...part, name: '' }).length > 0;
  if (whole && (isPiece || !meansWhole(whole, part) || stepsNamed(whole, part).some((f) => f.off))) return null;
  const joints = jointsReset(name ?? whole, part);
  return joints.length ? { name: name ?? whole, joints, bare } : null;
}

// "Set all joints to zero", "move the shoulder back to zero" or "zero the elbow": the joints, and as `places` 0 for each, or its end nearest to that.
// This is not always the closed place: a joint from -90 to 0 is closed at -90.
// Null when nothing named moves, as in "set the gap to zero", when the name is also that of an angle, and for degrees or "turn" with a slide.
function zeroedTo(plain, part) {
  const { verb, name, degrees } = TO_ZERO.map((way) => way.exec(plain)).find(Boolean)?.groups ?? {};
  if (!verb || (name && verb !== 'turn' && isAngleSize(name, part, verb))) return null;
  const joints = name ? jointsZeroed(verb, name, { ...part, name: '' }) : freeJoints(part);
  if (!joints.length || ((degrees || (name && verb === 'turn')) && joints.some((j) => j.type === 'slide'))) return null;
  return { name: name ?? 'everything', joints, places: joints.map((j) => within(j, 0)), bare: false };
}

// Where the verb leaves open which joint of a piece is meant, it is each of them: "zero the wrist" is for "wrist_tilt" and "wrist_twist".
function jointsZeroed(verb, name, part) {
  if (AN_ARM.test(plain(name)) && !jointsCalled(name, part).length) return freeJoints(part);
  const chosen = jointsOfVerb(verb, name, part);
  if (chosen.length) return chosen;
  return withoutTakenAlong([...new Set([...jointsOfOne(name, part), ...workingJoints(part).filter((j) => isMovementOf(name, j))])], part);
}

// A moving piece goes before a part with that word in its name: "the lid" of a "Lid box" is only the lid.
function jointsReset(name, part) {
  if (!name || AN_ARM.test(plain(name))) return freeJoints(part);
  const isPart = isPartName(name, part) && !jointsCalled(name, part).length;
  const named = isPart ? [] : jointsNamed(name, part);
  if (named.length) return named;
  return isPart || meansWhole(name, part) ? freeJoints(part) : [];
}

export const MOVEMENT = /^(?:turn|rotation|swivel|spin|pan|tilt|twist|roll|bend|pitch|hinge|pivot|slide)$/;

// The joints that a name means where it can only be about moving: as jointsNamed(), or else the one joint called that and a movement, as "the base"
// is for "base_turn", which moves what stands on the base. Not for what is removed, hidden or saved: there "the base" is the body itself.
function jointsMoved(name, part) {
  const called = jointsCalledSo(name, part);
  if (called.length) return called;
  const fits = workingJoints(part).filter((j) => isMovementOf(name, j));
  if (fits.length) return fits.length === 1 ? fits : [];
  return jointsOfGripper(name, part);
}

// Whether a joint is called a name and a movement: "wrist_twist" for "the wrist".
function isMovementOf(name, { id }) {
  const start = `${plain(name)} `;
  return plain(id).startsWith(start) && MOVEMENT.test(plain(id).slice(start.length));
}

// Whether a name means one moving piece, all of the part, or in the plural every piece of a kind. "Door" is not clear with a left and a right one.
function movesOnePiece(name, part) {
  const joints = jointsOfOne(name, part);
  if (!joints.length) return jointsOfPlural(name, part).length > 1 || jointsOfGripper(name, part).length > 0;
  return plain(name) === plain(part.name) || joints.every((j) => j.group === joints[0].group);
}

// The names of the pieces that a name means, to say what happened to them: ["lid", "drawer"] for "lid and the drawer". Null when it is that of one piece.
export function severalNamed(name, part) {
  const isOne = jointsOfOne(name, part).length || !jointsNamed(name, part).length // "the head" may be known only by the joint "head_roll"
    || (!jointsCalledSo(name, part).length && !plain(name).endsWith('s')); // "the claw is", but "the jaws are"
  return isOne ? null : plain(name).split(LISTED);
}

const FAR = 'half[ -]?way|all the way|fully|completely|(?:a (?:little )?bit|a little)(?: (?:more|further))?|more|further';
const HOW_FAR = new RegExp(`^(?:open|close) (.+?)(?: just)? (${FAR}|a crack|(?:(?:a (?:little )?bit|a little) )?less)$`);
const HOW_FAR_FIRST = new RegExp(`^(${FAR_FIRST})(open|close|shut)(?: up)? (.+)$`);
const BEFORE_PLACE = new RegExp(`(?: (?:to|${ROUGH}))+$`); // "to", "about", "to around", "like"

// "Open the lid halfway", "open it all the way", "close it a bit more", "close it to 20 degrees", "swing it open to 45 degrees": which piece it names, if any, its joints and where each is to stand, held between its ends.
// "About 45 degrees" and "about halfway" are the same without "about". "A third of the way" is counted from closed to open.
// "A bit" is a fifth of the whole way from where the joint stands. `where` is "open" or "closed" when they go as far as they can.
// Null for anything else, also when the unit does not fit a joint: degrees are for a hinge and lengths for a slide.
// "Close it 20 degrees" is null too: that is by how much, not where to. So is "close it a third of the way", which can be read both ways.
// "Half open the lid" is "open the lid halfway", "a crack" is a tenth of the way from closed, and "open it less" goes a bit back.
// The 90 of "open the lid to 90" is in degrees on a hinge and in the unit `shownIn` on a slide. It counts only for one joint that can stand there,
// and not at all when `shownIn` is null.
// `asked` has the places as they were said, before they are held between the ends, when there are any, and `opens` tells that the verb was about opening.
export function openedPartly(plain, part, shownIn = 'mm') {
  const said = plain.replace(HOW_FAR_FIRST, (_, far, verb, piece) => `${verb} ${piece} ${far.startsWith('half') ? 'halfway' : far.slice(0, -1)}`).replace(/^swing (it|the .+?) (open|closed|shut)\b/, (_, piece, way) => `${way === 'open' ? 'open' : 'close'} ${piece}`).replace(/^shut\b/, 'close').replace(/-(?=(?:third|quarter|fourth)s?\b)/, ' ');
  const far = HOW_FAR.exec(said);
  const { words: w, sizes } = readSizes(said);
  const size = sizes.at(-1);
  if (!far && !size) return null;
  const isShare = !far && !size.unit && size.value > 0 && size.value < 1 && w.slice(size.to).join(' ') === 'of the way';
  const before = far ? far[1] : w.slice(1, size.from).join(' ');
  const lead = !far || /^(?:half|a crack)/.test(far[2]) ? BEFORE_PLACE.exec(before)?.[0] ?? '' : '';
  const closesTo = w[0] === 'close' && !isShare && / to\b/.test(lead);
  if (!far && !isShare && size.to < w.length) return null;
  if (far?.[2] === 'a crack' && w[0] === 'close' && !/ to\b/.test(lead)) return null; // by a crack, or until only a crack is left
  if (!far && w[0] !== 'open' && !closesTo) return null;
  const piece = before.slice(0, before.length - lead.length);
  const m = /^(?:it(?: up)?|the (.+)|(both(?: .+)?|everything))$/.exec(piece);
  if (!m) return null;
  const name = m[1] ?? m[2];
  const joints = name ? jointsNamed(name, part) : jointsOpened(part);
  if (!far && !isShare && !size.unit) {
    const at = joints.length === 1 ? placeUnsaid(joints[0], size.value, w.slice(size.from, size.to), shownIn) : null;
    return at === null ? null : { name, joints, places: [at] };
  }
  if (!joints.length || (!far && !isShare && joints.some((j) => (j.type === 'slide') !== Object.hasOwn(MM, size.unit)))) return null;
  if (isShare) return { name, joints, places: joints.map((j) => partWay(j, size.value)) };
  if (!far) return { name, joints, ...heldAt(joints, () => toBase(size.value, size.unit)), opens: true };
  return { name, joints, ...movedFar(joints, far[2], w[0] === 'open', ['open', 'closed']) };
}

// Where a number without a unit puts a joint, or null when it can't stand there. A fraction may be a share of the way or inches, so that is null too.
function placeUnsaid(joint, value, said, shownIn) {
  if (!shownIn || said.some((t) => t.includes('/') || Object.hasOwn(DENOM, t))) return null;
  const at = toBase(value, joint.type === 'slide' ? shownIn : 'deg');
  return within(joint, at) === at ? at : null;
}

// Where joints stand after a move as far as one of the words in FAR says, up to `max` or back to where they are closed, and which of the two `ends` that is when they go all the way.
function movedFar(joints, far, up, ends) {
  if (/^half/.test(far)) return { places: joints.map((j) => partWay(j, 1 / 2)) };
  if (/^(?:all|fully|completely)/.test(far)) return { places: joints.map((j) => (up ? j.max : closedPlace(j))), where: ends[up ? 0 : 1] };
  if (far === 'a crack') return { places: joints.map((j) => partWay(j, 1 / 10)) };
  const opens = up !== far.endsWith('less');
  return { places: joints.map((j) => {
    const [step, closed] = [(j.max - j.min) / 5, closedPlace(j)];
    if (opens) return within(j, j.now + step);
    return j.now < closed ? Math.min(j.now + step, closed) : Math.max(j.now - step, closed);
  }) };
}

// Any word for open, raised or pulled out, or an angle, may ask for a pose, so it counts as one unless it clearly says something else.
// What is clear is taken out first: a denial, how the thing works ("it can open to 90 degrees") and its shape ("an open top").
// What can be read both ways, as "an open box with a lid", is left in: then Claude's reading of it stands.
const re = (said) => new RegExp(said, 'gi');
const CLAUSE = '[^,.;:!?]';
const NUMBER_WORD = '(?:a|and|hundred|(?:twen|thir|four?|fif|six|seven|eigh|nine)(?:ty|teen)|ten|eleven|twelve|one|two|three|four|five|six|seven|eight|nine)';
const DEGREES = `(?:\\d[\\d.]*|${NUMBER_WORD}(?:[ -]${NUMBER_WORD})*)[ -]?(?:°|deg(?:rees?)?\\b)`;
const SHOWN = '(?:show(?:s|n|ed|ing)?|see|seen|display(?:ed)?|drawn?|pos(?:e|ed|ing)|render(?:ed)?|view(?:ed)?|pictured?|looks?)';
const POSE_MOVE = '(?:open|swing|slide|tilt|turn|rotate|fold|unfold|flip|lift|raise|lower|pull|push|pop|spring|snap|go|come|move|hinge|pivot|extend|lean|recline|spin|bend|adjust|close|shut|drop|stop)';
const MOVED = '(?:open(?:ed)?|swung|slid|tilted|turned|rotated|folded|unfolded|flipped|lifted|raised|pulled|pushed|popped|moved|extended|bent|adjusted|set|held|kept|left|locked)';
// How far and which way, after a word for moving: "open to about 90 degrees", "slide the drawer out".
const POSE_WAY = `(?: (?:it|them|(?:the|its) \\w+|open|up|out|back|down|over|away|forwards?|sideways|(?:out|in)wards?|all the way|fully|wide|half ?way|(?:and|or) ${DEGREES}|about|around|roughly|at (?:least|most)|only|to|by|at|through|from|past|between|${DEGREES}|\\d[\\d.]*))*`;
const SIDE = '(?:top|bottom|front|back|rear|side|end|face)s?';
const FORM = '(?:hole|bore|slot|cut|cut-?out|rib|wall|edge|corner|chamfer|bevel|groove|notche?|channel|pocket|thread|countersink|gusset|bend|elbow|taper|slope|surface|rim|lip|border|ridge|bump|dot|letter|lettering|text|logo|pattern)s?';
const WISH = '(?:you|me|want|like|love|need|prefer|sure|remember)';

const NOT = "\\b(?:(?<!why )not|never|(?:do|does|is|are|should|must|wo|ca)n['’]?t|without)\\b(?! (?:fully|completely|entirely|quite|all the way|too|just|only)\\b)";
const DENIED = re(`${NOT} (?:${SHOWN}|leave|have|keep|make|put|want|need)\\b(?:(?!\\b(?:but|and)\\b)${CLAUSE})*|${NOT}(?:(?!\\b(?:but|and|with|just|only|${SHOWN})\\b)${CLAUSE})*`);

const NO_POSE = [
  // How it works.
  `(?<!\\b${SHOWN}\\b${CLAUSE}*)\\b(?:when|whenever|(?<!as )if|while|once|until|unless|after|before)\\b(?! (?:that|this)\\b)(?:(?!\\b(?:${SHOWN}|with|please|leave|make)\\b)${CLAUSE})*`,
  `\\b(?:can|could|may|might) (?:\\w+ )?be (?:\\w+ )?${MOVED}\\b${POSE_WAY}`,
  `(?<!\\b(?:you|we) )\\b(?:could|should|must|may|might) (?:(?:also|only|then|just|still|\\w+ly) )?${POSE_MOVE}\\b${POSE_WAY}`,
  `(?:\\b(?:can|will|would|does|do|that|which)|(?<!\\b${WISH} )\\bto) (?:(?:also|only|then|just|still|\\w+ly) )?${POSE_MOVE}\\b${POSE_WAY}`,
  `(?<!\\b(?:with|show|see|leave|have|keep|put|draw) (?:the|its|all|both) )\\b${POSE_MOVE}e?s\\b${POSE_WAY}`,
  `\\b(?:lets?|letting|allows?|allowing) (?!(?:me|us)\\b)(?:(?!(?:be|stand|stay)\\b)\\w+ ){1,3}?(?:to )?${POSE_MOVE}\\b${POSE_WAY}`,
  `(?:\\b(?:stays|holds|keeps|props)|(?<!\\b${WISH} )\\bto (?:hold|keep|prop)|\\bfor (?:holding|keeping|propping))\\b(?: (?!(?:and|with|but)\\b)[\\w-]+){0,5}? (?:open|up|${DEGREES}|an angle)(?!\\w)${POSE_WAY}`,
  '\\bopen (?:and|or) (?:close|shut)\\b',
  `\\bopened (?:from|using|via|by(?! (?:about |around )?${DEGREES}| \\d))\\b`,
  `\\b(?:up to|(?:from|between) \\S+ (?:to|and)|adjustable (?:to|by)|through) ${DEGREES}`,
  `${DEGREES} (?:max(?:imum)?|at most|of (?:travel|movement|motion|rotation|swing|freedom)|celsius|fahrenheit|[cf])\\b`,
  // Its shape.
  `\\bopen[ -](?:${SIDE}(?! (?:doors?|drawers?|lids?|flaps?|covers?|panels?|hatch(?:es)?)\\b)|(?:topp|bottom|front|back|sid|end|fac)ed|frames?|shelf|shelves|shelving|mesh|grid|lattice|structure|design|spanner|wrench)\\b`,
  `(?<!\\b${SHOWN}\\b${CLAUSE}*)(?<!\\b(?:at|on|in) (?:the|its) )\\b${SIDE}(?: (?:is|are|left|kept|wide|fully|completely))* open\\b`,
  `\\bopen (?:at|on|to|from|towards?) (?:(?:the|its|one|both|two|all|either|each) )?${SIDE}\\b`,
  `\\b${FORM}(?: (?:in|on|through|into|along) (?:the|its|each|an?) \\w+)?(?: (?!(?:and|with|the|its|opened|open|standing|${SHOWN})\\b)[\\w-]+){0,3}? (?:${DEGREES}|an angle\\b)`,
  `(?:${DEGREES}|\\b(?:raised|lifted|extended|tilted|turned))[ -](?:\\w+ )?${FORM}\\b`,
  `\\b${FORM} (?:is |are )?(?:raised|extended|tilted)\\b`,
  '\\ban? \\S+[ -]degree (?!(?:angle|tilt|lean|open|opening|pose|position)\\b)\\w+',
].map(re);

const POSE = new RegExp([
  '\\b(?:open(?:ed)?|ajar|unfolded|extended|raised|lifted|tilted|swung|turned|rotated|at an angle)\\b',
  '\\b(?:pulled|pushed|slid|folded|flipped|popped|drawn|propped) (?:all the way |half ?way |partly |slightly |fully )?(?:out|up|back|down|forwards?)\\b',
  '\\b(?:half(?: ?way)?|part(?:ly| ?way)|slightly|fully|all the way) (?:out|up)\\b(?! of\\b)',
  `\\b(?:with|have|leave|put|${SHOWN}) (?:the|its|both|all)(?: \\w+){1,2} (?:up|out)(?=$|[,.;:!?]| (?:and|so|please|by|\\d))`,
  '(?:^|[,.;:!?] ?|\\b(?:and|then|now|so|please|you|to) )(?:pull|slide|lift|raise|tilt|swing|flip|fold|unfold|turn|rotate|extend) (?:it|them|both|everything|the|its)\\b',
  '°|\\bdeg(?:rees?)?\\b|\\d(?:deg|degrees?)\\b',
].join('|'), 'i');

/** Whether words may ask to see a piece open or at an angle, as a design is otherwise shown closed. */
export function asksToSeeOpen(text) {
  let asksNotClosed = false;
  let said = text.trim().replace(/\s+/g, ' ').replace(DENIED, (denied) => {
    asksNotClosed ||= /\b(?:closed?|shut)\b/i.test(denied);
    return ',';
  });
  for (const other of NO_POSE) said = said.replace(other, ',');
  return asksNotClosed || POSE.test(said);
}

const OTHER_WAYS = [
  { said: /^(?<way>open|close|shut)(?: up)? (?<piece>(?:the|both|everything) .+|both|everything)$/ },
  { said: /^(?:lift|raise)(?: up)? (?<piece>the .+)$/, way: 'open', hinge: true, lifts: true },
  { said: /^lower (?<piece>the .+)$/, way: 'close', hinge: true, lifts: true },
  { said: /^(?:flip|fold) (?<piece>(?:it|the .+?) (?<way>open|closed|shut)\b.*)$/, hinge: true },
  { said: /^(?:flip|fold) (?<piece>the .+? down\b.*)$/, way: 'close', hinge: true, lifts: true },
];

// "Lift the lid halfway", "open the lid up" or "flip it shut" as the "open the lid halfway", "open the lid" or "close it" that the rest of the app knows.
// Lift, raise, lower, flip and fold only count for a piece on a hinge: "raise the shelf" may ask to move it in the design, and so may "lift the box" with the name of the whole part. Any other sentence comes back as it is.
// "Raise the lid to 30" may be about its height, so there a number needs its unit. "Raise the lid 30 degrees" is by how much, see turnedUpOrDown().
// So is "raise the shoulder all the way" for a joint that goes both ways: it has no closed end, and either one may be the upper.
export function asOpenOrClose(plain, part, shownIn = 'mm') {
  for (const { said, way, hinge, lifts } of OTHER_WAYS) {
    const m = said.exec(lifts ? asAllTheWay(plain) : plain);
    if (!m) continue;
    const verb = (way ?? m.groups.way) === 'open' ? 'open' : 'close';
    const { piece } = m.groups;
    if (lifts && !/ to\b/.test(piece) && readSizes(piece).sizes.at(-1)?.unit === 'deg') continue;
    const among = lifts ? { ...part, name: '' } : part;
    // The whole name goes first, for a "pop up lid".
    for (const rest of [piece, piece.replace(/ (?:up|down|open|closed|shut)\b/, '')]) {
      const words = `${verb} ${rest}`;
      const joints = openedPartly(words, among, lifts ? null : shownIn)?.joints ?? (rest === 'it' ? jointsOpened(among) : jointsNamed(rest.replace(/^the /, ''), among));
      if (lifts && joints.some(goesBothWays) && upOrDownSaid(plain)?.angle === Infinity) return plain;
      if (joints.length && !(hinge && joints.some((j) => j.type === 'slide'))) return words;
    }
  }
  return plain;
}

const partWay = (j, share) => closedPlace(j) + (j.max - closedPlace(j)) * share;
const within = (j, place) => Math.min(Math.max(place, j.min), j.max);
// Where joints stand that are to go to the places that `to` gives, and those places themselves.
function heldAt(joints, to) {
  const asked = joints.map(to);
  return { places: joints.map((j, i) => within(j, asked[i])), asked };
}

// The ways to say that a piece slides, with # for a length at the end.
const slideWays = (name) => [
  new RegExp(`^(?:slide|pull|push) (?:it|the (?<name>${name}))(?: (?<before>${FAR}))?(?: back)? (?<way>out|in)(?: (?<after>${FAR}|(?:to )?#))?$`),
  new RegExp(`^(?:slide|pull|push)(?: back)? (?<way>out|in) the (?<name>${name})(?: (?<after>${FAR}|(?:to )?#))?$`),
];
// The longest name goes first: in "slide the seat back out" that is "seat back", and only "seat" when no piece is called so.
const SLIDES = [...slideWays('.+'), ...slideWays('.+?')];

// "Slide the tray out", "pull out the tray", "push it back in", "pull the drawer out halfway", "a bit" or "10 mm": the same as openedPartly() gives, for slides only.
// `where` is "out" or "in" when they go as far as they can. Null for anything else, also when the named piece has a hinge.
export function slidTo(plain, part) {
  const { words: w, sizes } = readSizes(plain);
  const size = sizes.at(-1);
  const hasLength = size?.to === w.length && Object.hasOwn(MM, size.unit);
  // In "slide the drawer 2 in" the 2 is part of the name, so the sentence is also read as it is.
  const readings = hasLength ? [[...w.slice(0, size.from), '#'].join(' '), plain] : [plain];
  for (const said of readings.flatMap((words) => SLIDES.map((way) => way.exec(words)))) {
    if (!said) continue;
    const { name = '', before, way, after } = said.groups;
    const joints = name ? jointsNamed(name, part) : workingJoints(part).filter((j) => j.type === 'slide');
    if (!joints.length) continue;
    if (joints.some((j) => j.type !== 'slide') || (before && after)) return null;
    if (!after?.endsWith('#')) return { name, joints, ...movedFar(joints, before ?? after ?? 'all the way', way === 'out', ['out', 'in']) };
    return way === 'out' ? { name, joints, ...heldAt(joints, () => toBase(size.value, size.unit)) } : null;
  }
  return null;
}

// "Turn the crank 90 degrees", "bend the elbow to 45 degrees" or "spin the wheel back 90 degrees": the same as openedPartly() gives, for hinges only.
// Without "to" the angle is added to where the joint stands, or taken away after "back" or "minus". Null for anything else, also for a slide or
// the name of the whole part: turning all of it is no matter of its hinges.
// "Set the elbow to 30 degrees" needs its "to". It may also give a size, as twist, bend, tilt, pitch, swing and move may, so with an "Elbow angle" on the part all of these are null.
// So may twist, roll and pan, which are also null when it is not clear which joint they mean.
// "Put the elbow at 45 degrees" is a place too. In "move the elbow to 45" the number is in degrees when only one hinge and no size can be meant,
// but not after "set", which is mostly about sizes.
// "Turn the base left 45 degrees" goes by turnedAside(). "Turn the crank a quarter turn" is the same as "turn the crank 90 degrees".
export function turnedTo(plain, part) {
  const read = (said) => said && (turnedBy(said, part) ?? turnedAside(said, part));
  return read(plain) ?? read(turnsInDegrees(plain)); // as it was said first, for a piece called "wheel 2 turn"
}

const TURNS_JOINT = /^(?:turn|rotate|spin|twist|roll|pan|bend|tilt|pitch|swing) the /;

// "Turn the crank back half a turn" as "turn the crank back 180 degrees", or null when it does not say by how many turns.
// "To two turns" is null too, as it may be about the shape of a spring, and so is "the wheel 2 half a turn", where the 2 may be part of the name.
function turnsInDegrees(plain) {
  if (!TURNS_JOINT.test(plain)) return null;
  const { words: w, sizes } = readSizes(plain.replace(/\b(half|quarter|three|full)-(?=turn|quarter)/g, '$1 ').replace(/ an? (?:full|whole|complete) (?=turn\b)/, ' one '));
  const size = sizes.at(-1);
  if (!size || size.unit || /^(?:to|at|minus|negative)$/.test(w[size.from - 1]) || w.slice(size.from + 1, size.to).some((t, i) => t === 'half' && !/^(?:and|an?)$/.test(w[size.from + i]))) return null;
  const after = /^(?:of )?(?:an? |one )?(?:(?:full|whole|complete) )?turns?(?= |$)/.exec(w.slice(size.to).join(' '));
  return after && `${w.slice(0, size.from).join(' ')} ${+(size.value * 360).toFixed(6)} degrees${w.slice(size.to).join(' ').slice(after[0].length)}`;
}

function turnedBy(plain, part) {
  const { words: w, sizes } = readSizes(plain.replace(/ [-−–] ?(?=\.?\d)/g, ' minus ')); // "-30 degrees"
  const size = sizes.at(-1);
  if (!size || (size.unit && size.unit !== 'deg') || size.to < w.length) return null;
  const said = /^(?<verb>turn|rotate|spin|(?<maySize>bend|tilt|pitch|swing|move|twist|roll|pan|put|set(?=.* to(?: minus| negative)?$))) the (?<name>.+?)(?<back> back)?(?: (?<way>to|by|at))?(?<minus> minus| negative)?$/.exec(w.slice(0, size.from).join(' '));
  if (!said) return null;
  const { verb, maySize, name, back, way, minus } = said.groups;
  if ((verb === 'put') !== (way === 'at')) return null;
  const toPlace = way === 'to' || way === 'at';
  if (back && minus && !toPlace) return null; // "back minus 30 degrees" may mean either way
  const joints = jointsTurned(verb, name, part);
  if (!size.unit) {
    const isAngle = (size.value === 0 || size.value >= 1) && size.value <= 360 && !workshopFraction(w.slice(size.from, size.to));
    if (!isAngle || !toPlace || verb === 'set' || joints.length !== 1 || isAngleSize(name, part, verb)) return null;
    if (/^(?:move|put)$/.test(verb) && isLengthSize(name, part)) return null; // the other verbs only turn
  }
  if (!joints.length || (maySize && isAngleSize(name, part, verb))) return null;
  const angle = minus ? 0 - size.value : size.value;
  return { name, joints, ...heldAt(joints, (j) => (toPlace ? angle : j.now + (back ? -angle : angle))) };
}

// "As far as it goes" and "as far left as it will go" as "all the way" and "left all the way".
const IT_GOES = '(?:possible|(?:it|they)(?: (?:can|will))? go(?:es)?|(?:it|they) can)(?= |$)';
const AS_FAR = new RegExp(`\\bas far(?<way> (?:to the )?(?:left|right)| up| down)? as ${IT_GOES}`);
const asAllTheWay = (plain) => plain.replace(AS_FAR, (_, way) => `${way ? `${way.trim()} ` : ''}all the way`);

// A sentence with # for how far a joint is to turn, and that `angle`, without end for "all the way". Null when it doesn't say.
function angleSaid(plain) {
  const words = asAllTheWay(plain);
  const said = words.replace(/ (?:all the way|fully|completely)(?= |$)/, ' #');
  if (said !== words) return { said, angle: Infinity };
  const { words: w, sizes } = readSizes(plain);
  const size = sizes.findLast(({ unit }) => unit === 'deg');
  return size ? { said: [...w.slice(0, size.from), '#', ...w.slice(size.to)].join(' '), angle: size.value } : null;
}

const TURN_ASIDE = /^(?<verb>turn|rotate|spin|swing) the (?<name>.+?)(?: (?:by )?#)? (?:to the )?(?<side>left|right)(?: (?:by )?#)?$/; // with # for an angle
const ASIDE = 45; // degrees when none are said, as for the view in turnAsked()

// "Turn the base left 45 degrees", "rotate the base 30 degrees to the right" or "turn the base left": the front of the piece, at -Y, goes that way as seen
// from the front, as when the view is turned. "All the way to the left" is to the end on that side, and null for a joint that goes round without one.
// Null when one of its hinges does not stand upright, as left and right then say nothing.
function turnedAside(plain, part) {
  const { said, angle: far } = angleSaid(plain) ?? { said: plain, angle: ASIDE };
  const { verb, name, side } = TURN_ASIDE.exec(said)?.groups ?? {};
  if (!name || said.split('#').length > 2 || jointsTurned(verb, `${name} ${side}`, part).length) return null; // "the wheel left" may be the "wheel_left"
  const joints = jointsTurned(verb, name, part);
  if (!joints.length || (verb === 'swing' && isAngleSize(name, part)) || (far === Infinity && joints.some(goesRound))) return null;
  const placed = placedJoints(part);
  const ups = joints.map((j) => placed.find(({ id }) => id === j.id)?.axis[2] ?? 0);
  if (ups.some((up) => Math.abs(up) < 1 - 1e-6)) return null;
  const angle = far * (side === 'right' ? 1 : -1); // about +Z the front goes to the right
  return { name, joints, ...heldAt(joints, (j, i) => j.now + angle * Math.sign(ups[i])) };
}

const TURN_FAR = new RegExp(`^(?<verb>turn|rotate|twist|roll|bend|tilt|pitch|swing) the (?<name>.+?)(?: just)? (?<far>${FAR})$`);
const goesRound = (j) => !j.rise && j.max - j.min >= 360; // one that rises as it turns has an end

// "Bend the elbow a bit", "turn the base a bit more" or "tilt the wrist all the way": the same as openedPartly() gives, for hinges only and towards `max`.
// Null for all that turnedTo() leaves alone, for a name that is also that of an angle, and for "all the way" on a joint that goes round without an end.
export function turnedPartly(plain, part) {
  const { verb, name, far } = TURN_FAR.exec(asAllTheWay(plain))?.groups ?? {};
  const joints = name ? jointsTurned(verb, name, part) : [];
  if (!joints.length || isAngleSize(name, part)) return null;
  const { places, where } = movedFar(joints, far, true, ['at its end']);
  return where && joints.some(goesRound) ? null : { name, joints, places };
}

const UP_OR_DOWN = [
  /^(?:raise|lift)(?: up)? the (?<name>.+?)(?: up)? (?:by )?#(?: up)?$/,
  /^(?<down>lower) the (?<name>.+?)(?: down)? (?:by )?#(?: down)?$/,
  /^(?:turn|rotate|bend|tilt|swing|move) the (?<name>.+?) up (?:by )?#$/,
  /^(?:turn|rotate|bend|tilt|swing|move) the (?<name>.+?) (?:by )?# up$/,
  /^(?:turn|rotate|bend|tilt|swing|move) the (?<name>.+?) (?<down>down) (?:by )?#$/,
  /^(?:turn|rotate|bend|tilt|swing|move) the (?<name>.+?) (?:by )?# (?<down>down)$/,
];
const HARDLY = 0.1; // a middle that rises less than this for each radian, as a share of the size of the piece or of how far it is from the hinge, goes sideways

// Which piece a sentence turns up or `down`, and by what `angle`, or null.
function upOrDownSaid(plain) {
  const { said, angle } = angleSaid(plain.replace(/ [-−–] ?(?=\.?\d)/g, ' minus ')) ?? {};
  if (!(angle > 0)) return null;
  const words = said.replace(ROUGH_WAY, '');
  const groups = UP_OR_DOWN.map((way) => way.exec(words)).find(Boolean)?.groups;
  return groups ? { ...groups, angle } : null;
}

// "Raise the shoulder 20 degrees", "bend the elbow up 30 degrees" or "tilt the wrist down 20 degrees": the same as turnedTo() gives, with the sign from
// where the piece goes. `boxOf` gives the box around the groups in a list as they stand now, or null.
// "Raise the shoulder all the way" is to the end on that side.
// Null for all that turnedTo() leaves alone, for a name that is also that of an angle, and when a piece would go sideways or over the top.
export function turnedUpOrDown(plain, part, boxOf) {
  const { name, down, angle } = upOrDownSaid(plain) ?? {};
  const joints = name ? jointsTurned('tilt', name, part) : []; // what goes up or down tilts, whatever the verb
  if (!joints.length || isAngleSize(name, part) || (angle === Infinity && joints.some(goesRound))) return null;
  const placed = placedJoints(part);
  const asked = joints.map((j) => {
    const hinge = placed.find((p) => p.id === j.id);
    return hinge ? placeHigher(hinge, down ? -angle : angle, part, boxOf) : null;
  });
  return asked.includes(null) ? null : { name, joints, ...heldAt(joints, (_, i) => asked[i]) };
}

const WHICH_WAY = '(?: (?:back|out|in|up|down|open|(?:to the )?(?:left|right)))*';
// The parts of a sentence that moves a joint by or to a size, with # for that size: "slide the tray out to #".
const MOVE_FORM = new RegExp(`^(?<verb>[a-z]+)(?<early>${WHICH_WAY}) (?:it|both(?: .+?)?|the .+?)(?<way>${WHICH_WAY})(?<to> to| by| at)?(?: minus| negative)? #(?<after>${WHICH_WAY})$`);
const NEXT_MOVE = new RegExp(`^(?<the>(?:the|my) )?(?<name>.+?)(?<way>${WHICH_WAY})(?<to> to| by| at)?(?<minus> minus| negative)? #(?<after>${WHICH_WAY})$`);
const SAYS_MORE = / (?:is|are|was|were|has|have|should|must|needs?|can|goes|looks?)\b/; // in "the wall should be 3 mm"

// Words with their only size as #, and that size, or null when they have none or several.
function withOneSize(plain) {
  const { words: w, sizes } = readSizes(plain.replace(/ [-−–] ?(?=\.?\d)/g, ' minus '));
  if (sizes.length !== 1) return null;
  const [{ from, to, unit }] = sizes;
  return { said: [...w.slice(0, from), '#', ...w.slice(to)].join(' ').replace(ROUGH_WAY, ''), size: w.slice(from, to).join(' '), unit };
}

// The sentences that "the wrist 20 degrees" may stand for after one of this form. A way or "to" of its own goes before that of the first.
// What the verb can't do to this kind of joint, as "bend" for a length, is sliding out or turning, when the first one goes forward too.
function movesMeant({ name, way, to, minus = '', after }, { size, unit }, first) {
  const own = way || after;
  const amount = `${to ?? (own ? '' : first.to ?? '')}${minus} ${size}`;
  const same = own ? `${first.verb} the ${name}${way}${amount}${after}` : `${first.verb}${first.early} the ${name}${first.way}${amount}${first.after}`;
  const forward = !/^(?:raise|lift|lower|close|shut)$/.test(first.verb) && /^(?: out| open)?$/.test(first.early + first.way + first.after);
  if (!forward || !unit) return [same];
  return [same, unit === 'deg' ? `turn the ${name}${way}${amount}${after}` : `slide the ${name}${own || ' out'}${amount}`];
}

// "Bend the elbow 30 degrees and the wrist 20 degrees, then show me the back" as the `moves` "bend the elbow 30 degrees" and "bend the wrist 20 degrees",
// and the `rest` "show me the back", or null for that when nothing follows. `read` gives the joints that a sentence moves, as turnedTo() does.
// Null when only one piece is moved, and when a later name fits no joint, several, or one that is moved already.
export function movesTogether(text, read, question = '') {
  const said = text.trim().replace(START, '');
  let [clause, rest] = firstClause(said, COMMAND_START.exec(said)?.[0].length);
  const start = withoutStart(plainWords(clause), question);
  const form = MOVE_FORM.exec(withOneSize(start)?.said)?.groups;
  const joints = (form && read(start)?.joints.map((j) => j.id)) ?? [];
  if (!joints.length) return null;
  const moves = [start];
  while (rest) {
    const [next, after] = firstClause(rest);
    const sized = withOneSize(plainWords(next));
    const named = NEXT_MOVE.exec(sized?.said)?.groups;
    if (!named || SAYS_MORE.test(named.name)) break;
    const move = movesMeant(named, sized, form).find((words) => read(words)?.joints.length);
    const found = move ? read(move).joints : [];
    if (found.length !== 1 || joints.includes(found[0].id)) {
      if (named.the) return null;
      break; // it has a verb of its own, as "make the wall 3 mm"
    }
    moves.push(move);
    joints.push(found[0].id);
    rest = after;
  }
  return moves.length > 1 ? { moves, rest: rest || null } : null;
}

// What comes before the first break in a sentence, from this place on, and what comes after it, which may be ''.
function firstClause(said, from = 0) {
  const numbers = (words) => readSizes(words).sizes.length;
  for (const gap of said.matchAll(BREAK)) {
    const [first, rest] = [said.slice(0, gap.index), afterGap(said, gap)];
    if (gap.index < from || !first || numbers(first) + numbers(rest) > numbers(said)) continue; // inside "an inch and a half"
    return [first, rest];
  }
  return [said, ''];
}

// Where a hinge from placedJoints() is to go for its piece to go up by an angle, or down by one below 0, also past its end. Null when that is not clear.
// An upright arm goes neither up nor down itself, so then what it carries tells.
function placeHigher(hinge, angle, part, boxOf) {
  for (const groups of [[hinge.group], carriedBy(hinge.group, part)]) {
    const box = boxOf(groups);
    if (!box) continue;
    const arm = box[0].map((v, k) => (v + box[1][k]) / 2 - hinge.at[k]);
    const height = (deg) => spin(arm, hinge.axis, deg)[2] + (hinge.axis[2] * (hinge.rise ?? 0) * deg) / 360;
    const rises = ((height(1) - height(-1)) * 90) / Math.PI;
    const half = Math.hypot(...box[0].map((v, k) => box[1][k] - v)) / 2;
    if (Math.abs(rises) < HARDLY * Math.max(half, Math.hypot(...arm))) continue;
    const asked = hinge.now + Math.sign(rises) * angle;
    const place = within(hinge, asked);
    const other = place === hinge.max ? hinge.min : hinge.max;
    if (Math.abs(angle) === Infinity && (height(other - hinge.now) - height(place - hinge.now)) * Math.sign(angle) > 1e-6) return null; // over the top the other end is lower
    return place === hinge.now || (height(place - hinge.now) - height(0)) * angle > 0 ? asked : null;
  }
  return null;
}

// A group and all that sits on it, also by way of others.
function carriedBy(group, { joints }) {
  const groups = new Set([group]); // grows while it is walked
  for (const on of groups) for (const j of joints) if (j.on === on) groups.add(j.group);
  return [...groups];
}

// The two ways to turn a piece, each as the verbs for it and the last word of the joints that do it.
const TURN_WAYS = [
  { verbs: /^(?:twist|roll|rotate|spin|turn|pan)$/, ends: /(?:^| )(?:twist|roll|turn|spin|rotation|swivel|pan)$/ },
  { verbs: /^(?:tilt|bend|pitch)$/, ends: /(?:^| )(?:tilt|bend|pitch)$/ },
];

// The hinges that a name means after a verb for turning. "Turn the claw" is mostly about the wrist, so other words for a gripper don't count here. None when a slide is among them, or for the name of the whole part.
function jointsTurned(verb, name, part) {
  const joints = isPartName(name, part) ? jointsCalledSo(name, { ...part, name: '' }) : jointsOfVerb(verb, name, { ...part, name: '' });
  return joints.some((j) => j.type === 'slide') ? [] : joints;
}

const ONE_WAY = /^(?:twist|roll|pan)$/; // these say which way it goes, so they don't fit just any hinge

// The joints that a name means, where the verb chooses between several for one piece: "rotate the wrist" is for "wrist_twist" and "tilt the wrist"
// for "wrist_tilt", whichever of them moves the group "wrist". None when it fits no joint or more than one. In a list it chooses for each name,
// but not after twist, roll or pan, which seldom fit all of them.
// A joint that moves the piece itself and is called something else, as "foot" for the group "base", goes before "base_turn".
function jointsOfVerb(verb, name, part) {
  const one = jointsOfOne(name, part);
  const several = one.length ? [] : jointsCalledSo(name, part);
  if (several.length) {
    if (!/ and /.test(plain(name)) || /^both /.test(plain(name))) return several;
    if (ONE_WAY.test(verb)) return [];
    const fitsOne = (item) => jointsOfOne(item, part).length > 0 || workingJoints(part).some((j) => isMovementOf(item, j));
    // "Left and right doors" are the "left doors" and the "right doors". A name that fits one piece is no plural, also when the verb leaves it open.
    const each = namesListed(name, part).map((item) => [jointsOfVerb(verb, item, part), fitsOne(item) ? [] : jointsOfPlural(item, part)].find((joints) => joints.length) ?? []);
    return each.every((joints) => joints.length) ? withoutTakenAlong([...new Set(each.flat())], part) : [];
  }
  const start = `${plain(name)} `;
  const own = workingJoints(part).filter((j) => plain(j.id).startsWith(start));
  const called = own.filter((j) => j.type !== 'slide' && plain(j.id).slice(start.length).split(' ').includes(verb));
  if (verb !== 'turn' && called.length === 1) return called; // every hinge turns, so "turn" tells less
  const isOther = ({ id }) => !plain(id).startsWith(plain(name)) && !TURN_WAYS.some(({ ends }) => ends.test(plain(id)));
  if (one.length === 1 && isOther(one[0]) && !ONE_WAY.test(verb)) return one;
  const fits = [...new Set([...one, ...own.filter((j) => ONE_WAY.test(verb) || isMovementOf(name, j))])];
  if (fits.length < 2) return fits;
  const exact = fits.filter((j) => plain(j.id).split(' ').at(-1) === verb);
  if (exact.length === 1) return exact;
  const way = TURN_WAYS.find(({ verbs }) => verbs.test(verb));
  if (!way || !fits.every((j) => TURN_WAYS.some(({ ends }) => ends.test(plain(j.id))))) return []; // a "shoulder_joint" may turn either way
  const chosen = fits.filter((j) => way.ends.test(plain(j.id)));
  return chosen.length === 1 ? chosen : [];
}

// Whether a size in degrees has this name: "elbow" for an "Elbow angle", and with the verb "twist" also for an "Elbow twist".
function isAngleSize(name, part, verb) {
  const angles = labelled(part).filter(([, p]) => p.unit === 'deg');
  return sizesNamed(angles, words(name), (t) => t === 'angle' || t === verb, false).length > 0;
}

// Whether a length has this name, with at most its kind or "position" besides: "base" for a "Base height", but not "elbow" for "Shoulder to elbow".
function isLengthSize(name, part) {
  const lengths = labelled(part).filter(([, p]) => Object.hasOwn(MM, p.unit));
  return sizesNamed(lengths, words(name), (t) => NAMES_SIZE.has(t) || GENERAL.has(t) || t === 'position' || t === 'offset', false).length > 0;
}

const EITHER_WAY = 'open(?:s|ing)?|clos(?:es?|ing)|shut(?:s|ting)?|mov(?:es?|ing)|lift(?:s|ing)?';
const TURNS = 'turn(?:s|ing)?|rotat(?:es?|ing)|spin(?:s|ning)?|swing(?:s|ing)?|tilt(?:s|ing)?|fold(?:s|ing)?|flip(?:s|ping)?|bend(?:s|ing)?';
const WRONG_WAY = new RegExp(`^(?:make )?the (?<name>.+?)(?: (?:should|must|has to|have to|needs? to|is|are))? (?:${EITHER_WAY}|(?<turns>${TURNS})|(?<slides>slid(?:es?|ing)))(?: (?:up|down|out|in|round|around))?(?: in)? the (?:wrong|other|opposite) (?:way|direction)(?: a?round)?$`);

// "The lid opens the wrong way", "the drawer should slide out the other way" or "the crank turns the wrong way": which piece it names and, for each of
// its joints, the `line` that turns its way round, with the id of the joint and of the `tie` that moves it, if any. Its ends stay.
// Null for anything else, also when the joint takes others along or a pin holds what it moves: those could lock.
export function turnedRound(plain, part) {
  const { name, turns, slides } = WRONG_WAY.exec(plain)?.groups ?? {};
  const joints = name ? jointsNamed(name, { ...part, name: '' }) : [];
  if (!joints.length || joints.some((j) => (j.type === 'slide' ? turns : slides) || !movesNoOther(j, part))) return null;
  return { name, turns: joints.map((j) => ({ id: j.id, ...otherWay(j, part) })) };
}

function movesNoOther(j, { joints, ties = [] }) {
  const isOn = (group, met = []) => group === j.group || (!met.includes(group) && isOn(joints.find((x) => x.group === group)?.on, [...met, group]));
  return ties.filter((t) => t.joints && movedBy(t) === j.id).length < 2
    && !ties.some((t) => (t.joints ? leadersOf(t).includes(j.id) : t.groups.some((group) => isOn(group))));
}

// With the ratios or the table of its tie turned round a joint goes to the other side of 0. Where its ends or the motion don't allow that, its axis is turned round
// under the same tie, which looks the same.
function otherWay(j, { ties = [], motion }) {
  const tie = ties.find((t) => t.joints && movedBy(t) === j.id);
  const inMotion = motion?.moves.flatMap((m) => m.together ?? [m]).some((m) => m.joint === j.id);
  if (tie && j.min === -j.max && !inMotion) {
    const round = tie.follows ? { follows: tie.follows.map(([a, b]) => [a, b === 0 ? 0 : negative(b)]) }
      : tie.ratios ? { ratios: tie.ratios.map((v) => (v === 0 ? 0 : negative(v))) } : { ratio: negative(tie.ratio) };
    return { tie: tie.id, line: { tie: tiedAs(tie, round) } };
  }
  const axis = Array.isArray(j.axis) ? j.axis.map((v) => (v === 0 ? 0 : negative(v)))
    : j.axis.startsWith('-') ? `+${j.axis.slice(1)}` : `-${j.axis.replace('+', '')}`;
  return { tie: tie?.id, line: { joint: { ...asWritten(j), axis } } };
}

const negative = (size) => (typeof size === 'number' ? -size : /^-\(([^()]*)\)$/.exec(size)?.[1] ?? `-(${size})`);

const GOES = '(?:opens?|swings?(?: open)?|(?:slides?|pulls?|comes?)(?: out)?|turns?|rotates?|bends?|tilts?|twists?|swivels?)';
const AT_MOST = 'at (?:the )?most|max(?:imum)?|and no (?:more|further)';
const MAY = '(?:can|should|must|may|has to|needs to)';
const PAST = '(?:past|beyond|(?:more|further|farther|wider) than)';
// The ways to say how far a piece can go, with # for the size. It is `beyond` where the words may also say where to put the piece.
const LIMITS = [
  new RegExp(`^the (?<name>.+?)(?: (?:can|should|must|may))?(?<only> only)? ${GOES}(?<just> only)?(?<to> (?:up )?to| by| no (?:more|further) than)? #(?<most> (?:${AT_MOST}))?$`),
  new RegExp(`^the (?<name>.+?) (?:can't|cannot|can not|must not|mustn't|should not|shouldn't) (?:${GOES}|go|move) ${PAST} #$`),
  new RegExp(`^(?:don't|do not|never) let the (?<name>.+?) (?:${GOES}|go|move) ${PAST} #$`),
  /^the (?<name>.+?) (?:should|must|has to|needs to) stop at #$/,
  /^stop the (?<name>.+?) at #$/,
  /^the (?<name>.+?) (?:opens|can open|slides out|can slide out)(?<to> to)? #$/,
  /^limit the (?<name>.+?)(?<to> to) #$/,
  new RegExp(`^(?:(?:let|make) )?the (?<name>.+?)(?: ${MAY})?(?: (?:be )?able to)? ${GOES} all the way(?<to> (?:up )?to) #$`),
  new RegExp(`^(?:(?:let|make) )?the (?<name>.+?)(?: ${MAY}| is)? (?:be )?able to ${GOES}(?<to> (?:up )?to)? #$`),
  new RegExp(`^(?=let |make |the .+ ${MAY} )(?:(?:let|make) )?the (?<name>.+?)(?: ${MAY})? (?<verb>${GOES})(?<to> (?:up )?to)? (?<beyond>#)$`),
];
const TURNS_OR_GOES = '(?<verb>turn|rotate|go|move|bend|tilt|twist|swing|swivel|slide)(?:e?s)?';
const BOTH_START = `^(?:(?:let|make) )?the (?<name>.+?)(?: ${MAY})?(?: (?:be )?able to)? ${TURNS_OR_GOES}`;
// The ways to say how far a piece can go to both sides, by how many sizes they have.
const BOTH_LIMITS = [
  [1, new RegExp(`${BOTH_START}(?: by| up to)? # (?:(?:each|either|both) ways?|(?:in|to|on) (?:each|either|both) (?:directions?|sides?|ways?))$`)],
  [2, new RegExp(`${BOTH_START}(?: all the way)? from # to #$`)],
];
// The ways to ask for a full turn, with # for its 360 degrees. "Turn the base 360 degrees" only moves it.
const FULL_TURN = new RegExp(`^(?=let |the .+ ${MAY} |.+ able to )(?:(?:let|make) )?the (?<name>.+?)(?: ${MAY})?(?: (?:be )?able to)? (?<verb>turn|rotate|swivel|spin) `
  + '(?:all the way a?round|(?:in )?(?:a|one) (?:full|whole|complete) (?:circle|turn|rotation|revolution)|(?:a?round )?freely|(?:all the way )?(?:(?:up )?to |by )?(?:a full )?#(?: a?round)?)$');
const EACH_WAY = '(?:each|both) ways?|in (?:each|both) directions?';
// The ways to say how much further a piece can go than it does now, or how much less far.
const LIMIT_STEP = new RegExp(`^(?=let |make |the .+ ${MAY} )(?:(?:let|make) )?the (?<name>.+?)(?: ${MAY})?(?: (?:be )?able to)? (?<goes>${GOES}|go|move)(?: by)? # (?:more|further|farther|wider|(?<less>less(?: far)?))(?<each> (?:${EACH_WAY}))?$`);
const SURE_LIMITS = 5; // the first ones can only mean a limit, so there a hinge needs no "degrees"
const SETS_BOTH = new RegExp(`^limit | only | ${PAST} #|\\bstop (?:.+ )?at #$|# (?:${AT_MOST})$`);
const MAY_SHAPE = /^(?:bend|tilt|twist)$/; // "the handle should twist 45 degrees" may be about its shape

// The words with # for each of the last `count` sizes, a "minus" before one included, and those sizes. Null when there are fewer.
function lastSizes(plain, count) {
  const { words: w, sizes } = readSizes(plain.replace(/ ([-−–+]) ?(?=\.?\d)/g, (_, sign) => (sign === '+' ? ' plus ' : ' minus ')));
  if (sizes.length < count) return null;
  const said = [];
  let next = 0;
  const signed = sizes.slice(-count).map(({ value, unit, from, to }) => {
    const sign = /^(?:(minus|negative)|plus|positive)$/.exec(w[from - 1]);
    said.push(...w.slice(next, sign ? from - 1 : from), '#');
    next = to;
    return { value: sign?.[1] ? 0 - value : value, unit };
  });
  return { said: [...said, ...w.slice(next)].join(' ').replace(ROUGH_WAY, ''), sizes: signed };
}

// The one joint that a name means where the words say how far it goes, or null. "The base" may be known only by the joint "base_turn", and where
// a piece has a joint for each way to turn, the verb has to tell which one is meant, as in turnedTo().
function jointLimited(verb, name, part) {
  const named = jointsNamed(name, part);
  if (named.length > 1) return null;
  const joints = named.length && (named[0].type === 'slide' || isPartName(name, part)) ? named : jointsTurned(verb, name, part);
  return joints.length === 1 ? joints[0] : null;
}

// "Let the base turn 180 degrees each way" or "the shoulder should go from -90 to 90 degrees": as limitSaid() gives it, with both ends.
function bothLimitsSaid(plain, part) {
  for (const [count, pattern] of BOTH_LIMITS) {
    const { said, sizes } = lastSizes(plain, count) ?? {};
    const m = said && pattern.exec(said)?.groups;
    if (!m) continue;
    const joint = jointLimited(m.verb, m.name, part);
    if (!joint || movedByTie(joint, part)) return null;
    const slides = joint.type === 'slide';
    if (slides ? !/^(?:go|move|slide)$/.test(m.verb) : m.verb === 'slide') return null;
    const units = sizes.map(({ unit }) => unit ?? sizes.at(-1).unit ?? sizes[0].unit); // "from -90 to 90 degrees"
    if (units.some((unit) => !unit || slides !== Object.hasOwn(MM, unit))) return null;
    const places = sizes.map(({ value }, i) => +toBase(value, units[i]).toFixed(6));
    const [from, at] = count === 1 ? [0 - places[0], places[0]] : places;
    return from < at ? { joint, name: m.name, from, at } : null;
  }
  return null;
}

// "Let the base turn 360 degrees" or "the base should turn all the way round": as limitSaid() gives it, with both ends. A joint that has the room keeps its ends.
// Null for a joint that can't be set so, and undefined when the words or the ends of the joint are for limitSaid() to read.
function fullTurnSaid(plain, part) {
  const { said, sizes } = lastSizes(plain, 1) ?? {};
  const isFull = said && sizes[0].value === 360 && (sizes[0].unit ?? 'deg') === 'deg';
  const m = (FULL_TURN.exec(plain) ?? (isFull ? FULL_TURN.exec(said) : null))?.groups;
  const joint = m && jointLimited(m.verb, m.name, part);
  if (!joint) return undefined;
  if (joint.type === 'slide' || movedByTie(joint, part)) return null;
  const { min, max } = joint;
  const ends = max - min >= 360 ? [min, max] : goesBothWays(joint) ? [-180, 180] : min === 0 ? [0, 360] : null;
  return ends ? { joint, name: m.name, from: ends[0], at: ends[1] } : undefined;
}

// "Let the lid open 20 degrees further" or "the drawer should slide out 10 mm less far": as limitSaid() gives it, counted from where the joint ends now.
// One that goes both ways needs "each way", and then both ends move. "Open the lid 20 degrees more" is about where to put it.
function limitStepped(plain, part) {
  const { said, sizes: [size] = [] } = lastSizes(plain, 1) ?? {};
  const m = said && LIMIT_STEP.exec(said)?.groups;
  if (!m || !size.unit || !(size.value > 0)) return null;
  const verb = m.goes.split(' ')[0];
  const joint = jointLimited(verb, m.name, part);
  if (!joint || movedByTie(joint, part)) return null;
  const slides = joint.type === 'slide';
  if (slides !== Object.hasOwn(MM, size.unit) || (slides ? /^(?:turn|rotate|bend|tilt|twist|swivel|swing)/ : /^slide/).test(verb)) return null;
  if (MAY_SHAPE.test(verb) && isAngleSize(m.name, part, verb)) return null;
  const by = toBase(size.value, size.unit) * (m.less ? -1 : 1);
  const at = +(joint.max + by).toFixed(6);
  if (goesBothWays(joint)) {
    const from = +(joint.min - by).toFixed(6);
    return m.each && from < 0 && at > 0 ? { joint, name: m.name, from, at } : null;
  }
  return !m.each && joint.min >= 0 && at > joint.min ? { joint, at } : null;
}

// "The lid only opens 90 degrees", "the lid opens to 120 degrees at most", "limit the lid to 90 degrees", "the drawer slides out 60 mm at most",
// "don't let the lid open past 90 degrees", "the lid should stop at 90 degrees", "the lid should be able to open to 180 degrees" or "let the drawer slide out 80 mm":
// the joint of the named piece and its new open end `at`, in degrees or mm. Null for anything else, also when the name means several joints,
// when the unit does not fit the joint, and for "limit the drawer to 60 mm", which may be about its size.
// "About 90 degrees" counts as 90 degrees, and so does the 90 of "the lid only opens to 90". A slide needs its unit.
// "The lid should open to 45 degrees" and "let the lid open to 45 degrees" are null too, unless the lid can't go that far yet: that may be where to put it.
// A joint that goes both ways gets both ends from the sentences that can only mean a limit. Neither end moves away from 0.
// "Let the lid open 20 degrees further" counts from the present end, see limitStepped().
// With both ends, also where the words name them, as bothLimitsSaid() reads them or ask for a full turn, there is also the other end `from` and the `name` that was said.
export function limitSaid(plain, part) {
  const found = bothLimitsSaid(plain, part) ?? limitStepped(plain, part);
  if (found) return found;
  const full = fullTurnSaid(plain, part);
  if (full !== undefined) return full;
  const { words: w, sizes } = readSizes(plain);
  const size = sizes.at(-1);
  if (!size) return null;
  const bareAngle = size.value >= 1 && size.value <= 360 && !workshopFraction(w.slice(size.from, size.to));
  const said = [...w.slice(0, size.from), '#', ...w.slice(size.to)].join(' ').replace(ROUGH_WAY, '');
  for (const [i, pattern] of LIMITS.entries()) {
    const m = pattern.exec(said)?.groups;
    if (!m || (i === 0 && !m.only && !m.just && !m.most && !/up|than/.test(m.to ?? ''))) continue;
    const joints = jointsNamed(m.name, part);
    if (joints.length !== 1) continue;
    const [joint] = joints;
    const slides = joint.type === 'slide';
    const unit = size.unit ?? (!slides && i < SURE_LIMITS && bareAngle ? 'deg' : null);
    if (!unit || slides !== Object.hasOwn(MM, unit) || (slides && said.startsWith('limit '))) return null;
    const at = +toBase(size.value, unit).toFixed(6);
    if (goesBothWays(joint)) {
      // "Out" is only one of its two ways.
      return at > 0 && SETS_BOTH.test(said) && !/ out\b/.test(said) ? { joint, name: m.name, from: Math.max(joint.min, -at), at: Math.min(joint.max, at) } : null;
    }
    if (m.verb && MAY_SHAPE.test(m.verb) && isAngleSize(m.name, part, m.verb)) return null;
    // From a closed end that is not 0, "90 degrees" may be counted from there or from 0.
    if (joint.min < 0 || (joint.min > 0 && !m.to?.endsWith(' to'))) return null;
    return at > (m.beyond ? joint.max : joint.min) ? { joint, at } : null;
  }
  return null;
}

const SAME_END = 0.01; // as near as anyone can tell, in degrees or mm
const SAME_PLACE = 0.1; // degrees or mm that a place may be off once it is rounded to say it

// The sentence that lets a joint go as far as `to`, past one of its ends, or null when limitSaid() would not take one for it.
// `name` is what the piece was just called, if anything. With `lets` a hinge gets the shorter "let the lid open to 120 degrees".
export function sayToRaise(joint, to, { name, opens, lets }, part, unit) {
  const slides = joint.type === 'slide';
  const [low, high] = [Math.min(joint.min, to), Math.max(joint.max, to)];
  const size = (at) => (slides ? inUnit(at, unit) : `${+at.toFixed(1)} degrees`);
  const further = slides ? (it) => `let the ${it} slide out ${size(high)}`
    : lets ? (it) => `let the ${it} open to ${size(high)}`
    : (it) => `the ${it} should be able to ${opens ? 'open' : 'turn'} to ${size(high)}`;
  const bothEnds = (it) => `the ${it} should go from ${slides ? size(low) : +low.toFixed(1)} to ${size(high)}`;
  const same = (a, b) => Math.abs(a - b) < SAME_PLACE;
  const names = [...(name ? [name] : []), movedName(joint, part), joint.id.replaceAll('_', ' ')];
  return [further, bothEnds].flatMap((way) => names.map(way)).find((words) => {
    const found = limitSaid(plainWords(words), part);
    return found?.joint.id === joint.id && same(found.at, high) && same(found.from ?? joint.min, low);
  }) ?? null;
}

// What to add to where joints ended, `ends`, when an end of their own kept them from the places that were asked for, and how to let them go further.
// `move` is what openedPartly(), slidTo(), turnedTo() or turnedUpOrDown() gave. '' when nothing did, or when something else stopped them before their end.
// Joints that were to go all the way have no such place, so for them it only says that this is their end.
// `canFollow` tells whether a joint would really go on to a place if its own end allowed it, as what is tied to it may hold it too.
export function stoppedShort(move, ends, part, unit, canFollow = () => true) {
  const { joints, asked } = move;
  if (!asked) return '';
  return joints.map((joint, i) => {
    const [to, at] = [asked[i], ends[i]];
    const atEnd = (to > joint.max + SAME_END && at > joint.max - SAME_END) || (to < joint.min - SAME_END && at < joint.min + SAME_END);
    if (!atEnd) return '';
    const words = Number.isFinite(to) && canFollow(joint, to) ? sayToRaise(joint, to, move, part, unit) : null;
    return ` That is as far as ${joints.length > 1 ? `the ${movedName(joint, part)}` : 'it'} goes.${words ? ` Say "${words}" to let it go further.` : ''}`;
  }).join('');
}

const FOR_SIZE = '(?: (?:for|about|on) (?<name>.+))?';
const USE_RULER = [`(?:use|take) the ruler(?: size)?${FOR_SIZE}`, `the ruler is right${FOR_SIZE}`];
const KEEP_MINE = [`keep (?:mine|my size)${FOR_SIZE}`, `my size is right${FOR_SIZE}`, `ignore the ruler${FOR_SIZE}`, 'keep my (?<name>.+)', 'my (?<name>.+) is right'];
const ON_RULER = [[true, USE_RULER], [false, KEEP_MINE]].flatMap(([use, all]) => all.map((words) => [use, new RegExp(`^${words}$`)]));

// The sizes that a ruler in a picture disagrees with, by name.
export const inConflict = (part) => Object.keys(part.params).filter((name) => part.params[name].conflict);

// What plain words such as "use the ruler for the width" and "keep mine" decide about those: whether the ruler is right,
// and the sizes that may be meant. Null when it is about something else, or when no such size is open.
export function rulerSettled(plain, part) {
  return readWithNotes(plain, part, (known, text) => rulerSettledIn(text, known));
}

function rulerSettledIn(plain, part) {
  const open = inConflict(part);
  const [use, pattern] = ON_RULER.find(([, p]) => p.test(plain)) ?? [];
  if (!open.length || !pattern) return null;
  const { name } = pattern.exec(plain).groups;
  if (!name) return { use, names: open };
  const said = words(name).filter((t) => !FILLER.has(t));
  if (!said.length) return null;
  const labels = labelled(part);
  // "The width" is the overall one when there is one, also when the open size is a "Slot width".
  const called = sizesNamed(labels, said, isOverall, false);
  const fits = called.length ? called : sizesNamed(labels, said, () => true, false);
  const names = fits.map(([n]) => n).filter((n) => open.includes(n));
  return names.length ? { use, names } : null;
}

// The questions about one size: "how thick is the wall", "what size is the hole", "what does the slot measure".
const THE = '(?:the|this|that|these|those|my) ';
const HOW_BIG = [
  new RegExp(`^how (?<word>${Object.keys(TOO_MUCH).join('|')}) (?:is|are) ${THE}(?<piece>.+)$`),
  new RegExp(`^what size (?:is|are) ${THE}(?<piece>.+)$`),
  new RegExp(`^what(?:'?s| is| are) the size of ${THE}(?<piece>.+)$`),
  new RegExp(`^what (?:does|do) ${THE}(?<piece>.+) measure$`),
];
const WHAT_IS = new RegExp(`^what(?:'?s| is| are) ${THE}(?<piece>.+)$`); // needs the whole name: "what is the wall" does not ask for its thickness
// The questions about the length of one thing.
const HOW_LONG = [
  new RegExp(`^how long (?:is|are) ${THE}(?<piece>.+)$`),
  new RegExp(`^what(?:'?s| is| are) the length of ${THE}(?<piece>.+)$`),
  new RegExp(`^what(?:'?s| is| are) ${THE}(?<piece>.+?)(?:'s)? length$`),
];
// The questions about the distance between equal things, which is the size that "the holes are 50 mm apart" changes.
const HOW_FAR_APART = [
  new RegExp(`^how far apart are ${THE}(?<thing>.+?)(?: ${CENTERS})?$`),
  new RegExp(`^how much (?:space|room|distance) (?:is|is there) between ${THE}(?<thing>.+)$`),
  new RegExp(`^what(?:'?s| is) the (?:distance|space|spacing|gap) between ${THE}(?<thing>.+)$`),
];
const THE_EDGE = `(?:the|an) (?<sides>(?:(?:${[...EDGE_SIDES].join('|')}) )*)edge`;
const HOW_FAR_FROM_EDGE = [
  new RegExp(`^how far(?: away)? (?:is|are) ${THE}(?<thing>.+?)(?: away)? from ${THE_EDGE}$`),
  new RegExp(`^how far(?: away)? from ${THE_EDGE} (?:is|are) ${THE}(?<thing>.+)$`),
];
const HOW_MANY_ARE = /^how many (?<piece>.+) (?:are there|does it have)$/;
// Other ways to ask the same, each with the question above that it stands for. "Tell me about the wall" asks for more than a size.
const ASKED_AS = [
  [new RegExp(`^tell me (how .+?) (${THE}.+) (is|are)$`), '$1 $3 $2'], // "tell me how thick the wall is"
  [new RegExp(`^tell me (?=${THE})`), 'what is '],
  [new RegExp(`^(?:tell me )?(how \\w+) (?:did you make|you made) (?=${THE})`), '$1 is '],
];

// What may follow a question about a size: the unit to hear it in, and words that only say it is about now.
// plainWords() leaves "right" of a "right now" at the very end, but "the slot on the right" is a place.
const UNITS_HEARD = { in: 'inch(?:es)?', mm: 'millimet(?:er|re)s?|mm', cm: 'centimet(?:er|re)s?|cms?' };
const JUST_NOW = 'at the moment|currently|(?:right )?now';
const AFTER_QUESTION = new RegExp(`^(?<question>.+?)(?: (?:${JUST_NOW}))?(?: in (?<unit>${Object.values(UNITS_HEARD).join('|')}))?(?: (?:${JUST_NOW})|(?<! (?:the|on|to|my)) right)?$`);
export const withoutAfter = (plain) => AFTER_QUESTION.exec(plain)?.groups.question ?? plain;

// The unit in which a question about a size wants its answer: 'in' for "how tall is it in inches". Null when it names none.
export function unitOfAnswer(plain) {
  const said = AFTER_QUESTION.exec(plain)?.groups.unit;
  return Object.keys(UNITS_HEARD).find((unit) => new RegExp(`^(?:${UNITS_HEARD[unit]})$`).test(said)) ?? null;
}

// The name of the one size or count that a whole sentence in plain words asks for: that of the "Wall thickness" for
// "how thick is the wall". "How long is the upper arm" is about the size that "make the upper arm longer" changes, such as its
// "Shoulder to elbow". Null for anything else, and when no size fits or more than one.
export function sizeAsked(plain, part) {
  return readWithNotes(plain, part, (known, text) => sizeAskedIn(text, known) ?? lengthAskedIn(text, known));
}

// The size that gives the piece in a question its length when its label says something else, found as in editByOtherName(), or null.
function lengthAskedIn(plain, part) {
  const said = asQuestion(plain);
  const { piece } = HOW_LONG.map((pattern) => pattern.exec(said)?.groups).find(Boolean) ?? {};
  const renamed = piece && !isWhole(`the ${piece}`, part) && withPieceSize(said, part);
  return renamed ? sizeAskedIn(said, renamed) : null;
}

// The question in the words of the patterns above.
function asQuestion(plain) {
  const asked = ASKED_AS.reduce((words, [way, question]) => words.replace(way, question), withoutAfter(plain));
  return asked.replace(/'s(?= )/g, (s, at) => (at === 'what'.length ? s : '')); // "the wall's thickness"
}

const firstGroups = (patterns, said) => patterns.map((pattern) => pattern.exec(said)?.groups).find(Boolean);

function sizeAskedIn(plain, part) {
  const said = asQuestion(plain);
  const many = HOW_MANY_ARE.exec(said)?.groups;
  if (many) {
    const counts = countsOf(many.piece, part);
    return counts?.length === 1 ? counts[0] : null;
  }
  const asks = (patterns) => firstGroups(patterns, said);
  const [apart, away] = [asks(HOW_FAR_APART), asks(HOW_FAR_FROM_EDGE)];
  const lengths = apart ? spacingsOf(apart.thing, part, apart.centers) : away ? edgeDistancesOf(away.thing, away.sides.split(' ').filter(Boolean), part) : [];
  if (lengths.length) return lengths.length === 1 ? lengths[0] : null;
  const big = asks(HOW_BIG);
  const { piece } = big ?? WHAT_IS.exec(said)?.groups ?? {};
  const named = pieceWords(piece ?? '').filter(Boolean);
  if (!named.length) return null;
  const word = big ? big.word ?? 'big' : null;
  const meant = sizeMeant(labelled(part), named, word, word ? TOO_MUCH[word] : [], false);
  if (!meant) return null;
  // "The hole" may also be the one of a "Large hole diameter", but "the hole diameter" is not.
  const inFull = meant[2].every((t) => isOverall(t) || named.some((other) => sameButPlural(other, t)));
  return inFull || !hasOthers(meant[0], part) ? meant[0] : null;
}

// The one step on show that is called just this, "foot" for "feet" too. Null when another one may go by that name, as a "Large hole" or any step
// of type "hole" does for "the hole".
function stepCalled(name, part) {
  const said = plain(name).split(' ');
  const isSaid = (list) => list.length === said.length && list.every((t, i) => sameButPlural(t, said[i]));
  const namesOf = (f) => [f.id, f.label].filter(Boolean);
  const called = stepsNamed(name, part).length ? name : part.features.flatMap(namesOf).find((own) => isSaid(plain(own).split(' ')));
  const steps = called ? stepsNamed(called, part) : [];
  const mayBe = (own) => isSaid(plain(own).replace(/(?: \d+)+$/, '').split(' ').slice(-said.length));
  return steps.length === 1 && !steps[0].off && !part.features.some((f) => f !== steps[0] && [...namesOf(f), f.type].some(mayBe)) ? steps[0] : null;
}

// The labels of mainSizes() that a kind of size may stand for, besides the one that is just that.
const ALSO_CALLED = { thickness: [WALL, 'belt thickness'], height: ['letter height', 'bar height'], diameter: ['outer diameter'] };
const isLabelled = (label, kind) => label === kind || Boolean(ALSO_CALLED[kind]?.includes(label));

// Whether "how big" is about the diameter of a step.
const isDrilled = (f) => f.type === 'hole' || (f.type === 'cylinder' && f.op === 'cut' && [f.id, f.label ?? ''].some((name) => /\bholes?\b/.test(plain(name))));

// The main sizes of a step that "how tall", "how big" and so on may ask for.
function sizesFor(word, f) {
  const all = mainSizes(f);
  if (word === 'big' || word === 'large') return isDrilled(f) ? all.filter(({ label }) => label === 'diameter') : all;
  const goesIn = word === 'deep' && f.type === 'cylinder' && f.op === 'cut';
  const kinds = goesIn ? ['height'] : TOO_MUCH[word];
  const fits = all.filter(({ label }) => kinds.some((kind) => isLabelled(label, kind)));
  // The "height" of a cylinder that lies down or leans is not how tall it stands.
  const lies = !goesIn && kinds.includes('height') && (/[XY]/.test(f.axis) || f.rot);
  return lies && fits.some(({ path }) => path.length === 1) ? [] : fits;
}

// The step and the kind of size in "diameter of the feet" and "feet diameter": the ways to split it that name a step.
function stepAndKind(piece, part) {
  const all = piece.split(' ');
  const ways = all.slice(1).flatMap((_, i) => {
    const [before, after] = [all.slice(0, i + 1), all.slice(i + 1)];
    const behind = after[0] === 'of' ? [[after.slice(after[1] === 'the' ? 2 : 1), before]] : [];
    return [...behind, [before, after]];
  });
  return ways.filter(([name]) => name.length).map(([name, kind]) => ({ f: stepCalled(name.join(' '), part), kind: kind.join(' ') })).filter(({ f }) => f);
}

// What a question such as "how tall are the feet" asks for when a step holds that size as a plain number: { step, label, value, unit }.
// For when sizeAsked() finds no size with a name. Null for anything else, and when more than one step or size fits or the size is no plain number.
export function plainSizeAsked(plain, part) {
  const said = asQuestion(plain);
  const big = firstGroups(HOW_BIG, said);
  const { piece } = big ?? WHAT_IS.exec(said)?.groups ?? {};
  if (!piece) return null;
  const step = big && stepCalled(piece, part);
  const fits = big
    ? (step ? sizesFor(big.word ?? 'big', step).map((size) => ({ step, ...size })) : [])
    : stepAndKind(piece, part).flatMap(({ f, kind }) => mainSizes(f).filter(({ label }) => isLabelled(label, kind)).map((size) => ({ step: f, ...size })));
  const [found] = fits;
  if (fits.length !== 1 || !Number.isFinite(found.value) || (found.step.d2 !== undefined && found.label === 'diameter')) return null; // a cone has two
  return { step: found.step, label: found.label, value: found.value, unit: found.unit ?? 'mm' };
}

// What a whole sentence such as "how many feet are there" asks for when no size counts them: the `name` it gives them and the `count` that
// the one step of that name makes with its places and copies. Null for anything else, when other steps may be meant too, and when the count is not sure.
export function copiesAsked(plainSaid, part) {
  const { piece } = HOW_MANY_ARE.exec(withoutAfter(plainSaid))?.groups ?? {};
  if (!piece || !isPlural(piece) || countsOf(piece, part)) return null;
  const said = pieceWords(piece);
  const has = (list, t) => list.some((other) => sameButPlural(other, t));
  const named = (f) => [f.id, f.label ?? ''].map(wordsInName);
  const shown = part.features.filter((f) => !f.off && !['fillet', 'chamfer', 'shell'].includes(f.type));
  // The last word tells what a thing is: "lid_ribs" are ribs and no lids.
  const steps = shown.filter((f) => named(f).some((list) => said.every((t) => has(list, t)) && sameButPlural(list.at(-1), said.at(-1))));
  if (steps.length !== 1) return null;
  const [step] = steps;
  const mayBeToo = (f) => (cutsAway(f) === cutsAway(step) && named(f).some((list) => said.every((t) => has(list, t))))
    || (f.group && f.group !== step.group && said.every((t) => has(wordsInName(f.group), t)))
    || (said.length === 1 && has(kindsOf(f), said[0]));
  if (shown.some((f) => f !== step && (mayBeToo(f) || (f.type === 'copy' && f.of === step.group))) || step.shape?.also) return null;
  const count = copiesOf(step, part);
  return count > 1 ? { name: piece, count } : null; // one solid with such a name may be several things drawn at once
}
const wordsInName = (name) => plain(name).split(' ').filter((t) => !/^\d+$/.test(t));

// What a step makes, whatever its name is.
function kindsOf(f) {
  const isRound = f.type === 'cylinder' || f.shape?.kind === 'circle';
  return [f.type, ...wordsInName(String(f.part ?? '')), ...(cutsAway(f) || ['gear', 'rack'].includes(f.shape?.kind) ? [f.shape?.kind ?? ''] : []), ...((cutsAway(f) && isRound) || f.shape?.holes ? ['hole'] : [])];
}

// How many solids a step makes, or null when that cannot be worked out. The engine leaves out a copy that fills the same space
// as another one, so when two stand in one place, or two holes right through lie on one line, the count is not sure.
function copiesOf(f, part) {
  let places;
  try {
    places = standsAt(f, scopeOf(part));
  } catch {
    return null;
  }
  if (!places?.every(({ mid }) => mid.every(Number.isFinite))) return null;
  const isThrough = f.type === 'hole' && (f.depth ?? 'through') === 'through';
  const isSame = (a, b) => {
    const apart = a.mid.map((v, i) => v - b.mid[i]);
    const along = isThrough && Math.abs(dot(a.dir, b.dir)) > ALONG ? dot(apart, a.dir) : 0;
    return Math.hypot(...apart.map((v, i) => v - along * a.dir[i])) < 1e-3;
  };
  return places.some((a, i) => places.slice(0, i).some((b) => isSame(a, b))) ? null : places.length;
}

// "How much can the arm lift" is about a weight.
const HOW_FAR_IT = 'how (?:far|much(?!.* lift$)|(?<degrees>many degrees))';
// How the answer says that a piece moves, the ways to ask it after "does" or "can", those after "is", and the only kind of joint they fit, if any.
const WAYS_TO_GO = [
  { goes: 'opens', does: '(?:swing |slide )?open(?: up)?', is: 'open(?:ed)?(?: up)?' },
  { goes: 'slides out', does: 'slide(?: out)?|(?:pull|come) out', is: '(?:(?:slid|pulled) )?out', type: 'slide' },
  { goes: 'turns', does: '(?:turn|rotate|spin)(?: a?round)?', is: '(?:turned|rotated)(?: a?round)?', type: 'hinge' },
  { goes: 'bends', does: 'bend', is: 'bent', type: 'hinge' },
  { goes: 'goes', does: 'go|move|travel|rise|swing|lift|tilt', is: 'moved|lifted|tilted' },
].map(({ does, is, ...way }) => ({
  ...way, asked: new RegExp(`^(?:${HOW_FAR_IT} (?:(?:does|can) ${THE}(?<piece>.+?) (?:${does})|is ${THE}(?<moved>.+?) (?:${is}))|how far (?:${is}) is ${THE}(?<stands>.+))$`),
})).concat(
  { goes: 'goes', type: 'hinge', asksPlace: true, asked: new RegExp(`^(?:(?:at )?what angle is|what(?:'?s| is) the angle of) ${THE}(?<piece>.+?)(?: at)?$`) },
  { goes: 'goes', asked: new RegExp(`^what(?:'?s| is) the range (?:of (?:motion|movement) )?of ${THE}(?<piece>.+)$`) },
);

// The ways to ask for the stroke, of a named piece or of the only one that has it.
const HOW_LONG_STROKE = [
  new RegExp(`^(?:what(?:'?s| is)|tell me|how (?:long|big) is) the (?:stroke|travel)(?: length)?(?: of ${THE}(?<piece>.+))?$`),
  new RegExp(`^(?:what(?:'?s| is)|tell me|how (?:long|big) is) ${THE}(?<piece>.+?)(?:'s)? stroke(?: length)?$`),
];

function strokeAsked(plain, part) {
  const said = HOW_LONG_STROKE.map((way) => way.exec(withoutAfter(plain))).find(Boolean);
  if (!said) return null;
  const { piece } = said.groups;
  const slides = placedJoints(part).filter(isSlide);
  const meant = piece ? jointsMoved(piece, part) : slides.filter((j) => movedByTie(j, part));
  const joint = meant.length === 1 && !(piece && severalNamed(piece, part)) && slides.find((j) => j.id === meant[0].id);
  return joint ? { name: piece ?? wheelName(joint, part), goes: 'goes', joint } : null;
}

// What a whole sentence in plain words such as "how far does the lid open" or "what angle is the elbow at" asks about: the `name` it
// gives the piece, how that `goes`, its placed `joint`, and whether it asks where that `stands`. "What is the stroke of the piston" asks the same.
// Null for anything else, when the name fits no joint or several, and for an angle of a slide.
// "The angle of the lid" may also be the size "Lid angle", so ask sizeAsked() first.
export function howFarAsked(plain, part) {
  for (const { goes, type, asksPlace, asked } of WAYS_TO_GO) {
    const said = asked.exec(plain)?.groups;
    if (!said) continue;
    const name = said.piece ?? said.moved ?? said.stands;
    const joints = jointsMoved(name, part);
    if (joints.length !== 1 || severalNamed(name, part)) continue; // "both doors" may be one joint that takes the other along
    const joint = placedJoints(part).find((j) => j.id === joints[0].id);
    const slides = joint?.type === 'slide';
    if (joint && !(said.degrees && slides) && (!type || (type === 'slide') === slides)) return { name, goes, joint, stands: Boolean(asksPlace || said.moved || said.stands) };
  }
  return strokeAsked(plain, part);
}

// The answer to howFarAsked(), with lengths in `unit`: "The lid opens to 110 degrees. It is at 45 now."
// The ends of a piece that a tie moves are only wide limits, so they are left out. Its real `way` is what wayOf() in stroke.js gives.
export function howFarSaid({ name, goes, joint, stands }, part, unit, way = null) {
  const { min, max, now } = joint;
  const slides = isSlide(joint);
  const { size, start } = placeWords(joint, unit);
  if (way) {
    const told = `The ${name} ${slides ? 'moves' : 'swings'} ${size(way.far)} back and forth when the ${wheelName(way.by, part)} ${isSlide(way.by) ? 'slides' : 'turns'}.`;
    return stands ? `${told} It is at ${size(now)} now.` : told;
  }
  if (movedByTie(joint, part)) return `The ${name} moves along with another piece. It is at ${size(now)} now.`;
  if (!slides && goesRound({ ...joint, min, max })) return `The ${name} goes all the way round. It is at ${size(now)} now.`;
  const ends = min === 0 ? `${goes} to` : `${goes === 'bends' ? goes : 'goes'} from ${start(min)} to`;
  return `The ${name} ${ends} ${size(max)}. It is at ${start(now)} now.`;
}

// How an answer writes the places of a joint: `size` in full, as "45 degrees" or "30 mm", and `start` for where the unit of a hinge is clear, as in "-45 to".
function placeWords(joint, unit) {
  const number = (v) => String(+v.toFixed(1) || 0); // no "-0"
  const size = (v) => (isSlide(joint) ? inUnit(v, unit) : `${number(v)} ${number(v) === '1' ? 'degree' : 'degrees'}`);
  return { size, start: isSlide(joint) ? size : number };
}

const EACH_JOINT = '(?:(?:all )?(?:of )?(?:the |its )?joints|(?:each|every)(?: of the)? joints?)';
const ASKS_WHAT = "(?:what(?:'?s|'?re| is| are)|tell me)";
// The ways to ask how far all joints go, and where they stand.
const ASKS_EACH_JOINT = [
  { stands: false, asked: new RegExp(`^${ASKS_WHAT} (?:(?:the |its )?joint (?:limits|ranges)|the (?:limits?|ranges?)(?: of (?:motion|movement))? (?:of|for) ${EACH_JOINT})$`) },
  { stands: false, asked: new RegExp(`^how far (?:do|does|can) ${EACH_JOINT} (?:go|move|turn|rotate|bend|travel)$`) },
  { stands: true, asked: new RegExp(`^${ASKS_WHAT} (?:(?:the |its )?joint (?:angles|positions)|the (?:angles?|positions?) of ${EACH_JOINT})$`) },
  { stands: true, asked: new RegExp(`^(?:where|(?:at )?what angles?) (?:is|are) ${EACH_JOINT}(?: at)?$`) },
];
const JOINT_PLACES = '(?:limit|range|angle|position)s?';
const OF_EACH_JOINT = new RegExp(`^(?:joints?|joints? ${JOINT_PLACES}|${JOINT_PLACES} of (?:the )?joints?)$`);

// What a whole sentence in plain words such as "what are the joint limits" or "where are the joints" asks about: the `joints` that move by themselves,
// and whether it asks where they stand (`stands`) or how far they go. Null for anything else, when nothing moves by itself, when a size or step goes by
// such a name, and when a joint moves only a helper without steps, as in a ball joint: then no piece gives it a name.
export function eachJointAsked(plainSaid, part) {
  const said = withoutAfter(plainSaid);
  const way = ASKS_EACH_JOINT.find(({ asked }) => asked.test(said));
  if (!way) return null;
  const isTaken = (name) => OF_EACH_JOINT.test(plain(name ?? '').replace(/ ?\b\d+\b/g, '').trim());
  if (Object.values(part.params).some((p) => isTaken(p.label)) || part.features.some((f) => [f.id, f.label, f.group].some(isTaken))) return null;
  if ((part.joints ?? []).some((j) => !isFixed(j) && !movedByTie(j, part) && !part.features.some((f) => f.group === j.group))) return null;
  const joints = freeJoints(part);
  return joints.length ? { joints, stands: way.stands } : null;
}

const MOST_JOINTS = 8;

// The answer to eachJointAsked(), with lengths in `unit`: "Base from -90 to 90 degrees, drawer from 0 mm to 100 mm." or "Base at 20 degrees, drawer at 30 mm."
export function eachJointSaid({ joints, stands }, part, unit) {
  const told = joints.slice(0, MOST_JOINTS).map((j) => {
    const { size, start } = placeWords(j, unit);
    const name = wheelName(j, part);
    if (stands) return `${name} at ${size(j.now)}`;
    return !isSlide(j) && goesRound(j) ? `${name} all the way round` : `${name} from ${start(j.min)} to ${size(j.max)}`;
  }).join(', ');
  const more = joints.length - MOST_JOINTS;
  return `${told[0].toUpperCase()}${told.slice(1)}${more > 0 ? `, and ${more} more` : ''}.`;
}

// The ways to ask how far one joint is from another. The second one may go without "the": "between the shoulder and elbow".
const TWO_PIVOTS = { to: `${THE}(?<from>.+?) to (?:${THE})?(?<to>.+)`, and: `${THE}(?<from>.+?) and (?:${THE})?(?<to>.+)` };
const HOW_FAR_BETWEEN = [
  `how far(?: away)? is it from ${TWO_PIVOTS.to}`,
  `how far(?: away)? is it between ${TWO_PIVOTS.and}`,
  `(?:what(?:'?s| is)|tell me) the distance from ${TWO_PIVOTS.to}`,
  `(?:what(?:'?s| is)|tell me) the distance between ${TWO_PIVOTS.and}`,
  `how far apart are ${TWO_PIVOTS.and}`,
].map((asked) => new RegExp(`^${asked}$`));
const PIVOT_WORD = /(?<=.) (?:joint|pivot|hinge|axis)$/;
export const JOINT_WORD = /^(?:joint|axis|yaw|swing|flex|lift|rotate)$/; // what a joint may be called after its place, besides a MOVEMENT

// The one placed hinge that a name means, also as "the shoulder joint" for "shoulder" and the other way round. Null for a slide, and when it fits none or several.
// A joint with just that id goes first. Otherwise "the shoulder" may be the joint "shoulder_pitch" as well as the one that moves the piece "shoulder", so both count.
// Joints with nothing to turn count too: when one of those is meant, the axis of another is no answer.
function pivotNamed(name, part) {
  if (isPartName(name, part) && !jointsCalled(name, part).length) return null; // "the arm" of an "Arm" is all of it, not its upper arm
  const unnamed = { ...part, name: '' };
  if (severalNamed(name, unnamed)) return null;
  const said = plain(name);
  const bare = said.replace(PIVOT_WORD, '');
  const all = part.joints ?? [];
  const exact = [said, bare].find((words) => all.some((j) => plain(j.id) === words));
  const isOwn = ({ id }) => {
    const rest = plain(id).startsWith(`${bare} `) && plain(id).slice(bare.length + 1);
    return rest && (MOVEMENT.test(rest) || JOINT_WORD.test(rest));
  };
  const byPiece = () => [said, bare].map((words) => jointsMoved(words, unnamed)).find((joints) => joints.length) ?? [];
  const fits = exact ? all.filter((j) => [j.id, j.group].some((n) => plain(n) === exact)) : [...all.filter(isOwn), ...byPiece()];
  const ids = new Set(fits.map((j) => j.id));
  return ids.size === 1 ? placedJoints(part).find((j) => ids.has(j.id) && !isSlide(j)) ?? null : null;
}

// How far apart the axes of two placed hinges are, in mm: square across when they are parallel, or else from the one pivot to the other.
function pivotsApart(a, b) {
  const between = b.at.map((v, k) => v - a.at[k]);
  const across = Math.hypot(...cross(a.axis, b.axis)) < 1e-6 ? cross(between, a.axis) : between;
  return Math.hypot(...across);
}

// What a whole sentence in plain words such as "how far is it from the shoulder to the elbow" asks about: the names it gives both joints
// and the ids of those, as { from, to, ids }. Null for anything else, and when a name does not mean one hinge.
export function pivotsApartAsked(plainSaid, part) {
  const said = withoutAfter(plainSaid);
  const { from, to } = HOW_FAR_BETWEEN.map((way) => way.exec(said)?.groups).find(Boolean) ?? {};
  if (!from) return null;
  const [a, b] = [from, to].map((name) => pivotNamed(name, part));
  return a && b && a.id !== b.id ? { from, to, ids: [a.id, b.id] } : null;
}

// The answer to pivotsApartAsked() for the part as it stands: "From the shoulder to the elbow it is 120 mm."
export function pivotsApartSaid({ from, to, ids }, part, unit) {
  const placed = placedJoints(part);
  const [a, b] = ids.map((id) => placed.find((j) => j.id === id));
  return `From the ${from} to the ${to} it is ${inUnit(pivotsApart(a, b), unit)}.`;
}

// What can be counted of the things that move, with the words for one and for more of them.
const MOVING = {
  axes: ['axis', 'axes'],
  freedoms: ['degree of freedom', 'degrees of freedom'],
  joints: ['joint', 'joints'],
  pieces: ['moving piece', 'moving pieces', 'moving part', 'moving parts'],
};
const WHOLE_ONE = '(?:it|the (?:model|machine|design)|(?:the|this|that|my) (?<whole>.+?))';
const ASKS_MOVING = [
  ...Object.entries(MOVING).flatMap(([counts, names]) => [`does ${WHOLE_ONE} have`, `has ${WHOLE_ONE} got`, `are there(?: (?:in|on) ${WHOLE_ONE})?`]
    .map((has) => ({ counts, asked: new RegExp(`^(?:how many|which|what) (?:${names.join('|')}) ${has}$`) }))),
  { counts: 'pieces', asked: /^(?:how many|which|what) (?:pieces|parts) (?:can |do )?move$/ },
];

// What a whole sentence in plain words such as "how many axes does it have" or "which pieces can move" wants counted: 'axes', 'freedoms', 'joints' or 'pieces'.
// Null for anything else, for one piece of the part, when a size or step goes by such a name, and when the pieces shown do not tell how many axes there are.
export function movingAsked(plainSaid, part) {
  const said = withoutAfter(plainSaid);
  const { counts, whole } = ASKS_MOVING.map(({ counts: kind, asked }) => asked.test(said) && { counts: kind, ...asked.exec(said).groups }).find(Boolean) || {};
  if (!counts || (whole && (hasNamed(whole, part) || !meansWhole(whole, part)))) return null;
  const isTaken = (name) => MOVING[counts].includes(plain(name ?? '').replace(/^(?:number of|no of) | (?:count|\d+)$/g, ''));
  if (Object.values(part.params).some((p) => isTaken(p.label)) || part.features.some((f) => [f.id, f.label, f.group].some(isTaken))) return null;
  if (counts === 'pieces') return counts;
  // A ball joint turns about several axes, all but one of them on helpers without steps.
  if ((part.joints ?? []).some((j) => !isFixed(j) && !part.features.some((f) => f.group === j.group))) return null;
  return workingJoints(part).length && !freeJoints(part).length ? null : counts;
}

const UP_TO_TWELVE = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

// The answer to movingAsked(): "Three pieces can move: crank, rod and piston. One moves by itself and two are taken along."
export function movingSaid(counts, part) {
  const all = workingJoints(part);
  if (!all.length) return 'Nothing moves yet.';
  const free = freeJoints(part);
  const tied = all.filter((j) => !free.includes(j));
  const number = ({ length }) => UP_TO_TWELVE[length] ?? String(length);
  const start = (text) => text[0].toUpperCase() + text.slice(1);
  const names = (joints) => joints.map((j) => wheelName(j, part)).join(', ').replace(/, (?=[^,]*$)/, ' and ');
  if (counts === 'axes' || counts === 'freedoms') {
    const told = `It has ${number(free)} ${MOVING[counts][free.length === 1 ? 0 : 1]}: ${names(free)}.`;
    return tied.length ? `${told} ${start(number(tied))} more ${tied.length === 1 ? 'piece is' : 'pieces are'} taken along: ${names(tied)}.` : told;
  }
  const told = `${start(number(all))} ${all.length === 1 ? 'piece' : 'pieces'} can move: ${names(all)}.`;
  if (!tied.length || !free.length) return told;
  return `${told} ${start(number(free))} ${free.length === 1 ? 'moves by itself' : 'move by themselves'} and ${number(tied)} ${tied.length === 1 ? 'is' : 'are'} taken along.`;
}

const TURN_VERB = '(?:turn|spin|rotate|revolve|go a?round)';
const FULL_TURN_OF = `(?:for|per|with|in|on) (?:(?:one|1|a|each|every) )?(?:(?:full|whole|complete|single) )?(?:turn|rotation|revolution) of ${THE}`;
const RPM = '(?<rpm>.+?) (?:rpm|(?:turns|rotations|revolutions|revs) (?:per|a|each) minute)';
const RATIO = "(?:gear(?:ing)? |drive |transmission |reduction )?ratio";
// The ways to ask how the turning of one piece moves another, which runs from the piece `by` to the piece `of`.
const ASKS_GEARING = [
  { asks: 'ratio', asked: new RegExp(`^(?:what(?:'s| is)|tell me) the ${RATIO}(?: (?:of|in) (?:it|this|the (?:gears|gearbox|gear train))| (?:between|of|from) ${THE}(?<by>.+?) (?:and|to) ${THE}(?<of>.+))?$`) },
  { asks: 'ratio', asked: /^what gear ratio (?:is (?:it|this)|does (?:it|this) have)$/ },
  { asks: 'turns', asked: new RegExp(`^how (?:many times|often) does ${THE}(?<of>.+?) ${TURN_VERB} ${FULL_TURN_OF}(?<by>.+)$`) },
  { asks: 'turns', asked: new RegExp(`^how (?:many times|often) does ${THE}(?<of>.+?) ${TURN_VERB} (?:when|if|(?:each|every) time) ${THE}(?<by>.+?) (?:turns|spins|rotates|goes a?round) once$`) },
  { asks: 'way', asked: new RegExp(`^how far does ${THE}(?<of>.+?) (?:move|slide|go|travel) ${FULL_TURN_OF}(?<by>.+)$`) },
  { asks: 'speed', asked: new RegExp(`^how fast does ${THE}(?<of>.+?) (?:${TURN_VERB}|go|run|move|slide|travel)(?: (?:at|with) ${RPM})?$`) },
  { asks: 'speed', asked: new RegExp(`^how fast does ${THE}(?<of>.+?) (?:${TURN_VERB}|go|run|move|slide|travel) (?:when|if|with) ${THE}(?<by>.+?) (?:(?:turns|spins|rotates|runs|goes|is|turning|spinning|running)(?: at)?|at) ${RPM}$`) },
];

// The ties of a part that move one joint a fixed number of times as far as another.
function fixedRatios(part, joints) {
  const scope = scopeOf(part);
  return (part.ties ?? []).flatMap((t) => {
    if (!t.joints || t.follows || !t.joints.every((id) => joints.has(id))) return [];
    try {
      const ratio = evaluate(t.ratio, scope);
      return ratio ? [{ from: t.joints[0], to: t.joints[1], ratio }] : [];
    } catch {
      return []; // the engine reports it
    }
  });
}

// How far each joint tied to the joint `id` goes for each degree or mm of that one, multiplied along the ties. With `back` also against their direction.
function ratesFrom(id, links, back = false) {
  const rates = new Map([[id, 1]]);
  for (const at of rates.keys()) { // also those added on the way
    for (const { from, to, ratio } of links) {
      if (from === at && !rates.has(to)) rates.set(to, rates.get(at) * ratio);
      if (back && to === at && !rates.has(from)) rates.set(from, rates.get(at) / ratio);
    }
  }
  return rates;
}

function carriersOf(joint, part) {
  const found = [];
  for (let j = joint; (j = part.joints.find((x) => x.group === j.on)) && !found.includes(j.id);) found.push(j.id);
  return found;
}

const isSlide = (j) => j.type === 'slide';
const ENDS = {
  small: /^(?:small|smaller|smallest|little|fast|faster)$/, big: /^(?:big|bigger|biggest|large|larger|largest|slow|slower)$/,
  first: /^(?:input|first|driving|drive)$/, last: /^(?:output|last|driven|final)$/,
};
const KIND_OF_WHEEL = / (?:gear|wheel|gearwheel|cog|cogwheel|pulley|sprocket|shaft|one)$/;

// What a whole sentence in plain words such as "what is the gear ratio", "how many times does the small gear turn for one turn of the big one" or
// "how fast does the output turn at 100 rpm" asks: what it `asks`, the `rpm` it gives, if any, and the `pairs` it is about. Each pair has the joints
// `from` and `to` with their names, and `rate`: how far the second goes for each degree or mm of the first. Without names these are the two ends of
// each chain of ties. Null for anything else, when no hinge is in it, and when a name is not clear.
export function gearingAsked(plain, part) {
  const [{ asks, said } = {}] = ASKS_GEARING.map(({ asks: kind, asked }) => ({ asks: kind, said: asked.exec(plain) })).filter((way) => way.said);
  if (!asks || !part.ties?.length) return null;
  const joints = new Map(placedJoints(part).map((j) => [j.id, j]));
  const links = fixedRatios(part, joints);
  // A gear on a carrier that turns along counts from that carrier, so its ratio is not what one sees: Claude explains those.
  const pairOf = (from, to, names = {}) => {
    const rates = ratesFrom(from, links, true);
    const [a, b] = [joints.get(from), joints.get(to)];
    if (from === to || !rates.has(to) || (isSlide(a) && isSlide(b))) return null;
    const [under, below] = [carriersOf(a, part), carriersOf(b, part)];
    const apart = [...under, ...below].filter((id) => !(under.includes(id) && below.includes(id)));
    if (apart.some((id) => rates.has(id) && !isSlide(joints.get(id)))) return null;
    return { from: a, to: b, rate: rates.get(to), names: [names.by ?? wheelName(a, part), names.of ?? wheelName(b, part)] };
  };
  const firsts = [...new Set(links.map(({ from }) => from))].filter((id) => !links.some(({ to }) => to === id));
  const chains = firsts.flatMap((id) => [...ratesFrom(id, links).keys()].filter((to) => !links.some(({ from }) => from === to)).map((to) => pairOf(id, to)).filter(Boolean));
  const { by, of, rpm } = said.groups ?? {};
  if (!of) return chains.length ? { asks, pairs: chains } : null;

  // A piece by its own name, or else an end of the only chain: "the output", or "the small gear" for the one that turns faster.
  const meant = (name) => {
    if (severalNamed(name, part)) return null;
    const bare = name.replace(KIND_OF_WHEEL, '');
    const named = [name, bare].map((words) => jointsMoved(words, part)).find((found) => found.length) ?? [];
    if (named.length) return named.length === 1 ? { id: named[0].id, name } : null;
    if (chains.length !== 1) return null;
    const [{ from, to, rate }] = chains;
    if (ENDS.first.test(bare)) return { id: from.id };
    if (ENDS.last.test(bare)) return { id: to.id };
    if (isSlide(from) || isSlide(to) || Math.abs(Math.abs(rate) - 1) < 1e-6) return null;
    const [fast, slow] = Math.abs(rate) > 1 ? [to, from] : [from, to];
    return ENDS.small.test(bare) ? { id: fast.id } : ENDS.big.test(bare) ? { id: slow.id } : null;
  };
  const driven = meant(of);
  if (!driven) return null;
  const drivers = by ? [meant(by)] : firsts.filter((id) => ratesFrom(id, links).has(driven.id)).map((id) => ({ id }));
  if (drivers.length !== 1 || !drivers[0]) return null;
  const pair = pairOf(drivers[0].id, driven.id, { by: drivers[0].name, of: driven.name });
  if (!pair || (asks !== 'ratio' && isSlide(pair.from)) || (asks === 'turns' && isSlide(pair.to)) || (asks === 'way' && !isSlide(pair.to))) return null;
  if (!rpm) return { asks: asks === 'speed' ? 'ratio' : asks, pairs: [pair] };
  const { words: w, sizes: [speed] } = readSizes(rpm);
  return speed?.value > 0 && !speed.unit && speed.from === 0 && speed.to === w.length ? { asks, pairs: [pair], rpm: speed.value } : null;
}

// The name of a moving piece in an answer. "Small" alone is no name, so that is "small gear", or "small one" when nothing says it is a gear.
function wheelName({ group }, part) {
  const name = group.replaceAll('_', ' ').toLowerCase();
  if (!Object.values(ENDS).some((end) => end.test(name))) return name;
  const isGear = part.features.some((f) => f.group === group && (f.type === 'gear' || /gear|teeth|tooth/i.test(`${f.id} ${f.label ?? ''}`)));
  return `${name} ${isGear ? 'gear' : 'one'}`;
}

// Where one looks from at a hinge along X, Y or Z, and which way a slide goes along it, as seen from the front.
const LOOKS = [
  { from: 'the right', dir: [1, 0, 0], ways: ['to the right', 'to the left'] },
  { from: 'the front', dir: [0, -1, 0], ways: ['forward', 'back'] },
  { from: 'above', dir: [0, 0, 1], ways: ['up', 'down'] },
];
const ALONG = 0.999; // the cosine from which two directions are the same

// Which way the second of a pair goes, as the end of a sentence. Empty when it takes more words, as for a hinge at an angle to the other.
function wayOfPair({ from, to, rate, names }) {
  if (!isSlide(from) && !isSlide(to)) {
    const same = dot(from.axis, to.axis);
    if (Math.abs(same) < ALONG) return '';
    return same * rate > 0 ? ', the same way round' : ', the other way round';
  }
  const [hinge, slide, name] = isSlide(to) ? [from, to, names[0]] : [to, from, names[1]];
  const lookAt = ({ axis }) => LOOKS.find(({ dir }) => Math.abs(dot(axis, dir)) > ALONG);
  const [look, way] = [lookAt(hinge), lookAt(slide)];
  if (!look || !way) return '';
  const goes = -dot(hinge.axis, look.dir) * rate * dot(slide.axis, way.dir); // a turn against the clock is positive
  return `, ${way.ways[goes > 0 ? 0 : 1]} when the ${name} turns clockwise seen from ${look.from}`;
}

const CHAINS_NAMED = 5; // more than this is too much to listen to

// The answer to gearingAsked(), with lengths in `unit`: "3 to 1: the small gear turns 3 times for one turn of the large gear, the other way round."
export function gearingSaid({ asks, pairs, rpm }, unit) {
  const number = (v) => String(+(v < 1 ? v.toPrecision(3) : v.toFixed(2)));
  const times = (v) => (number(v) === '1' ? 'once' : `${number(v)} times`);
  const say = (pair) => {
    const { from, to, names: [first, last] } = pair;
    const rate = Math.abs(pair.rate);
    const way = wayOfPair(pair);
    if (asks === 'speed') return `When the ${first} turns at ${number(rpm)} rpm, the ${last} ${isSlide(to) ? `moves ${inUnit(rate * 360 * rpm, unit)} a minute` : `turns at ${number(rate * rpm)} rpm`}${way}.`;
    if (isSlide(to)) return `The ${last} moves ${inUnit(rate * 360, unit)} for each full turn of the ${first}${way}.`;
    if (isSlide(from)) return `The ${first} moves ${inUnit(360 / rate, unit)} for each full turn of the ${last}${way}.`;
    if (asks === 'turns') return `The ${last} turns ${times(rate)} for one turn of the ${first}${way}.`;
    const [ratio, fast, slow] = rate > 1 ? [`1 to ${number(rate)}`, last, first] : [`${number(1 / rate)} to 1`, first, last];
    if (pairs.length > 1) return `From the ${first} to the ${last} ${ratio}${way}.`;
    return `${ratio}: the ${fast} turns ${times(Math.max(rate, 1 / rate))} for one turn of the ${slow}${way}.`;
  };
  const more = pairs.length - CHAINS_NAMED;
  return [...pairs.slice(0, CHAINS_NAMED).map(say), ...(more > 0 ? [`And ${more} more.`] : [])].join(' ');
}

// What people call the parts that are bought, in the plural, with the word before the size in their names in bought.js.
// boughtNames() calls a kind by the first name here that has it, and tells them in this order.
const TO_BUY = {
  motors: ['servo', 'stepper', 'gearmotor', 'flange motor'], bearings: ['bearing'],
  screws: ['screw'], bolts: ['screw'], nuts: ['nut', 'lock nut'], 'lock nuts': ['lock nut'], locknuts: ['lock nut'], washers: ['washer'],
  inserts: ['insert'], 'heat-set inserts': ['insert'], 'heat set inserts': ['insert'],
  'threaded inserts': ['insert'], horns: ['horn'],
  profiles: ['profile'], extrusions: ['profile'],
  pulleys: ['pulley'], 'belt pulleys': ['pulley'], 'timing pulleys': ['pulley'],
  servos: ['servo', 'flange motor'], 'servo motors': ['servo', 'flange motor'], 'flange motors': ['flange motor'], steppers: ['stepper'], 'stepper motors': ['stepper'], belts: ['belt'],
  'gear motors': ['gearmotor'], gearmotors: ['gearmotor'], reducers: ['reducer'], 'gear reducers': ['reducer'], 'speed reducers': ['reducer'], horns: ['horn'], 'servo horns': ['horn'],
  rods: ['rod'], 'rod ends': ['rod end'], 'rod end bearings': ['rod end'], 'heim joints': ['rod end'], 'lead screws': ['lead screw'], leadscrews: ['lead screw'],
  couplings: ['coupling'], couplers: ['coupling'], 'shaft couplings': ['coupling'], 'shaft couplers': ['coupling'],
  rails: ['rail'], 'linear rails': ['rail'], carriages: ['carriage'],
  springs: ['spring'], 'coil springs': ['spring'],
  'ball studs': ['ball stud'], studs: ['ball stud'],
  magnets: ['magnet'], 'round magnets': ['magnet'], 'disc magnets': ['magnet'], 'disk magnets': ['magnet'],
};
const ONE_TO_BUY = Object.keys(TO_BUY).map((name) => `${name}?`).join('|');
const SOME_TO_BUY = `(?<named>(?:${ONE_TO_BUY})(?: (?:and|or) (?:${ONE_TO_BUY}))?)`;
const WHICH = '(?:what|which|how many)(?: (?:sizes?|kinds?|types?|sorts?)(?: of)?)?';
const I_NEED = '(?:i|we) (?:(?:still|also) )?(?:need|have)';
const BUYING = '(?:buy|order|purchase|get)';
const FOR_ALL = '(?: (?:in total|altogether|for (?:it|this|that|(?:the|this|my) (?:whole )?(?:model|design|project|machine))))?';
const HAS_PIECES = '(?:it|the (?:model|part|design|machine))';
const ASKS_TO_BUY = [
  `${WHICH}(?: (?:else|parts?|things?|components?|hardware|${SOME_TO_BUY}))? do ${I_NEED} to ${BUYING}`,
  `${WHICH}(?: (?:else|parts?|things?|components?|hardware|${SOME_TO_BUY}))? (?:should|must) (?:i|we) ${BUYING}`,
  `${WHICH} ${SOME_TO_BUY} do (?:i|we) (?:(?:still|also) )?need`,
  `(?:tell|show) me ${WHICH}(?: (?:else|parts?|things?|components?|hardware|${SOME_TO_BUY}))? ${I_NEED} to ${BUYING}`,
  `${WHICH}(?: (?:else|parts?|things?|components?|hardware|${SOME_TO_BUY}))? (?:needs?|has|have) to be (?:bought|ordered|purchased)`,
  `${WHICH} (?:parts|components|hardware) do (?:i|we) (?:(?:still|also) )?need(?: to (?:build|make) (?:it|this|that))?`,
  '(?:(?:give|tell|show|read|make|write)(?: me)?|(?:i|we) (?:want|need)) (?:a|the) (?:parts list|list of (?:all )?(?:the )?parts|bill of materials)',
  "(?:(?:(?:give|tell|show|read|make|write) (?:me )?|what(?:'s| is) (?:on )?)(?:the|a|my) )?shopping list",
  `${WHICH} ${SOME_TO_BUY} (?<inside>(?:are|is) (?:there(?: in ${HAS_PIECES})?|in ${HAS_PIECES})|does ${HAS_PIECES} (?:have|use|need)|has ${HAS_PIECES} got)`,
].map((asked) => new RegExp(`^${asked}${FOR_ALL}$`));

// What a whole sentence in plain words such as "what do I need to buy" or "what screws do I need" asks for: the `kinds` of bought parts,
// null for all of them, and what the answer calls them when there are none. Null for anything else.
// "How many screws are there" asks the same, but is null too when only something else in the part, such as holes, is called that.
export function buyAsked(plain, part) {
  const said = ASKS_TO_BUY.map((pattern) => pattern.exec(plain)).find(Boolean);
  if (!said) return null;
  if (!said.groups?.named) return { kinds: null, named: 'motors, reducers, bearings, rods, rod ends, pulleys, couplings, profiles, rails, screws, nuts, lock nuts, washers, inserts, magnets or ball studs' };
  const names = said.groups.named.split(/ (?:and|or) /).map((name) => (name.endsWith('s') ? name : `${name}s`));
  if (said.groups.inside && names.some((name) => onlyCalledSo(TO_BUY[name], part))) return null;
  return { kinds: names.flatMap((name) => TO_BUY[name]), named: names.join(' or ') };
}

// Whether a part has nothing to buy of these kinds, but a step, piece or size with a name that people use for them.
function onlyCalledSo(kinds, part) {
  const kindIn = (f) => (isBought(f) ? kindOf(String(f.part)) : isBody(f) && onlyBelts(f.shape) ? 'belt' : null);
  if (part.features.some((f) => !f.off && kinds.includes(kindIn(f)))) return false;
  const called = Object.keys(TO_BUY).filter((name) => TO_BUY[name].some((kind) => kinds.includes(kind))).map(wordsInName);
  const names = [...part.features.flatMap((f) => [f.id, f.label, f.group]), ...Object.entries(part.params).flatMap(([name, { label }]) => [name, label])];
  return names.filter(Boolean).map(wordsInName).some((has) => called.some((name) => name.every((t) => has.some((other) => sameButPlural(other, t)))));
}

const SIZES = '(?:sizes?|measurements?|dimensions?|ones?|numbers?)';
const ASKS_GUESSES = [
  new RegExp(`^(?:what|which)(?: of the)?(?: ${SIZES})?(?:'s|'re| is| are) (?:still )?(?:(?:a |the |your )?guess(?:es)?|guessed)$`),
  new RegExp(`^(?:what|which)(?: ${SIZES})? (?:did you guess|have you guessed)$`),
  new RegExp(`^(?:what|which)(?: ${SIZES})? are you (?:still )?(?:not (?:so )?sure|unsure) (?:about|of)$`),
];
const ASKS_MEANING = /^what(?:'s| is) a guess$/; // about the word, see how-to.js
const ASKS_NEEDED = /^what (?:else )?do you (?:still )?need to know$/;

// Whether a whole sentence in plain words asks which sizes are guesses: 'guesses' for "what did you guess", and 'needed' for
// "what do you still need to know", which may also be about something Claude has just asked. Null for anything else.
export function guessesAsked(plain) {
  if (ASKS_NEEDED.test(plain)) return 'needed';
  return !ASKS_MEANING.test(plain) && ASKS_GUESSES.some((pattern) => pattern.test(plain)) ? 'guesses' : null;
}

const onlyBelts = (shape) => shape?.kind === 'belt' && [shape.also ?? []].flat().every(onlyBelts);

// What to call each piece that is printed at least in part. The one without a group goes by its first step that is printed.
// A belt or a spring is bought, though it is in a file for printing.
function printedNames(whole) {
  const part = { ...whole, features: whole.features.map((f) => (isSpring(f) || (f.type === 'extrude' && onlyBelts(f.shape)) ? { ...f, type: 'bought' } : f)) };
  const steps = part.features.filter((f) => !f.off);
  const printed = steps.filter((f) => isBody(f) && !onlyBought([f], part));
  const first = [...Map.groupBy(printed, (f) => f.group || '').values()].map(([f]) => f);
  return [...new Set(first.map((f) => (f.group || f.label || f.id).replaceAll('_', ' ').toLowerCase().replace(/^the /, '')))];
}

// The answer to buyAsked() when it asks for all kinds, with what to buy as the engine counts it:
// "To buy: 4 standard servos, 8 M3 screws 12 long. To print: the base and the lid."
export function partsSaid(part, bought) {
  const names = printedNames(part).map((name) => `the ${name}`);
  const buying = bought.length ? `To buy: ${toBuy(bought)}.` : 'There is nothing to buy for it.';
  return `${buying} ${names.length ? `To print: ${new Intl.ListFormat('en-GB').format(names)}.` : 'There is nothing to print.'}`;
}

// Sizes with their values, in the unit they picked, if any: "wall thickness 3 mm, hole diameter 6 mm and 2 more", with at most `most` named.
function sizesInWords(sizes, unit, most) {
  const named = sizes.slice(0, most).map((p) => {
    const { value, unit: shown } = shownSize(p, unit);
    return `${p.label.toLowerCase().replace(/^the /, '')} ${formatSize(value, shown)}`;
  });
  if (sizes.length > named.length) named.push(`${sizes.length - named.length} more`);
  const last = named.pop();
  return named.length ? `${named.join(', ')} and ${last}` : last;
}

const GUESSES_NAMED = 5; // more than this is too much to listen to

// The answer to guessesAsked(): "Still guesses: wall thickness 3 mm and hole diameter 6 mm.", in the unit they picked, if any.
// In a part made from words alone a guess was `invented`.
export function guessesSaid(part, unit, invented = false) {
  const all = openGuesses(part).map(([, p]) => p);
  if (!all.length) return 'No size is a guess any more.';
  const list = sizesInWords(all, unit, GUESSES_NAMED);
  if (invented) return `I chose ${all.length > 1 ? 'these sizes' : 'this size'} myself: ${list}.`;
  return `Still ${all.length > 1 ? 'guesses' : 'a guess'}: ${list}. Say the right size, or that it is right.`;
}

const ASKS_SIZES = [
  /^(?:what|which)(?:'s|'re| is| are) (?:all )?(?:the|its) sizes$/,
  new RegExp(`^(?:what|which) sizes (?:are there(?: in ${HAS_PIECES})?|does ${HAS_PIECES} have|has ${HAS_PIECES} got|can (?:i|we) change)$`),
  /^(?:list|(?:tell|give|show|read) me|read(?: out)?) (?:all )?(?:of )?(?:the|its) sizes$/,
  /^list (?:all )?sizes$/,
];

// Whether a whole sentence in plain words asks which sizes there are. "What are the dimensions" asks how big the whole part is, see wholeSizeAsked().
export const sizesAsked = (plain) => ASKS_SIZES.some((pattern) => pattern.test(plain));

const SIZES_NAMED = 6; // more than this is too much to listen to

// The answer to sizesAsked(), with the names that commands take and the sizes the person gave first:
// "The sizes are wall thickness 3 mm, hole diameter 6 mm and 2 more. All of them are under Sizes."
export function sizesListed(part, unit) {
  const used = Object.entries(part.params).filter(([name]) => isUsed(part, name)).map(([, p]) => p);
  if (!used.length) return 'This model has no named sizes.';
  const [given, others] = [true, false].map((own) => used.filter((p) => ['said', 'typed'].includes(p.source) === own));
  const list = sizesInWords([...given, ...others], unit, SIZES_NAMED);
  return used.length === 1 ? `The only named size is ${list}. It is under Sizes.` : `The sizes are ${list}. All of them are under Sizes.`;
}

const ASKS_PIECES = [
  /^(?:what|which)(?:'s|'re| is| are) (?:all )?(?:the|its) (?:different |separate )?pieces(?: called)?$/,
  /^what(?:'s|'re| is| are) the names of (?:all )?(?:the|its) pieces$/,
  new RegExp(`^(?:what|which|how many) (?:different |separate )?pieces (?:are there(?: in ${HAS_PIECES})?|does ${HAS_PIECES} have|has ${HAS_PIECES} got|is ${HAS_PIECES} made (?:up )?of)$`),
  /^(?:list|name) (?:all )?(?:of )?(?:the|its) pieces$/,
  new RegExp(`^what(?:'s| is) ${HAS_PIECES} made (?:up )?of$`),
];

// Whether a whole sentence in plain words asks which pieces there are, or how many. "Show me the pieces" takes the model apart instead.
export const piecesAsked = (plain) => ASKS_PIECES.some((pattern) => pattern.test(plain));

const PIECES_NAMED = 8; // more than this is too much to listen to

// The answer to piecesAsked(), with the names that commands take: "It has 2 pieces: the fixed body and the lid. 1 more is bought: the motor."
export function piecesSaid(part) {
  const solids = part.features.filter((f) => isBody(f) || f.type === 'spring');
  const pieces = [...Map.groupBy(solids, (f) => f.group ?? '')].sort(([a], [b]) => !b - !a) // the fixed body first
    .map(([group, steps]) => {
      const shown = steps.filter((f) => !f.off);
      const name = `the ${group.replaceAll('_', ' ').toLowerCase().replace(/^the /, '') || 'fixed body'}`;
      return { name, kind: !shown.length ? 'hidden' : onlyBought(shown, part) ? 'bought' : 'made' };
    });
  const [made, bought, hidden] = ['made', 'bought', 'hidden'].map((kind) => pieces.filter((piece) => piece.kind === kind).map(({ name }) => name));
  if (!pieces.length) return 'It has no pieces yet.';
  let left = PIECES_NAMED;
  const list = (names) => {
    const named = names.slice(0, left);
    left -= named.length;
    if (!named.length) return '.';
    if (names.length > named.length) named.push(`${names.length - named.length} more`);
    return `: ${new Intl.ListFormat('en-GB').format(named)}.`;
  };
  const more = (names, kind) => (names.length ? [`${names.length} more ${names.length > 1 ? 'are' : 'is'} ${kind}${list(names)}`] : []);
  if (hidden.length === pieces.length) return `Everything is hidden${list(hidden)}`;
  if (pieces.length === 1) return `It is all one piece${bought.length ? ', which is bought' : ''}${pieces[0].name === 'the fixed body' ? '.' : list([...made, ...bought])}`;
  const [first, others] = made.length ? [made, bought] : [bought, []];
  const start = `It has ${first.length} ${first.length > 1 ? 'pieces' : 'piece'}${made.length ? '' : `, ${first.length > 1 ? 'all ' : ''}bought`}${list(first)}`;
  return [start, ...more(others, 'bought'), ...more(hidden, 'hidden')].join(' ');
}

const HOW_BIG_WHOLE = [
  /^how (?<word>big|large|long|wide|tall|high|deep) (?:is|are) (?<piece>.+)$/,
  /^what size (?:is|are) (?<piece>.+)$/,
  /^what(?:'?s| is| are) the (?:size|measurements|dimensions) of (?<piece>.+)$/,
  /^what(?:'re| are) (?:the|its) (?:measurements|dimensions)$/,
];
// These are only about the whole part, so pieceSizeAsked() leaves them out.
const TELL_ME = '(?:tell|give|show) me';
const WHAT_ARE = "what(?:'?s|'?re| is| are)";
const OUTSIDE = '(?:overall|outside|total)';
const ALL_SIDES = '(?:size|measurements|dimensions)';
const OF_PIECE = '(?: of (?<piece>.+))?';
const ONLY_WHOLE = [
  new RegExp(`^${TELL_ME} (?:the|its) (?:${OUTSIDE} )?${ALL_SIDES}${OF_PIECE}$`),
  new RegExp(`^${WHAT_ARE} (?:the|its) ${OUTSIDE} ${ALL_SIDES}${OF_PIECE}$`),
  new RegExp(`^(?:${WHAT_ARE}|${TELL_ME}) (?:the|its) ${OUTSIDE} (?<kind>length|width|height)${OF_PIECE}$`),
  /^tell me how (?<word>big|large|long|wide|tall|high|deep) (?<piece>.+) (?:is|are)$/,
];

const AFTER_NAME = /^(?: (?:\d+|front|back|left|right|top|bottom))*$/; // "door left" and "drawer 2" are a door and a drawer, but a "hole cover" is no hole

// Whether a step or group with this name may be called `said`, as a "top_lid" is a lid.
function goesBy(name, said) {
  const full = ` ${plain(name)}`;
  const [before, ...after] = full.split(` ${said}`);
  return before !== full && AFTER_NAME.test(after.at(-1));
}

// Whether "the box" means the whole of a "Tool box": the name ends in those words, and no step or piece goes by them.
export function isShortName(piece, part) {
  const thing = piece.replace(new RegExp(`^${THE}`), '');
  const said = words(thing);
  if (thing === piece || !said.length || NO_NOUN.has(said.at(-1)) || !/^\p{L}{2,}$/u.test(said.at(-1))) return false;
  const isEnd = said.join(' ') === nameWords(part.name).slice(-said.length).join(' ');
  return isEnd && !part.features.some((f) => [f.id, f.label, f.group].some((other) => other && goesBy(other, plain(thing))));
}

// What a whole sentence in plain words asks about the outside of the whole part: 'length' for "how long is it" and
// "what is the total length", 'all' for "how big is the model" and "tell me the dimensions". Null for anything else, such as "how big is this", which may be a hole.
export function wholeSizeAsked(plain, part) {
  const asked = [...HOW_BIG_WHOLE, ...ONLY_WHOLE].map((pattern) => pattern.exec(withoutAfter(plain))).find(Boolean);
  if (!asked) return null;
  const { word, kind, piece = 'it' } = asked.groups ?? {};
  if (['this', 'everything', 'its size'].includes(piece) || !(isWhole(piece, part) || isShortName(piece, part))) return null;
  return kind ?? DESCRIBES[word] ?? 'all';
}

const PIECE_MEASURES = new RegExp(`^what (?:does|do) (?<piece>${THE}.+) measure$`);
const FIXED_BODY = /^(?:(?:main|fixed) )?body$/;

// The group of the one piece on show that a name means, which is '' for the fixed body, or null.
export function groupMeant(name, part) {
  const said = plain(name);
  const solids = part.features.filter((f) => !f.off && (isBody(f) || f.type === 'spring'));
  const groups = [...new Set(solids.map((f) => f.group ?? ''))];
  const exact = groups.filter((group) => group && plain(group) === said);
  const fits = exact.length ? exact : groups.filter((group) => (group ? goesBy(group, said) : FIXED_BODY.test(said)));
  // A step's own name will do when nothing else is in its piece.
  const own = fits.length ? fits : groups.filter((group) => solids.every((f) => (f.group ?? '') !== group || isCalled(f, said)));
  return own.length === 1 ? own[0] : null;
}

// What a whole sentence in plain words asks about the outside of one piece: { asked, name, group }, with `asked` as wholeSizeAsked()
// gives it. Null for anything else, and for one side that has a size of its own, such as a "Lid length": sizeAsked() finds that.
export function pieceSizeAsked(plain, part) {
  const find = (patterns) => patterns.map((pattern) => pattern.exec(withoutAfter(plain))?.groups).find(Boolean);
  const long = find(HOW_LONG);
  const { word, piece = '' } = long ? { word: 'long', piece: `the ${long.piece}` } : find([...HOW_BIG_WHOLE, PIECE_MEASURES]) ?? {};
  const name = piece.replace(new RegExp(`^${THE}`), '');
  if (name === piece || isWhole(piece, part)) return null;
  const group = groupMeant(name, part);
  const asked = DESCRIBES[word] ?? 'all';
  return group === null || (asked !== 'all' && sizeAsked(plain, part)) ? null : { asked, name, group };
}

const STICKS_OUT = 0.2; // how much an overall size may differ from the side of the model it is about, as when a knob sticks out

// The three sides of the box around the model, along X, Y and Z, each with its size in mm, the kind of size it is and whether
// that is a guess, and whether the size that names it is the piece's `own`. A side is what the overall size that fits it is
// called, so "how long is it" and "make it longer" are about the same one. The others get their usual names: Z is the height, and the longest of the rest the length.
// For the box around one piece, the sizes with its name go first, and an overall height is only that of its upright side.
function sidesNamed(part, box, piece = null) {
  const named = piece ? pieceWords(piece) : [];
  const isNamed = (t) => named.some((other) => sameButPlural(other, t));
  const ownSizes = labelled(part).filter(([, p, label]) => isLength(p) && named.length && named.every((t) => label.some((other) => sameButPlural(t, other))));
  const sides = box[1].map((v, k) => ({ size: v - box[0][k], kind: null, guess: false }));
  const has = (kind) => sides.some((side) => side.kind === kind);
  const overall = (kind) => {
    const own = ownSizes.filter(([, , label]) => label.includes(kind) && label.every((t) => t === kind || isOverall(t) || isNamed(t)));
    const p = own.length === 1 ? own[0][1] : part.params[overallOf(kind, part)] ?? overallMeant(labelled(part), [kind], [])?.[1];
    return p && isLength(p) ? { mm: toBase(p.value, p.unit), guess: p.source === 'guess', anyWay: !piece || own.length === 1 } : null;
  };
  const off = (mm, side) => Math.abs(Math.log(mm / side.size));
  const fits = ['height', 'length', 'width', 'depth'].flatMap((kind) => {
    const p = overall(kind);
    if (!p) return [];
    return sides.filter((side) => off(p.mm, side) < STICKS_OUT && (p.anyWay || (kind === 'height') === (side === sides[2])))
      .map((side) => ({ kind, side, own: p.anyWay, guess: p.guess && (!piece || off(p.mm, side) < 0.001), cost: off(p.mm, side) + ((kind === 'height') === (side === sides[2]) ? 0 : STICKS_OUT) }));
  });
  for (const { kind, side, own, guess } of fits.sort((a, b) => a.cost - b.cost)) if (!side.kind && !has(kind)) Object.assign(side, { kind, own, guess });

  if (!sides[2].kind && !has('height')) sides[2].kind = 'height';
  const longest = Math.max(...sides.filter(({ kind }) => kind !== 'height').map(({ size }) => size));
  for (const side of sides.filter(({ kind }) => !kind).sort((a, b) => b.size - a.size)) {
    const open = ['length', 'width', 'depth'].filter((kind) => !has(kind));
    side.kind = open.find((kind) => kind !== 'length' || (side.size === longest && !has('depth'))) ?? open[0];
  }
  const across = overall('diameter');
  if (across?.guess) for (const side of sides) side.guess ||= off(across.mm, side) < 0.001;
  // The thickness of a lid is its height.
  const thick = ownSizes.filter(([, p, label]) => p.source === 'guess' && label.every((t) => t === 'thickness' || isNamed(t)));
  for (const [, p] of thick) for (const side of sides) side.guess ||= off(toBase(p.value, p.unit), side) < 0.001;
  return sides;
}

// The answer to wholeSizeAsked(): "It is 160 mm long, 80 mm wide and 40 mm high. The height is still a guess."
// In a part made from words alone a guess was `invented`. With `piece`, the name of one, the box is the one around that,
// and its length is the longest side, also when it stands upright, unless it has a length of its own.
export function wholeSizeSaid(asked, part, box, unit, invented = false, piece = null) {
  const sides = sidesNamed(part, box, piece);
  const it = piece ? `The ${piece}` : 'It';
  const said = ({ size }, kind) => `${inUnit(size, unit)} ${{ length: 'long', width: 'wide', depth: 'deep', height: 'high' }[kind]}`;
  if (asked !== 'all') {
    // A side that goes by another name: seen from the front, X is the width and Y the depth.
    const [x, y, z] = sides;
    const longest = piece && asked === 'length' && !sides.some(({ kind, own }) => kind === 'length' && own) && sides.reduce((a, b) => (b.size > a.size ? b : a));
    const side = longest || (sides.find(({ kind }) => kind === asked) ?? { length: x.size >= y.size ? x : y, width: x, depth: y, height: z }[asked]);
    return `${it} is ${said(side, asked)}${side.guess ? (invented ? ', chosen for you' : ', still a guess') : ''}.`;
  }
  const inOrder = ['length', 'width', 'depth', 'height'].flatMap((kind) => sides.filter((side) => side.kind === kind));
  const [first, second, third] = inOrder.map((side) => said(side, side.kind));
  const guesses = inOrder.filter(({ guess }) => guess).map(({ kind }) => kind);
  const one = guesses.length === 1;
  const which = guesses.length === 3 ? 'All three' : `The ${guesses.join(' and ')}`;
  const unsure = invented ? `${one ? 'was' : 'were'} chosen for you` : one ? 'is still a guess' : 'are still guesses';
  return `${it} is ${first}, ${second} and ${third}.${guesses.length ? ` ${which} ${unsure}.` : ''}`;
}

const HOW_HEAVY = [
  /^how heavy (?:is|are) (?<piece>.+)$/,
  /^how much (?:does|do|will|would) (?<piece>.+) weigh$/,
  /^what (?:does|do|will|would) (?<piece>.+) weigh$/,
  /^what(?:'?s| is) the weight of (?<piece>.+)$/,
  /^what(?:'?s| is) (?<piece>its) weight$/,
  /^tell me how (?:heavy (?<piece>.+) (?:is|are)|much (?<other>.+) weighs?)$/,
];

const HOW_MUCH_PLASTIC = 'how much (?:filament|plastic|material)';
const HOW_MUCH_FILAMENT = [
  new RegExp(`^${HOW_MUCH_PLASTIC} (?:(?:do|will|would) (?:i|we) need|(?:does|will|would) it take)(?: (?:for|to print) (?<piece>.+))?$`),
  new RegExp(`^${HOW_MUCH_PLASTIC} (?:does|do|will|would) (?<piece>.+) (?:need|use|take)$`),
];

// What a whole sentence in plain words asks the weight of: { name, group } for one piece, both null for the whole part.
// With `filament` when it asks how much of that it takes to print, as in "how much plastic does the lid need".
// Null for anything else, such as "how heavy is this", which may be what they hold, and for a piece that is bought: Claude may know that weight.
export function weightAsked(plain, part) {
  const find = (patterns) => patterns.map((pattern) => pattern.exec(withoutAfter(plain))?.groups).find(Boolean);
  const heavy = find(HOW_HEAVY);
  const said = heavy ?? find(HOW_MUCH_FILAMENT);
  if (!said || (!heavy && isInNames(NAMES_AMOUNT, part))) return null;
  const meant = printedMeant(said.piece ?? said.other ?? 'it', part);
  return meant && { ...meant, ...(heavy ? {} : { filament: true }) };
}

// What the words for a piece in such a question mean: { name, group } as weightAsked() gives them, or null.
function printedMeant(piece, part) {
  if (['this', 'everything', 'its size'].includes(piece)) return null;
  if (piece === 'its' || isWhole(piece, part) || isShortName(piece, part)) return { name: null, group: null };
  const name = piece.replace(new RegExp(`^${THE}`), '');
  const group = name === piece ? null : groupMeant(name, part);
  if (group === null || onlyBought(part.features.filter((f) => (f.group ?? '') === group && !f.off), part)) return null;
  return { name, group };
}

const ASKS_VOLUME = /^(?:what(?:'?s| is)|tell me) (?:the|its) volume(?: of (?<piece>.+))?$/;
// The names of sizes and steps that such a question may be about instead.
const NAMES_VOLUME = /\bvolume\b/;
const NAMES_AMOUNT = /\b(?:filament|plastic|material) (?:volume|length|weight|amount|needed)\b/;
const isInNames = (pattern, part) => [...Object.values(part.params).map((p) => p.label), ...part.features.flatMap((f) => [f.id, f.label, f.group])].some((name) => name && pattern.test(plain(name)));

// What a whole sentence in plain words asks the volume of, as weightAsked() gives it. Null for anything else, such as the room inside,
// and when a size or step has such a name, such as "Tank volume".
export function volumeAsked(plainSaid, part) {
  const said = ASKS_VOLUME.exec(withoutAfter(plainSaid));
  return said && !isInNames(NAMES_VOLUME, part) ? printedMeant(said.groups.piece ?? 'it', part) : null;
}

export const PLA = 1.24 / 1000; // g per mm3
export const GRAMS_PER_OUNCE = 28.349523125;
const FILAMENT_AREA = Math.PI * (1.75 / 2) ** 2; // mm2

// What the bought parts in some steps, or in what those copy, are called together: "motors and screws", with "other bought parts" for
// the kinds that have no name in TO_BUY. Empty when there are none.
function boughtNames(steps, part) {
  const all = new Set(steps); // grows while it is walked
  for (const f of all) if (f.type === 'copy') for (const x of part.features) if (x.group === f.of && !x.off) all.add(x);
  const known = Object.keys(TO_BUY);
  const called = new Set([...all].filter(isBought).map((f) => known.find((name) => TO_BUY[name].includes(kindOf(String(f.part))))));
  const names = known.filter((name) => called.has(name));
  if (called.has(undefined)) names.push(names.length ? 'other bought parts' : 'bought parts');
  return new Intl.ListFormat('en-GB').format(names);
}

// What is printed of the whole part or of one piece, from the `masses` that the kernel gives: its `volume` in mm3, null when that
// could not be measured, what the `bought` parts in it are called, and whether there is `nothing` to print.
function printedIn({ name, group }, part, masses) {
  const printed = name === null ? Object.values(masses) : [masses[group]].filter(Boolean);
  const steps = part.features.filter((f) => !f.off && (name === null || (f.group ?? '') === group));
  const bought = boughtNames(steps, part);
  return { volume: printed.length ? printed.reduce((sum, mass) => sum + mass.volume, 0) : null, bought, nothing: !printed.length && name === null && bought !== '' };
}

const shortAmount = (v) => (v < 0.1 ? 'less than 0.1' : `${+v.toFixed(v < 9.95 ? 1 : 0)}`);
const aboutSo = (v) => (v < 0.1 ? shortAmount(v) : `about ${shortAmount(v)}`);
const asStart = (text) => text[0].toUpperCase() + text.slice(1);

// The answer to weightAsked(), from the `masses` that the kernel gives: "About 180 g, printed solid in PLA. The motors and screws come on top."
// About filament: "About 180 g of PLA, or 60 m of 1.75 mm filament, printed solid. With less infill it takes less."
// In ounces and feet when the page shows inches. Null when that piece could not be measured.
export function weightSaid(asked, part, masses, unit) {
  const { name, filament } = asked;
  const { volume, bought, nothing } = printedIn(asked, part, masses);
  if (volume === null) return nothing ? `Nothing in it is printed, so ${filament ? 'it takes no filament' : 'there is no weight to work out'}.` : null;
  const grams = volume * PLA;
  const metres = volume / FILAMENT_AREA / 1000;
  const [amount, shown, long, far] = unit === 'in' ? [grams / GRAMS_PER_OUNCE, 'oz', metres / 0.3048, 'ft'] : [grams, 'g', metres, 'm'];
  const start = name === null ? asStart(aboutSo(amount)) : `The ${name} ${filament ? 'takes' : 'is'} ${aboutSo(amount)}`;
  if (filament) return `${start} ${shown} of PLA, or ${shortAmount(long)} ${far} of 1.75 mm filament, printed solid. With less infill it takes less.${bought ? ` The ${bought} are not counted.` : ''}`;
  return `${start} ${shown}, printed solid in PLA.${bought ? ` The ${bought} come on top.` : ''}`;
}

// The answer to volumeAsked(), from the same `masses`: "About 10 cubic centimetres of material."
// In cubic inches when `unit` is 'in'. Null when that piece could not be measured.
export function volumeSaid(asked, part, masses, unit) {
  const { volume, bought, nothing } = printedIn(asked, part, masses);
  if (volume === null) return nothing ? 'Nothing in it is printed, so there is no volume to work out.' : null;
  const about = unit === 'in' ? `${aboutSo(volume / MM.in ** 3)} cubic inches` : `${aboutSo(volume / MM.cm ** 3)} cubic centimetres`;
  return `${asked.name === null ? asStart(about) : `The ${asked.name} is ${about}`} of material.${bought ? ` The ${bought} are not counted.` : ''}`;
}

// Whether a sentence is about what the part is called: "call it a bracket", but not "vertically".
export const asksForName = (text) => /\b(re|file)?nam(e|ing)|\bcall/i.test(text);

const NAME_LEAD = /^(?:(?:okay|ok|um|uh|now|please|so|no|oh|wait|actually|hey|can you|could you|let['’]s)[\s,.!]+)+/i;
const NAME_TAIL = /(?:[\s,.!?]+(?:please|now|for me|again|instead)(?=[\s,.!?]*$))*[\s,.!?]*$/i;
const NAMES_PART = /^(?:rename (?:it|this|the part) to|name (?:it|the part)|call the part|change the name to) (\S+(?: \S+){0,5})$/i;
// "Name it after my dog", "rename it to something shorter", "call the part on the left lid", "name it a bracket": no name as such.
const NO_NAME = /^(?:an?|the|um|uh|to|as|like|after|for|on|in|at|of|from|with|by|under|above|behind|beside|it|that|this|these|those|you|we|i|what\S*|which|who|how|some\S*|any\S*|properly|correctly|differently|better)(?: |$)|\bnames?$/i;
const NAME_GOES_ON = /[,.;:!?](?!\d)|\s(?:and|then|but|so|or|because|which|if|when)(?: |$)/i;

// The new name in a whole sentence that only names the part, as it was said: "Phone stand" for "rename it to phone stand".
// Null for anything else, such as "rename the lid to cover", or when the sentence goes on or gives a size.
export const nameGiven = (text) => nameIn(text, NAMES_PART);

const SAVES_AS_NAME = /^save (?:it|this|that|(?:the|this|my) (?:model|part|file)) as (?:my )?(\S+(?: \S+){0,5})$/i;
// "Save it as is", "save this as well", "save it as soon as you can", "save it as two files", "save it as phone stand on my computer".
const NOT_SAVED_AS = /^(?:my|is|well|before|usual|normal|always|planned|shown|(?:one|two|three|separate|single) (?:pieces?|parts?))$|(?:^| )(?:files?|formats?)$| as | (?:to|on) (?:my|the|this) (?:computer|laptop|desktop|mac|pc)$/i;

// The same for a whole sentence that saves the part under a name: "Phone stand" for "save it as phone stand".
// Null when it says a kind of file, also behind the name, as in "save it as phone stand in STL format".
export function nameToSave(text) {
  const name = nameIn(text, SAVES_AS_NAME);
  if (!name || NOT_SAVED_AS.test(name)) return null;
  const words = plainWords(name).split(' ');
  const ends = [`as ${words.join(' ')}`, ...words.map((_, i) => words.slice(i).join(' '))];
  return ends.some((end) => fileAsked(`save it ${end}`) || fileRefused(`save it ${end}`)) ? null : name;
}

const withoutAround = (text) => text.trim().replace(/\s+/g, ' ').replace(NAME_LEAD, '').replace(NAME_TAIL, '');
const mayBeName = (name) => /[\p{L}\p{N}]/u.test(name) && !NO_NAME.test(name) && !NAME_GOES_ON.test(name) && !readSizes(name).sizes.some((size) => size.unit);

function nameIn(text, pattern) {
  const [, name] = pattern.exec(withoutAround(text)) ?? [];
  return name && mayBeName(name) ? name[0].toUpperCase() + name.slice(1) : null;
}

const NAMES_ONE = [
  /^(?:rename|change the name of) (?:(?:the|my) )?(?<old>.+?) (?:to|as) (?:the )?(?<name>\S+(?: \S+){0,3})$/i,
  /^call (?:the|my) (?<old>.+?) the (?<name>\S+(?: \S+){0,3})$/i, // "call the lid done" gives no name
];
// "Call the lid the same as before", "call the lid the other one", "rename the lid to cover the hole".
const NO_PIECE_NAME = /^(?:same|other)\b|\bone$|\s(?:the|it|them)(?: |$)/i;

// A name as it was said, as one for a group: "top_cover" for "Top cover". Null when it has letters or a length that a group can't have.
function groupName(said) {
  const name = said.normalize('NFD').replace(/[\p{M}'’]/gu, '').toLowerCase().replace(/[\s-]+/g, '_');
  return isName(name) ? name : null;
}

// The one group that a name means, hidden or not, or null. The body without a group is none.
function groupCalled(name, part) {
  const said = plain(name);
  const groups = [...new Set(part.features.map((f) => f.group).filter(Boolean))];
  const exact = groups.filter((group) => plain(group) === said);
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const fits = groups.filter((group) => goesBy(group, said) || part.features.every((f) => f.group !== group || isCalled(f, said)));
  const other = [...part.features, ...(part.joints ?? [])].some((v) => v.group !== fits[0] && isCalled(v, said)); // a step "Lid" beside a "top_lid"
  return fits.length === 1 && !other ? fits[0] : null;
}

// Whether a piece other than `group` has just this name. The body without a group goes by "body", and by the name that all its steps have.
function isTaken(name, group, part) {
  const said = plain(name);
  const fixed = part.features.filter((f) => !f.group);
  if (fixed.length && (FIXED_BODY.test(said) || fixed.every((f) => isCalled(f, said)))) return true;
  return [...part.features, ...(part.joints ?? [])].some((v) => v.group && v.group !== group && plain(v.group) === said);
}

// The new name for one piece in a whole sentence such as "rename the lid to cover" or "call the lid the cover": { group, name, taken },
// with `name` as a group has it and `taken` when another piece is called that already.
// Null for anything else, and when the old name does not mean just one group.
export function pieceRenamed(text, part) {
  const { old, name: said } = NAMES_ONE.map((pattern) => pattern.exec(withoutAround(text))?.groups).find(Boolean) ?? {};
  if (!said || !mayBeName(said) || NO_PIECE_NAME.test(said)) return null;
  const group = groupCalled(old, part);
  const name = groupName(said);
  return group && name && plain(name) !== plain(group) ? { group, name, taken: isTaken(name, group, part) } : null;
}

// ---------- display ----------

export function formatSize(value, unit) {
  if (unit === 'in') {
    const n = Math.round(value * 64);
    if (Math.abs(value * 64 - n) < 1e-4 && n % 64) {
      let num = n % 64;
      let den = 64;
      while (num % 2 === 0) {
        num /= 2;
        den /= 2;
      }
      const whole = Math.trunc(n / 64);
      return `${whole ? `${whole} ` : ''}${num}/${den} in`;
    }
    return `${+value.toFixed(3)} in`;
  }
  if (unit === 'deg') return `${+value.toFixed(1)}°`;
  return `${+value.toFixed(2)}${unit ? ` ${unit}` : ''}`;
}

// A size in the unit the person picked, or as it was given when they picked none.
export function shownSize(p, want) {
  if (!want || want === p.unit || !isLength(p)) return { value: p.value, unit: p.unit };
  return { value: +(toBase(p.value, p.unit) / MM[want]).toFixed(4), unit: want };
}

// What a file for printing needs, from the `box` around all that is in it: "It needs 310 × 240 mm on the printer and is 45 mm high."
export function roomSaid([low, high], unit, name = 'It') {
  const [width, depth, height] = high.map((v, k) => inUnit(v - low[k], unit));
  return `${name} needs ${width.replace(/ \w+$/, '')} × ${depth} on the printer and is ${height} high.`;
}

export function inUnit(mm, unit) {
  if (unit === 'in') return formatSize(Math.round((mm / 25.4) * 1000) / 1000, 'in');
  return unit === 'cm' ? formatSize(mm / 10, 'cm') : `${+mm.toFixed(1)} mm`;
}
