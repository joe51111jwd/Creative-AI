// What the time and the earlier answers tell of a kept side, so that Claude can work out
// how the part was turned. Plain logic with no DOM: scripts/replay.mjs sends the same words.
// `views` run from old to new, with `kept` in milliseconds.

const seconds = (from, to) => Math.round((to.kept - from.kept) / 1000);

// Photos added by hand were not taken one after the other.
const lastBefore = (side, views, fits = () => true) => (side.added ? undefined : views.findLast((v) => !v.added && v.kept < side.kept && fits(v)));

export function takenAfter(side, views) {
  const before = lastBefore(side, views);
  return before ? ` Taken ${seconds(before, side)} s after the side kept before it.` : '';
}

export const seenAs = ({ side, open, sure }) => `seen as the ${side}${open === undefined ? '' : open ? ', open' : ', closed'}${sure ? '' : ', but not sure'}`;
// Whether the words about a picture say so, as above. An inside that nobody called open or closed counts too.
export const saysOpen = (text) => /\bseen as the (?:\w+, open\b|inside(?!, closed))/.test(text);

export const NEW_SIDE = 'A new side of the part, not studied yet.';
export const newSide = (side, views) => `${NEW_SIDE}${takenAfter(side, views)}`;

// The turn from a side that is known tells which side the newest is.
export function knownBefore(newest, views) {
  const view = lastBefore(newest, views, (v) => v.seen?.sure);
  return view && { view, text: `The picture before it, ${seconds(view, newest)} s earlier, seen as the ${view.seen.side}.` };
}
