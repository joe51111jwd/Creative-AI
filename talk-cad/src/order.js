// Which lines of an answer still count when the answers to several sentences come back in any order: of two
// that change the same thing, the one for the later sentence. sortLate() compares the part a question was sent
// with to the part as it is now; this knows which sentence each change came from.
import { groupsIn, paramsUsed, withoutChange } from './model.js';

const KINDS = ['step', 'joint', 'tie', 'motion', 'size']; // what {"remove"} can name
const ONLY_MOTION = 'motion:'; // there is only one, whatever its id

/** For each thing the sentence that last changed it, and whether it was removed: key -> { sentence, gone }. */
export const newOrder = () => new Map();

const objectIn = (line) => [line.feature, line.joint, line.tie, line.motion].find((v) => v && typeof v === 'object');

// The keys of what a line sets or removes. A group has one joint, so another joint for it is the same thing.
function keysOf(line) {
  if (typeof line.param === 'string') return [`size:${line.param}`];
  const it = objectIn(line);
  if (it && it === line.feature) return [`step:${it.id}`];
  if (it && it === line.joint) return [`joint:${it.id}`, `jointOf:${it.group}`];
  if (it && it === line.tie) return [`tie:${it.id}`];
  if (it) return [ONLY_MOTION];
  if (typeof line.remove === 'string') return KINDS.map((kind) => `${kind}:${line.remove}`);
  return typeof line.rename === 'string' ? ['name'] : [];
}

// The keys of what has to be there for a line to make sense, without its sizes.
function needsOf(it) {
  const moves = [it.moves ?? []].flat().flatMap((m) => m?.together ?? [m]).map((m) => m?.joint);
  const joints = [it.joints ?? [], moves].flat();
  return [...groupsIn(it).map((g) => `group:${g}`), ...joints.map((id) => `joint:${id}`), `step:${it.outside}`, `tie:${it.tie}`];
}

// All that a line changes on the part, as [key, gone].
function changesOf(line, part, replaces) {
  const joint = (id) => part.joints?.find((j) => j.id === id);
  const set = keysOf(line).map((key) => [key, false]);
  const it = typeof line.param === 'string' ? undefined : objectIn(line);
  if (it && it === line.feature) return it.group ? [...set, [`group:${it.group}`, false]] : set;
  if (it && it === line.joint) {
    const left = joint(it.id)?.group;
    return [...set, ...(left && left !== it.group ? [[`jointOf:${left}`, true]] : []), ...(replaces ? [[`joint:${replaces}`, true]] : [])];
  }
  if (it && it === line.motion) return [...set, [`motion:${it.id}`, false]];
  if (it || typeof line.remove !== 'string') return set;

  // In the order in which applyLine() looks for it. What is not there yet may still come with an older answer, as any kind.
  const id = line.remove;
  const step = part.features.find((f) => f.id === id);
  if (step) {
    const last = step.group && !part.features.some((f) => f !== step && f.group === step.group);
    return [[`step:${id}`, true], ...(last ? [[`group:${step.group}`, true]] : [])];
  }
  if (joint(id)) return [[`joint:${id}`, true], [`jointOf:${joint(id).group}`, true]];
  if (part.ties?.some((t) => t.id === id)) return [[`tie:${id}`, true]];
  if (part.motion?.id === id) return [[`motion:${id}`, true], [ONLY_MOTION, true]];
  if (Object.hasOwn(part.params, id)) return [[`size:${id}`, true]];
  return set.map(([key]) => [key, true]);
}

// Whether a sentence after this one changed that last. A repair also mends the answers to the sentences in `mends`, so those do not count.
const isLater = (order, key, sentence, mends) => order.get(key)?.sentence > sentence && !mends?.has(order.get(key).sentence);

/** Whether a line sets or removes what a later sentence last changed. */
export const changesLater = (order, line, sentence, mends) => keysOf(line).some((key) => isLater(order, key, sentence, mends));

/** Whether all that has this id, as the report on a part names it, was last changed by later sentences. */
export function isOfLater(order, id, sentence, mends) {
  const known = ['step', 'joint', 'tie'].map((kind) => `${kind}:${id}`).filter((key) => order.has(key));
  return known.length > 0 && known.every((key) => isLater(order, key, sentence, mends));
}

/**
 * Whether a line of the answer to this sentence, a rising number, goes onto the part as it is now.
 * `replaces` is the id of the joint that has to be removed first, as the line has another one for its group.
 * Hand `changes` to noteOrder() once the line is on the part: one that turned out to be no good changes nothing.
 */
export function judgeOrder(order, line, sentence, part, mends) {
  const goneLater = (key) => isLater(order, key, sentence, mends) && order.get(key).gone;
  const it = typeof line.param === 'string' ? undefined : objectIn(line);
  const usesGone = () => {
    if (it === line.motion) return false; // it has plain numbers only
    const params = Object.fromEntries([...order.keys()].filter((key) => key.startsWith('size:') && goneLater(key)).map((key) => [key.slice(5), true]));
    return paramsUsed(it, { params }).size > 0;
  };
  if (changesLater(order, line, sentence, mends) || (it && (needsOf(it).some(goneLater) || usesGone()))) return { goesIn: false, replaces: null, changes: [] };
  const other = it && it === line.joint ? part.joints?.find((j) => j.group === it.group && j.id !== it.id) : null;
  const replaces = other?.id ?? null;
  return { goesIn: true, replaces, changes: changesOf(line, part, replaces) };
}

/** Keeps that this sentence made these changes, as judgeOrder() gave them. */
export function noteOrder(order, changes, sentence) {
  for (const [key, gone] of changes) if (!(order.get(key)?.sentence > sentence)) order.set(key, { sentence, gone });
}

/**
 * Puts the undo steps of sentences in the order they were said in. Each step is { part, sentence }, with the part from before that
 * change, and `now` is the part after the last one. One without a sentence, as of a change by hand, keeps its place and none passes it.
 * `putHeld(part, at, above)` returns the part with what the sentence of the step that was at that place had to leave to those `above` it.
 * Returns the steps with `from`, where each was, or null when they stay as they are, also where two can't be told apart.
 */
export function sortSteps(steps, now, putHeld = (part) => part) {
  const sorted = steps.map((step, from) => ({ ...step, from }));
  let changed = false;
  for (let end = 1; end < sorted.length; end++) {
    for (let i = end; i > 0 && sorted[i - 1].sentence > sorted[i].sentence; i--) {
      const [later, early] = [sorted[i - 1], sorted[i]];
      const bare = withoutChange(sorted[i + 1]?.part ?? now, later.part, early.part);
      if (!bare) break;
      const above = [later, ...sorted.slice(i + 1)].map(({ sentence }) => sentence);
      sorted[i - 1] = { ...early, part: later.part };
      sorted[i] = { ...later, part: putHeld(bare, early.from, above) };
      changed = true;
    }
  }
  return changed ? sorted : null;
}
