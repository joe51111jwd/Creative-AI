// Tells when a gear and the rack that a tie moves with it do not fit, worked out from their sizes alone: no DOM and no kernel.

import { mechanismOf } from './linkage.js';
import { MODULE_OFF, OFF, PARALLEL, RATIO_OFF, THIN, carriedAlike, dot, gearOn, isToothed, minus, mm, onlyStep, outlinesIn, short } from './meshing.js';
import { evaluate, isFixed, jointAxis, scopeOf, spin, standsAt } from './model.js';

const REACH = 3; // modules past where they mesh: further off, the tips are more than a module apart

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const isAlong = (a, b) => Math.abs(dot(a, b)) >= PARALLEL;

// The two directions that an outline is drawn in, for each axis of its step.
const DRAWN_IN = { X: ['+Y', '+Z'], Y: ['+X', '+Z'], Z: ['+X', '+Y'] };

// The one rack in a group, or null: `at` is a point of its pitch line, `along` the way that runs, `face` where its teeth
// point, `mid` its middle across and `wide` how wide it is there.
function rackIn(group, part, scope) {
  const f = onlyStep(part, group, 'rack');
  if (!f) return null;
  const num = (v) => evaluate(v, scope);
  const { shape } = f;
  const drawn = f.type !== 'rack';
  if (drawn && (f.type !== 'extrude' || shape?.kind !== 'rack' || outlinesIn(f, 'rack').length > 1 || shape.band || f.within || f.wrap)) return null;
  const places = standsAt(f, scope);
  if (places?.length !== 1) return null;

  const spot = (Array.isArray(f.at?.[0]) ? f.at[0] : f.at ?? [0, 0, 0]).map(num);
  let [at, along, face] = [spot, f.axis ?? '+Z', f.face];
  if (drawn) {
    const [u, v] = DRAWN_IN[(f.axis ?? '+Z').slice(-1).toUpperCase()].map((name) => jointAxis(name));
    const angle = (num(shape.angle ?? 0) * Math.PI) / 180;
    const [across, up] = (shape.c ?? [0, 0]).map(num);
    at = plus(plus(spot, u, across), v, up);
    along = plus(u.map((x) => x * Math.cos(angle)), v, Math.sin(angle));
    face = plus(v.map((x) => x * Math.cos(angle)), u, -Math.sin(angle));
  } else [along, face] = [along, face].map((name) => jointAxis(name));
  if (f.rot) {
    const about = f.rot.about?.map(num) ?? spot;
    const turned = (v) => spin(v, jointAxis(f.rot.axis), num(f.rot.deg));
    [at, along, face] = [plus(about, turned(minus(at, about))), turned(along), turned(face)];
  }
  const module = num((drawn ? shape : f).module);
  if (!(module > 0) || Math.abs(dot(along, face)) > THIN) return null; // the build report tells
  return { module, at, along, face, mid: places[0].mid, wide: Math.abs(num(drawn ? f.depth : f.w)) };
}

function faultsOf(tie, part, scope) {
  const pair = tie.joints.map((id) => part.joints?.find((j) => j.id === id));
  if (tie.ratio === undefined || pair.some((j) => !j || isFixed(j)) || pair.filter((j) => j.type === 'slide').length !== 1) return [];
  if (pair[0].group === pair[1].group || !carriedAlike(part, pair)) return [];
  const { joints, ties: [{ ratio }] } = mechanismOf({ ...part, joints: pair, ties: [tie] });
  const slide = joints.find((j) => j.type === 'slide');
  const hinge = joints.find((j) => j !== slide);
  const gear = gearOn(hinge, part, scope);
  const rack = gear && rackIn(slide.group, part, scope);
  if (!rack || !isAlong(hinge.dir, cross(rack.along, rack.face)) || !isAlong(slide.dir, rack.along)) return [];

  const apart = dot(minus(hinge.at, rack.at), rack.face); // less than 0 when the teeth point away from the gear
  // With different modules, the right one is what the gear stands at the right distance for.
  const missedBy = (module) => Math.abs(Math.abs(apart) - (module * gear.teeth) / 2);
  const module = missedBy(rack.module) < missedBy(gear.module) ? rack.module : gear.module;
  const right = (module * gear.teeth) / 2;

  const beside = Math.abs(dot(minus(gear.mid, rack.mid), hinge.dir)) > (gear.h + rack.wide) / 2 - THIN;
  const away = beside || Math.abs(apart - right) > REACH * module;
  if (away && part.features.some((f) => !f.off && f.group !== gear.name && isToothed(f, 'gear'))) return []; // it may push the rack by way of another gear

  const both = `gear "${gear.name}" and rack "${slide.group}"`;
  const found = [];
  if (Math.abs(gear.module - rack.module) > MODULE_OFF * Math.max(gear.module, rack.module)) {
    found.push(`${both} have modules ${short(gear.module)} and ${short(rack.module)} but only mesh with the same one, which is ${short(module)} for a gear whose axis is ${mm(Math.abs(apart))} from the rack's pitch line`);
  }
  if (apart < -OFF * module) {
    found.push(`the teeth of rack "${slide.group}" point away from gear "${gear.name}": they have to point to it, with the rack's pitch line ${mm(right)} from the gear's axis`);
  } else if (Math.abs(apart - right) > OFF * module) {
    found.push(`the axis of gear "${gear.name}" is ${mm(Math.abs(apart))} from the pitch line of rack "${slide.group}" but they mesh at ${mm(right)}`);
  }

  // The rack goes the way the rim of the gear goes on the side where the rack lies.
  const side = rack.face.map((v) => (apart < -OFF * module ? v : -v));
  const pushed = (Math.sign(dot(cross(hinge.dir, side), slide.dir)) * Math.PI * module * gear.teeth) / 360;
  const [turns, unit] = joints[0] === hinge ? [pushed, 'mm per degree'] : [1 / pushed, 'degrees per mm'];
  if (Math.abs(ratio - turns) > RATIO_OFF * Math.abs(turns)) {
    found.push(`${both} are tied by "${tie.id}" with a ratio of ${short(ratio)} but ${gear.teeth} teeth of module ${short(module)} need ${short(turns)} ${unit}`);
  }
  return found.map((text) => ({ id: tie.joints[0], level: 'warning', text }));
}

// What to say in the build report about a gear and a rack that are tied but whose sizes, places or ratio do not fit each other.
export function rackProblems(part) {
  const ties = part.ties?.filter((t) => t.joints?.length === 2) ?? [];
  if (!ties.length) return [];
  const scope = scopeOf(part);
  return ties.flatMap((tie) => {
    try {
      return faultsOf(tie, part, scope);
    } catch {
      return []; // a size that cannot be worked out: linkageProblems() or the kernel tells
    }
  });
}
