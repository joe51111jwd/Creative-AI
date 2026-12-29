// Tells when a gear does not fit into the ring with teeth inside that it lies in, worked out from their sizes and places
// alone: no DOM and no kernel. No joint or tie is needed, as a ring mostly stands still. Where a tie turns the two together, its ratio is judged too.

import { isCone } from './gear.js';
import { mechanismOf } from './linkage.js';
import { MODULE_OFF, OFF, PARALLEL, THIN, dot, fromAxis, gearOn, mm, ratioFaults, short } from './meshing.js';
import { evaluate, isFixed, scopeOf, standsAt } from './model.js';

const REACH = 3; // modules short of where they mesh: further in, the tips are more than a module apart

const listed = (names) => names.map((n) => `"${n}"`).join(', ').replace(/, ([^,]*)$/, ' and $1');

// Every place where a gear step stands, with its sizes worked out. None when one of them cannot be: the build report tells.
function gearsAt(f, scope) {
  try {
    const [teeth, module, h] = [f.teeth, f.module, f.h].map((v) => evaluate(v, scope));
    if (!(teeth > 0 && module > 0 && h > 0)) return [];
    return (standsAt(f, scope) ?? []).map(({ mid, dir }) => ({ id: f.id, group: f.group, teeth: Math.round(teeth), module, h, at: mid, dir }));
  } catch {
    return [];
  }
}

const isLevel = (a, b) => Math.abs(dot(a.dir, b.dir)) >= PARALLEL
  && (a.h + b.h) / 2 - Math.abs(dot(a.at, a.dir) - dot(b.at, a.dir)) >= THIN;

// What is wrong between a ring and one planet, each as { id, names, text }, where text() gets the names of all equal planets.
function faultsOf(ring, planet, suns) {
  const { apart, teeth, module } = planet;
  const found = [];
  const near = suns.filter((s) => s.group !== planet.group && isLevel(s, planet));
  const fitting = (sun) => sun.teeth + 2 * teeth;
  const sun = near.find((s) => fitting(s) === ring.teeth) ?? near[0];
  // With a sun the ring follows from the other two, so the planets are held to the ring that fits.
  const right = sun ? fitting(sun) : ring.teeth;
  if (right !== ring.teeth) {
    found.push({ id: ring.id, text: (names) => `ring gear "${ring.id}" has ${ring.teeth} teeth but needs ${right} to fit sun gear "${sun.id}" of ${sun.teeth} teeth and ${names} of ${teeth}` });
  }
  if (Math.abs(ring.module - module) > MODULE_OFF * Math.max(ring.module, module)) {
    const fits = right > teeth ? `, which is ${short((2 * apart) / (right - teeth))} for axes ${mm(apart)} apart` : '';
    found.push({ id: planet.id, text: (names) => `${names} and ring gear "${ring.id}" have modules ${short(module)} and ${short(ring.module)} but only mesh with the same one${fits}` });
  } else {
    const reach = (ring.module * (right - teeth)) / 2;
    if (reach > 0 && Math.abs(apart - reach) > OFF * ring.module) {
      found.push({ id: planet.id, text: (names) => `${names}: ${mm(apart)} from the axis of ring gear "${ring.id}" but the teeth mesh at ${mm(reach)}` });
    }
  }
  return found;
}

// What is wrong with the ratio of a tie between a joint that turns a ring and one that turns a gear lying in it.
function tieFaults(tie, part, scope) {
  const pair = tie.joints.map((id) => part.joints?.find((j) => j.id === id));
  if (tie.ratio === undefined || pair.some((j) => !j || isFixed(j) || j.type === 'slide') || pair[0].group === pair[1].group) return [];
  const { joints, ties: [{ ratio }] } = mechanismOf({ ...part, joints: pair, ties: [tie] });
  const rings = joints.map((j) => gearOn(j, part, scope, true));
  const gears = joints.map((j, i) => rings[i] ?? gearOn(j, part, scope));
  const ring = rings.find(Boolean);
  const inner = gears.find((g) => g !== ring);
  if (!ring || !inner || rings.every(Boolean)) return [];

  const module = Math.max(ring.module, inner.module);
  const apart = fromAxis(inner.mid, { at: ring.mid, dir: ring.dir });
  const [outer, own] = [ring, inner].map((g) => (g.module * g.teeth) / 2);
  // On one axis, or so far in that the teeth are clear of each other, they are joined by way of others.
  if (!isLevel({ ...ring, at: ring.mid }, { ...inner, at: inner.mid }) || apart >= outer || apart <= OFF * module || apart < outer - own - REACH * module) return [];
  return ratioFaults(tie, ratio, Math.sign(dot(joints[0].dir, joints[1].dir)), gears, part, pair)
    .map((text) => ({ id: tie.joints[0], level: 'warning', text }));
}

function tieProblems(part, scope) {
  return (part.ties ?? []).filter((t) => t.joints?.length === 2).flatMap((tie) => {
    try {
      return tieFaults(tie, part, scope);
    } catch {
      return []; // a size that cannot be worked out: linkageProblems() or the kernel tells
    }
  });
}

// What to say in the build report about gears that lie inside a ring but do not fit it, once for all that are equal,
// and about ties that turn a ring and a gear in it at the wrong ratio.
export function ringProblems(part) {
  const gears = part.features.filter((f) => f.type === 'gear' && !f.off && (f.op ?? 'add') === 'add');
  if (!gears.some((f) => f.inside)) return [];
  const scope = scopeOf(part);
  const outer = gears.filter((f) => !f.inside && !isCone(f)).flatMap((f) => gearsAt(f, scope));
  const said = new Map(); // by the text without names
  for (const ring of gears.filter((f) => f.inside).flatMap((f) => gearsAt(f, scope))) {
    const within = outer
      .filter((g) => g.group !== ring.group && isLevel(ring, g))
      .map((g) => ({ ...g, apart: fromAxis(g.at, ring) }))
      .filter((g) => g.apart < (ring.module * ring.teeth) / 2);
    const isSun = (g) => g.apart <= OFF * ring.module;
    const suns = within.filter(isSun);
    for (const planet of within.filter((g) => !isSun(g))) {
      for (const { id, text } of faultsOf(ring, planet, suns)) {
        const key = text('');
        if (!said.has(key)) said.set(key, { id, text, names: new Set() });
        said.get(key).names.add(planet.id);
      }
    }
  }
  const misfits = [...said.values()].map(({ id, text, names }) => ({ id, level: 'warning', text: text(`${names.size > 1 ? 'gears' : 'gear'} ${listed([...names])}`) }));
  return [...misfits, ...tieProblems(part, scope)];
}
