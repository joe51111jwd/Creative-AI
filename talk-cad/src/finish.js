// What may still begin after Stop, while whoever pressed it waits for the model.
export const LONGEST_WAIT = 90000; // from pressing Stop to saving, at most
const USUAL = 40000; // for an answer of a kind that has not come yet in this session
const RECENT = 3; // answers of a kind to go by: the part grows, and older ones were about less of it

/** How long requests took in this session, by kind, until their answer was in the model. */
export function createDurations() {
  const all = new Map();
  return {
    add(task, ms) {
      all.set(task, [...(all.get(task) ?? []), ms].slice(-RECENT));
    },
    /** Whether one more of this kind can be expected to end within `left` ms. The slowest of the recent ones counts. */
    fits: (task, left) => left >= Math.max(...(all.get(task) ?? [USUAL])),
  };
}
