// Tells when a screw moves further or less per turn than its own thread, or the wrong way, worked out from the sizes alone: no DOM and no kernel.

import { chainOf, mechanismOf } from './linkage.js';
import { fromAxis } from './meshing.js';
import { evaluate, isFixed, scopeOf, standsAt } from './model.js';

const WITHIN = 0.01; // of the right size
const PARALLEL = 0.9999; // the cosine between two axes
const OFF = 0.1; // of the pitch that a thread may lie beside the axis

const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const short = (v) => +v.toPrecision(4);
const fits = (v, right) => Math.abs(v - right) <= WITHIN * Math.abs(right);
const mirrored = (f) => [f.repeat ?? []].flat().some((r) => r.mirror); // half of it is left-handed

// The thread of a group that winds about the axis of `joint`, as { pitch, written, cut }: its pitch in mm and as it
// stands in the step. Null when there is none, or when the group has threads that do not all have the same pitch.
function threadOn(joint, group, part, scope) {
  const steps = part.features.filter((f) => !f.off);
  const own = steps.filter((f) => f.group === group);
  const threads = own.filter((f) => f.type === 'thread');
  const copied = own.some((f) => f.type === 'copy' && steps.some((s) => s.type === 'thread' && s.group === f.of));
  if (!threads.length || copied || threads.some(mirrored)) return null;
  const pitch = evaluate(threads[0].pitch, scope);
  if (!(pitch > 0) || !threads.every((f) => fits(evaluate(f.pitch, scope), pitch))) return null;
  const about = threads.filter((f) => standsAt(f, scope)?.some(({ mid, dir }) => Math.abs(dot(dir, joint.dir)) > PARALLEL && fromAxis(mid, joint) <= OFF * pitch));
  return about.length ? { pitch, written: about[0].pitch, cut: about.some((f) => f.op === 'cut') } : null;
}

const warning = (id, text) => [{ id, level: 'warning', text }];

function riseFaults(j, part, scope) {
  const [joint] = mechanismOf({ ...part, joints: [j], ties: [] }).joints;
  const thread = joint.rise ? threadOn(joint, j.group, part, scope) : null;
  if (!thread || fits(joint.rise, thread.pitch)) return [];
  const why = joint.rise < 0 ? ', and a "thread" is always right-handed' : '';
  return warning(j.id, `joint "${j.id}" has a rise of ${short(joint.rise)} mm for each turn but its thread has a pitch of ${short(thread.pitch)} mm${why}: send "rise":${JSON.stringify(thread.written)}`);
}

// A screw that turns in place and the nut or jaw that slides along it, tied in either order.
function tieFaults(tie, part, scope) {
  const pair = tie.joints.map((id) => part.joints?.find((j) => j.id === id));
  if (pair.some((j) => !j || isFixed(j))) return [];
  const { joints, ties: [{ ratio }] } = mechanismOf({ ...part, joints: pair, ties: [tie] });
  const screw = joints.find((j) => j.type !== 'slide');
  const nut = joints.find((j) => j.type === 'slide');
  if (!screw || !nut || screw.rise || Math.abs(dot(screw.dir, nut.dir)) < PARALLEL) return [];
  // A joint counts from what carries it, so between two that are carried differently the thread alone doesn't give the ratio.
  const [carryA, carryB] = pair.map((j) => chainOf(part.joints, j.group).slice(1).map((c) => c.id).join());
  const [ridge, groove] = [screw, nut].map((j) => threadOn(screw, j.group, part, scope));
  if (carryA !== carryB || !ridge || !groove?.cut || !fits(groove.pitch, ridge.pitch)) return [];

  const first = joints[0] === screw;
  const size = first ? ridge.pitch / 360 : 360 / ridge.pitch;
  const against = dot(screw.dir, nut.dir) > 0; // a right-handed screw that only turns pulls its nut against its own axis
  if (fits(ratio, against ? -size : size)) return [];
  const pitch = /^[\w.]+$/.test(ridge.written) ? ridge.written : `(${ridge.written})`;
  const right = `${against ? '-' : ''}${first ? `${pitch}/360` : `360/${pitch}`}`;
  const why = fits(Math.abs(ratio), size)
    ? 'which moves the nut the wrong way for its thread, as a "thread" is always right-handed'
    : `which is ${short(Math.abs(first ? ratio * 360 : 360 / ratio))} mm for each turn, but its thread has a pitch of ${short(ridge.pitch)} mm`;
  return warning(screw.id, `joint "${screw.id}" moves "${nut.id}" by tie "${tie.id}" with a ratio of ${short(ratio)}, ${why}: send "ratio":"${right}"`);
}

// What to say in the build report about screws whose travel does not fit their thread. One without a "rise"
// or a nut may be held in place, so nothing is said of it.
export function screwProblems(part) {
  const hinges = part.joints?.filter((j) => j.type !== 'slide' && j.rise !== undefined && !isFixed(j)) ?? [];
  const ties = part.ties?.filter((t) => t.joints?.length === 2 && t.ratio !== undefined) ?? [];
  if (!hinges.length && !ties.length) return [];
  const scope = scopeOf(part);
  const look = (list, faultsOf) => list.flatMap((one) => {
    try {
      return faultsOf(one, part, scope);
    } catch {
      return []; // a size that cannot be worked out: linkageProblems() or the kernel tells
    }
  });
  return [...look(hinges, riseFaults), ...look(ties, tieFaults)];
}
