// Tells when a gear does not fit into the ring with teeth inside that it lies in, worked out from their sizes and places
// alone: no DOM and no kernel. No joint or tie is needed, as a ring mostly stands still.

import { isCone } from './gear.js';
import { MODULE_OFF, OFF, PARALLEL, THIN, dot, fromAxis, mm, short } from './meshing.js';
import { evaluate, scopeOf, standsAt } from './model.js';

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

// What to say in the build report about gears that lie inside a ring but do not fit it, once for all that are equal.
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
  return [...said.values()].map(({ id, text, names }) => ({ id, level: 'warning', text: text(`${names.size > 1 ? 'gears' : 'gear'} ${listed([...names])}`) }));
}
