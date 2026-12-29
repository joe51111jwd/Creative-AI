// Tells when a gear and the rack that a tie moves with it do not fit, or when the gear runs off the end of the rack, worked out from their sizes alone: no DOM and no kernel.

import { rackAside } from './gear-tooth.js';
import { chainOf, mechanismOf, wayOf } from './linkage.js';
import { MODULE_OFF, OFF, PARALLEL, RATIO_OFF, THIN, carriedAlike, dot, gearOn, isToothed, minus, mm, onlyStep, outlinesIn, short } from './meshing.js';
import { evaluate, isFixed, jointAxis, scopeOf, spin, standsAt } from './model.js';

const REACH = 3; // modules past where they mesh: further off, the tips are more than a module apart

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const isAlong = (a, b) => Math.abs(dot(a, b)) >= PARALLEL;

// The two directions that an outline is drawn in, for each axis of its step.
const DRAWN_IN = { X: ['+Y', '+Z'], Y: ['+X', '+Z'], Z: ['+X', '+Y'] };

// The one rack in a group, or null: `at` is a point of its pitch line, `along` the way that runs, `face` where its teeth
// point, `mid` its middle across and `wide` how wide it is there. `aside` tells how far past `at` the middle of so many teeth is.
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
  const teeth = Math.round(num((drawn ? shape : f).teeth));
  const aside = (count) => (drawn ? rackAside(count) * module : 0);
  return { name: group, module, teeth, aside, at, along, face, mid: places[0].mid, wide: Math.abs(num(drawn ? f.depth : f.w)) };
}

const isBeside = (gear, rack, hinge) => Math.abs(dot(minus(gear.mid, rack.mid), hinge.dir)) > (gear.h + rack.wide) / 2 - THIN;

// The end of a rack that lies the way `v`, in words.
function endAt(v) {
  const k = v.findIndex((x) => Math.abs(x) >= PARALLEL);
  return k < 0 ? `end toward [${v.map((x) => +x.toFixed(2) || 0).join(', ')}]` : `${v[k] < 0 ? '-' : '+'}${'XYZ'[k]} end`;
}

// What to say when the gear touches the rack past the end of its teeth, half a gap after the last one, somewhere on the way
// of the slide. `goes` is 1 when the slide moves the gear and -1 when it moves the rack.
function runsOff({ gear, rack, hinge, slide, goes }, part) {
  if (![hinge, slide].every((j) => Number.isFinite(j.min) && Number.isFinite(j.max))) return [];
  const step = Math.PI * rack.module;
  const long = rack.teeth * step;
  const touches = dot(minus(hinge.at, rack.at), rack.along) - rack.aside(rack.teeth); // from the middle of the teeth, with the slide at 0
  const way = goes * Math.sign(dot(slide.dir, rack.along));
  const endsFor = (limits) => limits.map((value) => {
    const spot = touches + way * value;
    return { value, toward: Math.sign(spot), past: Math.abs(spot) - long / 2 };
  });
  const isOff = ({ past }) => past > OFF * rack.module;
  if (!endsFor([slide.min, slide.max]).some(isOff)) return [];
  const ends = endsFor(wayOf(part, slide.id));
  // Both limits may lie past the same end: the further one tells.
  const off = [-1, 1].flatMap((toward) => ends.filter((e) => e.toward === toward && isOff(e)).sort((a, b) => b.past - a.past).slice(0, 1));
  if (!off.length) return [];

  // In whole teeth, so that those of the gear still meet the gaps.
  const more = off.map((e) => ({ toward: e.toward, count: Math.ceil(e.past / step - 1e-6) }));
  const spots = ends.map(({ value }) => touches + way * value);
  const moved = more[0].toward * more[0].count * step;
  const isEnough = spots.every((spot) => Math.abs(spot - moved) <= long / 2 + OFF * rack.module);
  const by = (far) => `[${rack.along.map((v) => +(v * far).toFixed(2) || 0).join(', ')}]`;
  const told = off.map((e) => `${mm(e.past)} off the ${endAt(rack.along.map((v) => v * e.toward))} of the teeth of ${rack.name ? `rack "${rack.name}"` : 'the rack'} with "${slide.id}" at ${short(e.value)}`);
  let cure = `the rack is long enough, so move it by ${by(moved)}`;
  if (!isEnough) {
    const teeth = rack.teeth + more.reduce((sum, { count }) => sum + count, 0);
    const shift = more.reduce((sum, { toward, count }) => sum + (toward * count * step) / 2, 0) + rack.aside(rack.teeth) - rack.aside(teeth);
    cure = `the rack needs ${teeth} teeth, which is ${mm(teeth * step)}${Math.abs(shift) > THIN ? `, and its "at" moved by ${by(shift)} so that they are added there` : ''}`;
  }
  return [{ id: slide.id, level: 'warning', text: `gear "${gear.name}" runs ${told.join(' and ')}: ${cure}` }];
}

// The same for a gear on a carriage that the slide moves along a rack which stays: any rack that it meshes with there.
function rollsOff(tie, pair, part, scope) {
  const { joints } = mechanismOf({ ...part, joints: pair, ties: [tie] });
  const slide = joints.find((j) => j.type === 'slide');
  const hinge = joints.find((j) => j !== slide);
  const carriers = (group) => chainOf(part.joints, group).map((j) => j.id).join();
  const under = chainOf(part.joints, slide.group).slice(1).map((j) => j.id).join();
  if (chainOf(part.joints, hinge.group)[1]?.id !== slide.id) return [];
  const gear = gearOn(hinge, part, scope);
  if (!gear) return [];
  const groups = new Set(part.features.filter((f) => !f.off && isToothed(f, 'rack')).map((f) => f.group));
  return [...groups].filter((group) => carriers(group) === under).flatMap((group) => {
    const rack = rackIn(group, part, scope);
    if (!rack || !isAlong(hinge.dir, cross(rack.along, rack.face)) || !isAlong(slide.dir, rack.along) || isBeside(gear, rack, hinge)) return [];
    const apart = dot(minus(hinge.at, rack.at), rack.face);
    const fits = Math.abs(gear.module - rack.module) <= MODULE_OFF * rack.module && Math.abs(apart - (rack.module * gear.teeth) / 2) <= OFF * rack.module;
    return fits ? runsOff({ gear, rack, hinge, slide, goes: 1 }, part) : [];
  });
}

function faultsOf(tie, part, scope) {
  const pair = tie.joints.map((id) => part.joints?.find((j) => j.id === id));
  if (tie.ratio === undefined || pair.some((j) => !j || isFixed(j)) || pair.filter((j) => j.type === 'slide').length !== 1) return [];
  if (pair[0].group === pair[1].group) return [];
  if (!carriedAlike(part, pair)) return rollsOff(tie, pair, part, scope);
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

  const beside = isBeside(gear, rack, hinge);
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
  // Until those are right, neither where they touch nor how far the gear lets the rack go is known.
  if (!found.length && !beside) return runsOff({ gear, rack, hinge, slide, goes: -1 }, part);
  return found.map((text) => ({ id: tie.joints[0], level: 'warning', text }));
}

// What to say in the build report about a gear and a rack that are tied but whose sizes, places or ratio do not fit each other, or whose teeth part before the end of the way.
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
