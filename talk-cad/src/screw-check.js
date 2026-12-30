// Tells when a screw moves further or less per turn than its own thread, or the wrong way,
// and when a nut runs off the end of its screw, worked out from the sizes alone: no DOM and no kernel.

import { chainOf, drive, mechanismOf, SLACK } from './linkage.js';
import { fromAxis } from './meshing.js';
import { evaluate, fastenedTo, isBought, isFixed, scopeOf, standsAt } from './model.js';
import { restOf } from './motion.js';
import { around, partOf } from './shaft-check.js';

const WITHIN = 0.01; // of the right size
const PARALLEL = 0.9999; // the cosine between two axes
const OFF = 0.1; // of the pitch that a thread may lie beside the axis
const HAIR = 0.1; // mm of thread that may be missing

const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const short = (v) => +v.toPrecision(4);
const fits = (v, right) => Math.abs(v - right) <= WITHIN * Math.abs(right);
const inBrackets = (text) => (/^[\w.]+$/.test(text) ? text : `(${text})`);
const wayOf = (f) => (f.hand === 'left' ? -1 : 1);
const handed = ({ way }) => (way < 0 ? 'a "thread" with "hand":"left" is left-handed' : 'a "thread" without "hand":"left" is right-handed');
const mirrored = (f) => [f.repeat ?? []].flat().some((r) => r.mirror); // half of it is left-handed

// The thread of a group that winds about the axis of `joint`, as { pitch, written, cut, way }: its pitch in mm and as it
// stands in the step, and -1 for `way` when it is left-handed. Null when there is none, or when the group has threads that do
// not all have the same pitch and hand.
function threadOn(joint, group, part, scope) {
  const steps = part.features.filter((f) => !f.off);
  const own = steps.filter((f) => f.group === group);
  const threads = own.filter((f) => f.type === 'thread');
  const copied = own.some((f) => f.type === 'copy' && steps.some((s) => s.type === 'thread' && s.group === f.of));
  if (!threads.length || copied || threads.some(mirrored)) return null;
  const pitch = evaluate(threads[0].pitch, scope);
  if (!(pitch > 0) || !threads.every((f) => wayOf(f) === wayOf(threads[0]) && fits(evaluate(f.pitch, scope), pitch))) return null;
  const about = threads.filter((f) => standsAt(f, scope)?.some(({ mid, dir }) => Math.abs(dot(dir, joint.dir)) > PARALLEL && fromAxis(mid, joint) <= OFF * pitch));
  return about.length ? { pitch, written: about[0].pitch, cut: about.some((f) => f.op === 'cut'), way: wayOf(threads[0]) } : null;
}

const warning = (id, text) => [{ id, level: 'warning', text }];

function riseFaults(j, part, scope) {
  const [joint] = mechanismOf({ ...part, joints: [j], ties: [] }).joints;
  const thread = joint.rise ? threadOn(joint, j.group, part, scope) : null;
  if (!thread || fits(joint.rise, thread.pitch * thread.way)) return [];
  const why = joint.rise * thread.way < 0 ? `, and ${handed(thread)}` : '';
  const { written } = thread;
  const right = thread.way > 0 ? written : typeof written === 'number' ? -written : `-${inBrackets(written)}`;
  return warning(j.id, `joint "${j.id}" has a rise of ${short(joint.rise)} mm for each turn but its thread has a pitch of ${short(thread.pitch)} mm${why}: send "rise":${JSON.stringify(right)}`);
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
  if (carryA !== carryB || !ridge || !groove?.cut || !fits(groove.pitch, ridge.pitch) || groove.way !== ridge.way) return [];

  const first = joints[0] === screw;
  const size = first ? ridge.pitch / 360 : 360 / ridge.pitch;
  const against = dot(screw.dir, nut.dir) * ridge.way > 0; // a right-handed screw that only turns pulls its nut against its own axis
  if (fits(ratio, against ? -size : size)) return [];
  const pitch = inBrackets(ridge.written);
  const right = `${against ? '-' : ''}${first ? `${pitch}/360` : `360/${pitch}`}`;
  const why = fits(Math.abs(ratio), size)
    ? `which moves the nut the wrong way for its thread, as ${handed(ridge)}`
    : `which is ${short(Math.abs(first ? ratio * 360 : 360 / ratio))} mm for each turn, but its thread has a pitch of ${short(ridge.pitch)} mm`;
  return warning(screw.id, `joint "${screw.id}" moves "${nut.id}" by tie "${tie.id}" with a ratio of ${short(ratio)}, ${why}: send "ratio":"${right}"`);
}

const SCREW = { thread: (f) => f.op !== 'cut', bought: /^lead screw (?!nut)/ };
const NUT = { thread: (f) => f.op === 'cut', bought: /^lead screw nut / };

// Where a thread or a bought part is along its own axis, from the place that standsAt() gives.
function runOf(f, scope) {
  if (f.type === 'thread') return [{ from: -evaluate(f.h, scope) / 2, to: evaluate(f.h, scope) / 2 }];
  const { solids } = partOf(f, scope);
  return [{ from: Math.min(...solids.map((s) => s.from)), to: Math.max(...solids.map((s) => s.to)) }];
}

// The piece that a group is part of, with all that is fastened to it: '' for what stands still.
function pieceOf(joints, group) {
  const last = fastenedTo(joints, group);
  return joints.some((j) => j.group === last) ? last : '';
}

// The one thread of a kind, SCREW or NUT, that a piece has around `axis`, as { f, span }, with `span` from where to where it runs
// along that. Null when there is none, or more than one, as it can't be told then which of them holds.
function runOn(axis, piece, kind, part, scope) {
  const steps = part.features.filter((f) => !f.off);
  const own = steps.filter((f) => pieceOf(part.joints, f.group) === piece);
  const isKind = (f) => (f.type === 'thread' ? kind.thread(f) : isBought(f) && kind.bought.test(f.part));
  if (own.some((f) => f.type === 'copy' && steps.some((s) => isKind(s) && s.group === f.of))) return null;
  const found = own.filter(isKind).flatMap((f) => around(f, axis, scope, runOf).map(({ span }) => ({ f, span })));
  return found.length === 1 ? found[0] : null;
}

// How far a piece has gone along `axis` from where it was modelled, by the joints in `chain`. Null when one of them takes it off that axis.
function goneAlong(axis, chain, values) {
  const ways = chain.map((j) => {
    const along = dot(j.dir, axis.dir);
    if (Math.abs(along) < PARALLEL || (j.type !== 'slide' && fromAxis(j.at, axis) > HAIR)) return null;
    return along * (j.type === 'slide' ? values[j.id] : ((j.rise ?? 0) * values[j.id]) / 360);
  });
  return ways.includes(null) ? null : ways.reduce((sum, v) => sum + v, 0);
}

// What is missing of the thread at both ends of the way that the hinge `id` can really go, when less than half of the nut is still on it there.
function lengthFaults(id, [screwPiece, nutPiece], part, scope) {
  const axis = mechanismOf({ ...part, joints: part.joints.filter((j) => j.id === id), ties: [] }).joints[0];
  const screw = runOn(axis, screwPiece, SCREW, part, scope);
  const nut = screw && runOn(axis, nutPiece, NUT, part, scope);
  if (!nut) return [];
  if ([screw, nut].every(({ f }) => f.type === 'thread') && !fits(evaluate(nut.f.pitch, scope), evaluate(screw.f.pitch, scope))) return [];

  const mechanism = mechanismOf(part);
  const { joints } = mechanism;
  const loose = { ...mechanism, joints: joints.map((j) => (j.id === id || isFixed(j) ? j : { ...j, min: j.min - SLACK, max: j.max + SLACK })) };
  const rest = restOf(mechanism);
  const [screwChain, nutChain] = [screwPiece, nutPiece].map((piece) => chainOf(joints, piece));
  const [low, high] = screw.span;
  const half = (nut.span[1] - nut.span[0]) / 2;
  const ends = [axis.min, axis.max].map((to) => {
    const { values } = drive(loose, rest, id, to);
    const [byScrew, byNut] = [[screwChain, nutChain], [nutChain, screwChain]].map(([chain, other]) => goneAlong(axis, chain.filter((j) => !other.includes(j)), values));
    return byScrew === null || byNut === null ? null : { at: values[id], middle: nut.span[0] + half + byNut - byScrew };
  });
  if (ends.includes(null) || ends[1].at - ends[0].at < SLACK) return [];

  // Half of the nut is on the thread as long as its middle is, unless the thread is shorter than that.
  const middles = ends.map((end) => end.middle);
  const long = Math.max(Math.max(high, ...middles) - Math.min(low, ...middles), half);
  const up = (v) => Math.ceil(v * 10 - 1e-6) / 10;
  const perDegree = (middles[1] - middles[0]) / (ends[1].at - ends[0].at);
  return ends.flatMap(({ at, middle }, i) => {
    const missing = Math.max(middle - high, low - middle, half - (high - low));
    if (missing <= HAIR) return [];
    const side = middle > (low + high) / 2 ? 1 : -1;
    const k = axis.dir.reduce((most, v, n) => (Math.abs(v) > Math.abs(axis.dir[most]) ? n : most), 0);
    const end = `${side * axis.dir[k] > 0 ? '+' : '-'}${'XYZ'[k]}`;
    const stop = ends[0].at + ((side > 0 ? high : low) - middles[0]) / perDegree;
    const limit = (i ? Math.floor(stop + 1e-6) : Math.ceil(stop - 1e-6)) || 0;
    const canStop = high - low >= half && limit > ends[0].at && limit < ends[1].at;
    const length = `make "${screw.f.id}" longer at that end, with "${screw.f.type === 'thread' ? 'h' : 'len'}":${up(long)} in all`;
    return warning(id, `joint "${id}" runs the nut "${nut.f.id}" off the ${end} end of the thread of "${screw.f.id}": at ${short(at)} degrees, the ${i ? 'upper' : 'lower'} end of its way, `
      + `${up(missing)} mm of thread are missing for half of the nut to be on it: ${length}${canStop ? `, or send "${i ? 'max' : 'min'}":${limit} for the joint` : ''}`);
  });
}

// A screw that goes through its nut as it turns. The other way round it is a lid, which is meant to come off.
const riseLengthFaults = (j, part, scope) => lengthFaults(j.id, [j.group, j.on].map((group) => pieceOf(part.joints, group)), part, scope);

// A hinge and a slide that are tied: one of the two pieces turns in place and the other slides along it, or the turning one is carried
// by the slide and goes through what that slides on. Either may be the screw.
function tieLengthFaults({ joints: ids }, part, scope) {
  const pair = ids.map((id) => part.joints?.find((j) => j.id === id));
  if (pair.some((j) => !j || isFixed(j))) return [];
  const [hinge, slide] = [pair.find((j) => j.type !== 'slide'), pair.find((j) => j.type === 'slide')];
  if (!hinge || !slide || hinge.rise !== undefined) return [];
  const [turning, sliding, under, base] = [hinge.group, slide.group, hinge.on, slide.on].map((group) => pieceOf(part.joints, group));
  if (under !== sliding && under !== base) return [];
  const other = under === sliding ? base : sliding;
  return [[turning, other], [other, turning]].flatMap((pieces) => lengthFaults(hinge.id, pieces, part, scope));
}

// The first of these checks that has something to say, as a length can't be told from a travel that is wrong.
const firstOf = (...checks) => (...args) => {
  for (const faultsOf of checks) {
    const faults = faultsOf(...args);
    if (faults.length) return faults;
  }
  return [];
};

// What to say in the build report about screws whose travel does not fit their thread or its length. One without a "rise"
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
  return [...look(hinges, firstOf(riseFaults, riseLengthFaults)), ...look(ties, firstOf(tieFaults, tieLengthFaults))];
}
