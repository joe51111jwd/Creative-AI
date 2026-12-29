// The pieces of a part, such as the base, the arm and a spring, and the few
// pictures that show each one best. Plain logic with no DOM, like model.js.
import { beltBox } from './belt.js';
import { boughtPart, boxAround } from './bought.js';
import { gearAcross, rackHigh, rackLong } from './gear.js';
import { rackSize } from './gear-tooth.js';
import { layOut } from './letters.js';
import { evaluate, paramsUsed, scopeOf } from './model.js';

const MOST_PICTURES = 4;
// A body is large when its broadest face is at least this fraction of the broadest one in the part.
// On the recorded staplers the channel is about 0.3, and pins, ribs and the anvil stay below 0.1.
const LARGE = 0.15;

export const plain = (text) => String(text ?? '').toLowerCase().replace(/[-_\s]+/g, ' ').trim();
const wordsOf = (text) => plain(text).match(/[a-z]{3,}/g) ?? [];
const adds = (f) => !['hole', 'pocket', 'fillet', 'chamfer', 'shell'].includes(f.type) && (f.op ?? 'add') === 'add';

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
    case 'gear': return [gearAcross(s), gearAcross(s)].map(num);
    case 'rack': return rackSize(s).map(num);
    case 'text': return [layOut(s.text, num(s.h), s.case).width, num(s.h)];
    case 'belt': return [0, 1].map((k) => extent(beltBox(s, num).map((p) => p[k])));
    case 'path': return [0, 1].map((k) => extent(pathPoints(s).map((p) => num(p[k]))));
    default: return [num(s.w), num(s.h)];
  }
}

function dimensions(f, num) {
  switch (f.type) {
    case 'extrude': return [...outline(f.shape, num), num(f.depth)];
    case 'loft': {
      const outlines = f.sections.map((s) => outline(s.shape, num));
      const domes = [f.dome?.start, f.dome?.end].reduce((sum, h) => sum + Math.max(num(h ?? 0), 0), 0);
      return [...[0, 1].map((k) => Math.max(...outlines.map((o) => o[k]))), extent(f.sections.map((s) => num(s.h))) + domes];
    }
    case 'revolve': {
      const points = pathPoints(Array.isArray(f.profile) ? { points: f.profile } : f.profile);
      const across = 2 * Math.max(...points.map((p) => Math.abs(num(p[0]))));
      return [across, across, extent(points.map((p) => num(p[1])))];
    }
    case 'tube': return [0, 1, 2].map((k) => extent(f.path.map((p) => num(p[k]))) + num(f.d));
    case 'sweep': { // its wide side mostly lies across the plane the path bends in
      const outlines = f.sections.map((s) => outline(s.shape, num).map(Math.abs));
      const [thin, wide] = [Math.min, Math.max].map((pick) => Math.max(...outlines.map((o) => pick(...o))));
      const [long, side, flat] = [0, 1, 2].map((k) => extent(f.path.map((p) => num(p[k])))).sort((a, b) => b - a);
      return [long + thin, side + thin, flat + wide];
    }
    case 'sheet': return [0, 1, 2].map((k) => extent(f.rows.flat().map((p) => num(p[k]))) + num(f.t));
    case 'flow': return [0, 1, 2].map((k) => extent(f.forms.filter((form) => form.op !== 'cut').flatMap((form) => {
      const along = 'XYZ'[k];
      const half = (form.size ? num(form.size[k]) : form.kind === 'drum' && (form.axis ?? '+Z').endsWith(along) ? num(form.h) : Math.max(...[form.d].flat(2).map(num))) / 2;
      const ends = (form.path ?? [form.at ?? [0, 0, 0]]).flatMap((p) => [num(p[k]) - half, num(p[k]) + half]);
      return [form.mirror].flat().includes(along) ? [...ends, ...ends.map((v) => -v)] : ends;
    })));
    case 'sphere': return (f.size ?? [f.d, f.d, f.d]).map(num);
    case 'gear': return [gearAcross(f), gearAcross(f), f.h].map(num);
    case 'rack': return [rackLong(f), rackHigh(f), f.w].map(num);
    case 'bought': {
      const [low, high] = boxAround(boughtPart(f.part, num(f.len ?? 0)));
      return high.map((v, k) => v - low[k]);
    }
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

// The same for any step. A copy has no size of its own: it is as broad as the broadest step it copies.
function broadest(f, part, scope, met = []) {
  if (!adds(f) || met.includes(f)) return 0;
  if (f.type === 'thread') return 0; // it is part of the neck or rod it winds around
  if (f.type !== 'copy') return breadth(f, scope);
  return Math.max(0, ...part.features.filter((x) => x.group && x.group === f.of).map((x) => broadest(x, part, scope, [...met, f])));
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

// The kept pictures in the order a request takes them: one of each side, open and closed apart, before a
// second of any. `there` is what the pictures already in the request show, as their `seen`. Sure ones come
// first, and a picture nobody has named yet is a side of its own. `views` run from old to new.
export function sidesFirst(views, there = []) {
  const state = (seen) => `${seen.side} ${seen.open ? 'open' : 'closed'}`; // said by name, it is not known to be open
  const doubt = (v) => (v.seen ? (v.seen.sure ? 0 : 1) : 2);
  const count = new Map();
  const next = (key) => count.set(key, (count.get(key) ?? 0) + 1).get(key);
  for (const seen of there) if (seen) next(state(seen));
  return views.toReversed()
    .sort((a, b) => doubt(a) - doubt(b) || (b.sharp ?? 0) - (a.sharp ?? 0))
    .map((v) => ({ v, turn: v.seen ? next(state(v.seen)) : 1 }))
    .sort((a, b) => a.turn - b.turn || doubt(a.v) - doubt(b.v) || views.indexOf(b.v) - views.indexOf(a.v))
    .map(({ v }) => v);
}

const namesOf = (piece) => new Set([piece.group, piece.name, ...piece.steps].filter(Boolean).map(plain));

// Each piece as { id, name, group, steps, sizes, shared, pictures }: the ids of its steps, the names of
// the sizes they use, those of them other pieces use too, and its pictures with the best one first. A group that
// is only a copy of another is left out, as there is nothing of its own to redo.
export function piecesOf(part, views = []) {
  const scope = scopeOf(part);
  const size = new Map(part.features.map((f) => [f, broadest(f, part, scope)]));
  const largest = Math.max(...size.values());
  const groups = Map.groupBy(part.features, (f) => f.group);
  const made = [...groups.values()].filter((steps) => steps.some((f) => f.type !== 'copy')); // a mere copy follows its original
  const pieces = made.flatMap((steps) => split(steps, size, largest)).map(({ body, steps }) => ({
    id: body.id,
    name: body.label || body.id.replaceAll('_', ' '),
    group: body.group,
    steps: steps.map((f) => f.id),
    sizes: [...new Set(steps.flatMap((f) => [...paramsUsed(f, part)]))],
  }));
  return pieces.map((p) => ({
    ...p,
    shared: p.sizes.filter((name) => pieces.some((o) => o !== p && o.sizes.includes(name))),
    pictures: bestPictures(namesOf(p), views),
  }));
}

// ---------- which piece a sentence is about ----------

// Words that don't tell one piece from another. Sides have reminders of their own, see sides.js.
const single = (word) => word.replace(/(?<=[a-z]{2}[^s])s$/, '');
const SAYS_NOTHING = new Set(('part body side piece thing model shape object main whole hole edge corner detail ' +
  'front back rear left right top bottom upper lower inside outside inner outer middle center centre ' +
  'the and for with from this that these those one two three new other').split(' ').map(single));
const singles = (text) => wordsOf(text).map(single);

// The names a sentence uses for pieces, in the order they come: of steps, of groups, and of what was seen in
// the pictures. A name said in full keeps out those said in part, and shorter ones within it: "the spring" is not
// the "pusher spring", nor the other way round.
export function piecesNamed(sentence, part, views = []) {
  const said = singles(sentence);
  const names = [...part.features.flatMap((f) => [f.id, f.label]), ...part.features.map((f) => f.group), ...views.flatMap((v) => v.seen?.pieces ?? [])];
  const found = [...new Set(names.map(plain))].map((name) => {
    const words = singles(name);
    const at = words.filter((w) => !SAYS_NOTHING.has(w) && said.includes(w)).map((w) => said.indexOf(w));
    return { name, words, at: Math.min(...at), unsaid: words.filter((w) => !said.includes(w)).length };
  }).filter((n) => n.at < Infinity);
  const least = Math.min(...found.map((n) => n.unsaid));
  const full = found.filter((n) => n.unsaid === least);
  const within = (n) => full.some((o) => o.words.length > n.words.length && n.words.every((w) => o.words.includes(w)));
  return full.filter((n) => !within(n)).sort((a, b) => a.at - b.at).map((n) => n.name);
}

// The best picture for one of those names as { name, shot, box }, or null when none is known to show it.
// A step that no picture names, such as a pin, is looked for on the piece it belongs to.
export function pictureNamed(name, part, views) {
  const step = part.features.find((f) => [f.id, f.label].some((n) => plain(n) === name)) ?? part.features.find((f) => plain(f.group) === name);
  const piece = step && piecesOf(part, views).find((p) => p.steps.includes(step.id));
  const names = new Set([name, step?.id, step?.label].filter(Boolean).map(plain));
  const best = (own, pictures) => pictures.find((v) => v.seen?.pieces.some((n) => own.has(plain(n))));
  const boxIn = (shot, own) => Object.entries(shot.seen.boxes ?? {}).find(([n]) => own.has(plain(n)))?.[1];
  const shot = best(names, bestPictures(names, views));
  if (shot) return { name, shot, box: boxIn(shot, names) };
  const other = piece && best(namesOf(piece), piece.pictures);
  return other ? { name: plain(piece.name), shot: other, box: boxIn(other, new Set([piece.id, piece.name].map(plain))) } : null;
}
