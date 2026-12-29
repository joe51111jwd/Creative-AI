// Tells when a linear bearing or a rail carriage runs off the end of its rod or rail on the way of its slide, worked out from
// sizes and places alone: no DOM and no kernel.

import { chainOf, wayOf } from './linkage.js';
import { PARALLEL, dot, fromAxis, minus } from './meshing.js';
import { isBought, jointAxis, scopeOf, standsAt } from './model.js';
import { partOf } from './shaft-check.js';

const OFF = 0.5; // mm that a bearing may lie beside the line of its rod, or two rods from end to end
const HAIR = 0.1; // mm that may stick out

// What runs on what. A rail and its carriage lie along the first sketch direction, and have to face the same way.
const PAIRS = [
  { runner: /^bearing LM/, guide: /^rod /, name: 'linear bearing' },
  { runner: /^carriage /, guide: /^linear rail /, name: 'carriage', flat: true },
];

const up = (v) => Math.ceil(v * 10 - 1e-6) / 10;
const down = (v) => Math.floor(v * 10 + 1e-6) / 10;

// Each copy of a bought part that lies along `dir`, as { f, at, face, long, span, turned }: `span` is from where to where it runs
// along `dir`, and `turned` tells that it starts at the far end of that.
function lyingAlong(dir, f, flat, scope) {
  try {
    const [{ box, to }] = partOf(f, scope).solids;
    const long = box ? box[1][0] : to;
    const spot = (c) => standsAt({ ...f, type: 'extrude', axis: f.axis ?? '+Z', depth: 0, shape: { kind: 'circle', d: 1, c } }, scope) ?? [];
    const beside = spot([1, 0]);
    return spot([0, 0]).flatMap(({ mid: at, dir: face }, i) => {
      const way = dot(flat ? minus(beside[i].mid, at) : face, dir);
      if (Math.abs(way) < PARALLEL) return [];
      const start = dot(at, dir);
      const end = start + Math.sign(way) * long;
      return [{ f, at, face, long, span: [Math.min(start, end), Math.max(start, end)], turned: way < 0 }];
    });
  } catch {
    return []; // a size cannot be worked out: the build report tells
  }
}

// The rods or rails that a bearing runs on, with those that go on from end to end as one: { low, high, guides }, or undefined.
function runUnder(runner, guides, dir, flat, [min, max]) {
  const runs = [];
  const inLine = guides.filter((g) => fromAxis(runner.at, { at: g.at, dir }) <= OFF && (!flat || dot(g.face, runner.face) >= PARALLEL));
  for (const g of inLine.toSorted((a, b) => a.span[0] - b.span[0])) {
    const last = runs.at(-1);
    if (last && g.span[0] <= last.high + OFF) {
      last.high = Math.max(last.high, g.span[1]);
      last.guides.push(g);
    } else runs.push({ low: g.span[0], high: g.span[1], guides: [g] });
  }
  const [from, to] = runner.span;
  const apart = ({ low, high }) => Math.max(low - to, from - high); // less than 0 where they lie over each other
  return runs.filter(({ low, high }) => from + min < high && to + max > low).sort((a, b) => apart(a) - apart(b))[0];
}

function endOf(dir, side) {
  const k = dir.reduce((most, v, n) => (Math.abs(v) > Math.abs(dir[most]) ? n : most), 0);
  return `${side * dir[k] > 0 ? '+' : '-'}${'XYZ'[k]} end`;
}

function faultsOf(joint, steps, part, scope) {
  const limits = [joint.min, joint.max];
  if (!limits.every(Number.isFinite)) return [];
  const dir = jointAxis(joint.axis, scope);
  const carriers = ({ group }) => chainOf(part.joints, group).map(({ id }) => id);
  const under = carriers(joint).slice(1).join();
  const pairs = PAIRS.flatMap(({ runner: isRunner, guide: isGuide, name, flat }) => {
    const find = (is, isIn) => steps.filter((f) => is.test(f.part) && isIn(carriers(f))).flatMap((f) => lyingAlong(dir, f, flat, scope));
    const runners = find(isRunner, ([first]) => first === joint.id);
    const guides = runners.length ? find(isGuide, (ids) => ids.join() === under) : [];
    return runners.flatMap((runner) => {
      const run = runUnder(runner, guides, dir, flat, limits);
      return run ? [{ name, runner, run, fit: [run.low - runner.span[0], run.high - runner.span[1]] }] : [];
    });
  });
  // How far it sticks out at the lower and at the upper end of the way.
  const pastAt = ([min, max], { fit }) => [fit[0] - min, max - fit[1]];
  const isOff = (past) => past > HAIR;
  if (!pairs.some((pair) => pastAt(limits, pair).some(isOff))) return [];

  const way = wayOf(part, joint.id);
  const worst = new Map(); // for each rod or rail, what sticks out furthest at each of its ends
  for (const pair of pairs) {
    pastAt(way, pair).forEach((past, i) => {
      if (!isOff(past)) return;
      const { low, high, guides } = pair.run;
      const guide = guides.find(({ span }) => span[i] === (i ? high : low));
      const ends = worst.get(guide.f) ?? [];
      if (!(ends[i]?.past >= past)) ends[i] = { past, guide, ...pair };
      worst.set(guide.f, ends);
    });
  }

  // The limits with which all of them stay on, unless one sticks out as modelled already.
  const fit = [Math.max(...pairs.map((p) => p.fit[0])), Math.min(...pairs.map((p) => p.fit[1]))];
  const stops = [isOff(fit[0] - way[0]) ? up(fit[0]) || 0 : way[0], isOff(way[1] - fit[1]) ? down(fit[1]) || 0 : way[1]];
  const canStop = fit[0] <= HAIR && fit[1] >= -HAIR && stops[0] < stops[1];

  return [...worst].map(([f, ends]) => {
    const off = [0, 1].filter((i) => ends[i]);
    const told = off.map((i) => `${ends[i].name} "${ends[i].runner.f.id}" ${up(ends[i].past)} mm off the ${endOf(dir, i ? 1 : -1)} of "${f.id}" at ${+way[i].toFixed(1)} mm, the ${i ? 'upper' : 'lower'} end of its way`);
    const { long, turned } = ends[off[0]].guide;
    const atStart = ends[turned ? 1 : 0]; // it grows away from its "at", so that has to move out for more at that end
    const length = `make "${f.id}" longer at ${off.length > 1 ? 'both ends' : 'that end'}, with "len":${up(off.reduce((sum, i) => sum + ends[i].past, long))} in all${atStart ? ` and its "at" ${up(atStart.past)} mm further out toward the ${endOf(dir, turned ? 1 : -1)}` : ''}`;
    const limit = off.map((i) => `"${i ? 'max' : 'min'}":${stops[i]}`).join(' and ');
    return { id: joint.id, level: 'warning', text: `joint "${joint.id}" runs the ${told.join(' and the ')}: ${length}${canStop ? `, or send ${limit} for the joint` : ''}` };
  });
}

// What to say in the build report about slides that take a bought linear bearing or carriage past the end of the bought rod or rail
// it runs on, once for each rod or rail.
export function railProblems(part) {
  const slides = part.joints?.filter((j) => j.type === 'slide') ?? [];
  const steps = part.features.filter((f) => !f.off && isBought(f));
  if (!slides.length || !steps.some((f) => PAIRS.some(({ runner }) => runner.test(f.part)))) return [];
  const scope = scopeOf(part);
  return slides.flatMap((joint) => {
    try {
      return faultsOf(joint, steps, part, scope);
    } catch {
      return []; // a size that cannot be worked out: linkageProblems() or the kernel tells
    }
  });
}
