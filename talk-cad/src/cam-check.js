// Tells when the roller of a follower does not rest on the cam that moves it, worked out from the sizes alone: no DOM and no kernel.

import { camDrive, camOutline } from './cam.js';
import { PARALLEL, THIN, carriedAlike, dot, minus, mm } from './meshing.js';
import { evaluate, scopeOf, standsAt } from './model.js';

const OFF = 0.1; // mm that the roller may be from its place
const SAME = 0.01; // mm between two diameters that are meant to be the same

// The diameter and length of a step that adds a round disc or bar, or null for any other.
function roundOf(f) {
  if ((f.op ?? 'add') !== 'add') return null;
  if (f.type === 'cylinder') return (f.d2 ?? f.d) === f.d ? { d: f.d, h: f.h ?? f.depth } : null;
  const { shape } = f;
  if (f.type !== 'extrude' || shape?.kind !== 'circle' || shape.also || shape.band || f.within || f.wrap) return null;
  return { d: shape.d, h: f.depth };
}

// The one roller `across` in diameter in a group, with its axis along `dir`, as { mid, h }. Null when there is none or
// when several could be it.
function rollerIn(group, across, dir, part, scope) {
  const steps = part.features.filter((f) => !f.off);
  const rollersOf = (name) => steps.filter((f) => f.group === name).flatMap((f) => {
    const round = roundOf(f);
    if (!round || Math.abs(evaluate(round.d, scope) - across) > SAME) return [];
    const h = evaluate(round.h, scope);
    const places = standsAt({ ...f, ...(f.type === 'cylinder' && { h }) }, scope) ?? [];
    return places.filter((one) => Math.abs(dot(one.dir, dir)) >= PARALLEL).map(({ mid }) => ({ mid, h: Math.abs(h) }));
  });
  if (steps.some((f) => f.group === group && f.type === 'copy' && rollersOf(f.of).length)) return null;
  const [roller, ...more] = rollersOf(group);
  return roller && !more.length ? roller : null;
}

function faultsOf(f, part, scope) {
  const { table, at, dir, out } = camDrive(f, part);
  const pair = part.ties.find((t) => t.id === f.tie).joints.map((id) => part.joints.find((j) => j.id === id));
  if (!carriedAlike(part, pair)) return [];
  const [, slide] = pair;
  const [asked, h, across] = [f.d, f.h, f.roller].map((v) => evaluate(v, scope));
  const places = standsAt(f, scope);
  const roller = rollerIn(slide.group, across, dir, part, scope);
  if (!roller || !(h > 0) || places?.length !== 1 || Math.abs(dot(places[0].dir, dir)) < PARALLEL) return [];

  const { d } = camOutline({ table, d: asked, roller: across });
  const right = (d + across) / 2;
  const low = Math.min(...table.map(([, height]) => height));
  // The part is modelled with every joint at 0, and there the follower is this much above its lowest place.
  const place = at.map((v, k) => v + out[k] * (right - low));
  const way = minus(place, roller.mid);
  const along = dot(way, dir);
  const off = way.map((v, k) => v - along * dir[k]);
  const beside = dot(minus(places[0].mid, roller.mid), dir);

  const moved = (by) => `move "${slide.group}" by [${by.map((v) => +v.toFixed(2) || 0).join(', ')}]`;
  const found = [];
  const missed = Math.hypot(...off);
  if (missed > OFF) {
    found.push(`the roller of "${slide.group}" is ${mm(missed)} from where it rests on the cam: with the follower at its lowest place the middle of the roller has to be ${mm(right)} from the cam's axis, on the side that joint "${slide.id}" slides to, so ${moved(off)}`);
  }
  if (Math.abs(beside) > (h + roller.h) / 2 - THIN) {
    found.push(`the roller of "${slide.group}" lies beside the cam, ${mm(Math.abs(beside))} along its axis from the middle of the cam, so they never touch: ${moved(dir.map((v) => v * beside))}`);
  }
  return found.map((text) => ({ id: f.id, level: 'warning', text }));
}

// What to say in the build report about a cam and a follower whose roller does not rest on it.
export function camProblems(part) {
  const cams = part.features?.filter((f) => f.type === 'cam' && !f.off) ?? [];
  if (!cams.length) return [];
  const scope = scopeOf(part);
  return cams.flatMap((f) => {
    try {
      return faultsOf(f, part, scope);
    } catch {
      return []; // a cam that cannot be made or a size that cannot be worked out: the kernel tells
    }
  });
}
