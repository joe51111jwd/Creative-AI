// The pieces of a part, such as the base, the arm and a spring, and the few
// pictures that show each one best. Plain logic with no DOM, like model.js.
import { evaluate, paramsUsed, scopeOf } from './model.js';

const MOST_PICTURES = 4;
// A body is large when its broadest face is at least this fraction of the broadest one in the part.
// On the recorded staplers the channel is about 0.3, and pins, ribs and the anvil stay below 0.1.
const LARGE = 0.15;

export const plain = (text) => String(text ?? '').toLowerCase().replace(/[-_\s]+/g, ' ').trim();
const wordsOf = (text) => plain(text).match(/[a-z]{3,}/g) ?? [];
const adds = (f) => !['hole', 'fillet', 'chamfer', 'shell'].includes(f.type) && (f.op ?? 'add') === 'add';

// ---------- how large a step is ----------

const extent = (list) => Math.max(...list) - Math.min(...list);

// The points a path goes through. Its start may be left out, or be the first of the list.
function pathPoints(s) {
  const list = (s.to ?? s.points).flatMap((seg) => (Array.isArray(seg) ? [seg] : (seg.curve ?? [seg.line ?? seg.arc, seg.via].filter(Boolean))));
  return s.start ? [s.start, ...list] : list;
}

// Width and height of an outline, not counting how it is turned.
function outline(s, num) {
  switch (s.kind) {
    case 'circle': return [num(s.d), num(s.d)];
    case 'slot': return [num(s.len), num(s.w)];
    case 'polygon': return [num(s.af ?? s.d), num(s.af ?? s.d)];
    case 'path': return [0, 1].map((k) => extent(pathPoints(s).map((p) => num(p[k]))));
    default: return [num(s.w), num(s.h)];
  }
}

function dimensions(f, num) {
  switch (f.type) {
    case 'extrude': return [...outline(f.shape, num), num(f.depth)];
    case 'loft': {
      const outlines = f.sections.map((s) => outline(s.shape, num));
      return [...[0, 1].map((k) => Math.max(...outlines.map((o) => o[k]))), extent(f.sections.map((s) => num(s.h)))];
    }
    case 'revolve': {
      const points = pathPoints(Array.isArray(f.profile) ? { points: f.profile } : f.profile);
      const across = 2 * Math.max(...points.map((p) => Math.abs(num(p[0]))));
      return [across, across, extent(points.map((p) => num(p[1])))];
    }
    case 'tube': return [0, 1, 2].map((k) => extent(f.path.map((p) => num(p[k]))) + num(f.d));
    case 'sphere': return [num(f.d), num(f.d), num(f.d)];
    default: { // cylinder and spring
      const across = Math.max(num(f.d), num(f.d2 ?? 0));
      return [across, across, num(f.h ?? f.depth)];
    }
  }
}

// The broadest face of the box around one copy of a step, so that a thin plate
// counts as large and a long rod does not. 0 for a step the kernel can't build either.
function breadth(f, scope) {
  try {
    const [a, b] = dimensions(f, (v) => evaluate(v, scope)).map(Math.abs).sort((x, y) => y - x);
    return a * b || 0;
  } catch {
    return 0;
  }
}

// ---------- which steps go together ----------

// The bodies whose id shares the most words with this text: "mag_marks" is of the "magazine".
function namedIn(text, bodies) {
  const words = new Set(wordsOf(text));
  const shared = bodies.map((b) => [...words].filter((w) => wordsOf(b.id).some((x) => x.startsWith(w) || w.startsWith(x))).length);
  const most = Math.max(...shared);
  return most ? bodies.filter((_, i) => shared[i] === most) : [];
}

// The steps of one group, as lists that each hold one main body. A spring is always a
// piece of its own, and gets no other steps than those that name it.
function split(steps, size, largest) {
  const solid = steps.filter((f) => adds(f) && f.type !== 'spring');
  const main = solid.reduce((a, b) => (a && size.get(a) >= size.get(b) ? a : b), null);
  const bodies = steps.filter((f) => f === main || (adds(f) && (f.type === 'spring' || size.get(f) >= LARGE * largest)));
  if (!bodies.length) return [{ body: steps[0], steps }];
  const lists = new Map(bodies.map((b) => [b, []]));
  const before = (list, f) => list.findLast((b) => steps.indexOf(b) < steps.indexOf(f)) ?? list[0];
  for (const f of steps) {
    const named = [f.id, f.label].map((text) => namedIn(text, bodies)).find((list) => list.length);
    const others = bodies.filter((b) => b.type !== 'spring');
    lists.get(lists.has(f) ? f : before(named ?? (others.length ? others : bodies), f)).push(f);
  }
  return [...lists].map(([body, list]) => ({ body, steps: list }));
}

// ---------- which pictures show a piece ----------

// `views` run from old to new. Pictures that name the piece keep the others out.
function bestPictures(names, views) {
  const left = views.toReversed();
  const own = left.filter((v) => v.seen?.pieces.some((name) => names.has(plain(name))));
  const sides = new Set();
  const isNew = (v) => !v.seen || !sides.has(v.seen.side);
  const chosen = [];
  while (chosen.length < MOST_PICTURES) {
    const rest = (own.length ? own : left).filter((v) => !chosen.includes(v));
    const sure = rest.filter((v) => v.seen?.sure);
    const next = own.length ? (sure.find(isNew) ?? sure[0] ?? rest.find(isNew) ?? rest[0]) : rest.find(isNew);
    if (!next) break;
    chosen.push(next);
    if (next.seen) sides.add(next.seen.side);
  }
  return chosen;
}

// Each piece as { id, name, group, steps, sizes, shared, pictures }: the ids of its steps, the names of
// the sizes they use, those of them other pieces use too, and its pictures with the best one first.
export function piecesOf(part, views = []) {
  const scope = scopeOf(part);
  const size = new Map(part.features.map((f) => [f, adds(f) ? breadth(f, scope) : 0]));
  const largest = Math.max(...size.values());
  const groups = Map.groupBy(part.features, (f) => f.group);
  const pieces = [...groups.values()].flatMap((steps) => split(steps, size, largest)).map(({ body, steps }) => ({
    id: body.id,
    name: body.label || body.id.replaceAll('_', ' '),
    group: body.group,
    steps: steps.map((f) => f.id),
    sizes: [...new Set(steps.flatMap((f) => [...paramsUsed(f, part)]))],
  }));
  return pieces.map((p) => ({
    ...p,
    shared: p.sizes.filter((name) => pieces.some((o) => o !== p && o.sizes.includes(name))),
    pictures: bestPictures(new Set([p.group, p.name, ...p.steps].filter(Boolean).map(plain)), views),
  }));
}
