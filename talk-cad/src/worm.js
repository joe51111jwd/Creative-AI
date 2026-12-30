// Tells when a worm does not fit the wheel it is tied to, worked out from their sizes and places alone: no DOM and no kernel.

import { mechanismOf } from './linkage.js';
import { OFF, PARALLEL, RATIO_OFF, carriedAlike, dot, fromAxis, gearOn, minus, mm, onlyStep, short } from './meshing.js';
import { evaluate, isFixed, scopeOf, standsAt } from './model.js';

const PITCH_OFF = 0.02; // of the right pitch
const APART_OFF = 0.25; // modules that the axes may be nearer or further than where the thread fits the teeth
const SQUARE = Math.sqrt(1 - PARALLEL ** 2); // the cosine between two axes
const FAR = 3; // modules between the ridge and the tips of the teeth from which they clearly do not touch

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// The one thread that a joint turns about its middle, with its sizes worked out, or null when it turns none or several.
function threadOn(joint, part, scope) {
  const step = onlyStep(part, joint.group, 'thread');
  const places = step && standsAt(step, scope);
  if (places?.length !== 1) return null; // more than one is a worm with several starts
  const [{ mid, dir }] = places;
  const [d, pitch, depth, h] = [step.d, step.pitch, step.depth, step.h].map((v) => evaluate(v, scope));
  if (!(d > 0 && pitch > 0 && depth > 0 && h > 0)) return null; // the build report tells
  if (Math.abs(dot(dir, joint.dir)) < PARALLEL || fromAxis(mid, joint) > OFF * pitch) return null; // only carried along
  return { name: joint.group, d, pitch, depth, h, mid, way: step.hand === 'left' ? -1 : 1 };
}

function faultsOf(tie, part, scope) {
  const pair = tie.joints.map((id) => part.joints?.find((j) => j.id === id));
  if (pair.some((j) => !j || j.type === 'slide' || isFixed(j)) || pair[0].group === pair[1].group) return [];
  const { joints, ties: [{ ratio }] } = mechanismOf({ ...part, joints: pair, ties: [tie] });
  if (joints.some((j) => j.rise) || Math.abs(dot(joints[0].dir, joints[1].dir)) > SQUARE) return [];

  const drives = ([a, b]) => ({ turn: a, axle: b, worm: threadOn(a, part, scope), wheel: gearOn(b, part, scope) });
  const found = [drives(joints), drives([...joints].reverse())].filter((x) => x.worm && x.wheel);
  if (found.length !== 1) return [];
  const [{ turn, axle, worm, wheel }] = found;
  const { teeth, module } = wheel;

  const above = dot(minus(turn.at, axle.at), cross(turn.dir, axle.dir)); // less than 0 on the other side of the wheel
  const apart = Math.abs(above);
  if (apart < OFF * module || apart > worm.d / 2 + wheel.radius + FAR * module) return [];

  const both = `worm "${worm.name}" and wheel "${wheel.name}"`;
  const texts = [];
  const pitch = Math.PI * module;
  if (Math.abs(worm.pitch - pitch) > PITCH_OFF * pitch) {
    texts.push(`${both} do not fit: the thread has a pitch of ${short(worm.pitch)} mm but teeth of module ${short(module)} need ${short(pitch)} mm`);
  }

  const right = (worm.d - worm.depth + module * teeth) / 2;
  if (Math.abs(apart - right) > APART_OFF * module) texts.push(`${both} have their axes ${mm(apart)} apart but mesh at ${mm(right)}`);

  // A right-handed thread that turns in place moves its ridges against its own axis, and takes the near side of the wheel along.
  const each = (-Math.sign(above) * worm.way) / teeth;
  const turns = turn === joints[0] ? each : 1 / each;
  if (carriedAlike(part, pair) && Math.abs(ratio - turns) > RATIO_OFF * Math.abs(turns)) {
    const size = turn === joints[0] ? `1/${teeth}` : `${teeth}`;
    texts.push(`${both} are tied by "${tie.id}" with a ratio of ${short(ratio)} but a thread with one start and ${teeth} teeth turn at ${each < 0 ? '-' : ''}${size}`);
  }

  const way = minus(wheel.mid, worm.mid);
  const [along, aside] = [dot(way, turn.dir), dot(way, axle.dir)];
  if (Math.abs(along) > worm.h / 2 || Math.abs(aside) > wheel.h / 2) {
    const move = turn.dir.map((v, k) => +(v * along + axle.dir[k] * aside).toFixed(2) || 0);
    texts.push(`the thread of worm "${worm.name}" does not reach over the middle of wheel "${wheel.name}": move "${worm.name}" by [${move.join(', ')}]`);
  }
  return texts.map((text) => ({ id: tie.joints[0], level: 'warning', text }));
}

// What to say in the build report about a worm and a wheel that are tied but do not fit each other.
export function wormProblems(part) {
  const ties = part.ties?.filter((t) => t.joints?.length === 2 && t.ratio !== undefined) ?? [];
  if (!ties.length || !part.features.some((f) => f.type === 'thread' && !f.off)) return [];
  const scope = scopeOf(part);
  return ties.flatMap((tie) => {
    try {
      return faultsOf(tie, part, scope);
    } catch {
      return []; // a size that cannot be worked out: linkageProblems() or the kernel tells
    }
  });
}
