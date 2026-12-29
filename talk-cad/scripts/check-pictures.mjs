// The pictures for scripts/eval.mjs: those of the closing check, and the new sides of a turn without words, chosen and described as pictures() in src/app.js does.
import { picturesToCheck } from '../src/choose.js';
import { knownBefore, newSide, seenAs } from '../src/turned.js';

const MOST_PICTURES = 6; // as many as the app sends in one request, the MODEL picture among them

// From old to new, without those that Claude called empty.
const viewsOf = (turns) => turns.flatMap((t) => t.photos.toReversed()).filter((p) => p.named !== null).map((photo) => ({ photo, kept: photo.kept, seen: photo.named }));

// The photos of the last of these turns, the newest first, and after them the last one before them whose side is known.
// Each photo has the time it was `kept`, in milliseconds. Gives [{ photo, text }].
export function newSides(turns) {
  const views = viewsOf(turns);
  const sides = views.filter((v) => turns.at(-1).photos.includes(v.photo)).toReversed();
  const known = sides.length && knownBefore(sides[0], views);
  return [...sides.map((v) => ({ photo: v.photo, text: newSide(v, views) })), ...(known ? [{ photo: known.view.photo, text: known.text }] : [])];
}

// `turns` run from old to new, but the newest of a turn's `photos` comes first in it. `named` is what
// Claude said a photo shows: null when it called it empty, and undefined when it said nothing.
// The newest goes first, as what the camera sees now.
// Gives [{ photo, text, side }], with `side` in a few words for the results.
export function checkPictures(turns, { model = true } = {}) {
  const views = viewsOf(turns);
  const now = views.pop();
  if (!now) return [];
  const { others, again } = picturesToCheck(views, now.seen ? [now.seen] : []);
  return [now, ...others, ...again].slice(0, MOST_PICTURES - (model ? 1 : 0)).map(({ photo, seen }, i) => ({
    photo,
    text: i
      ? `Another side of the part, ${seen ? seenAs(seen) : 'seen a little earlier'}.`
      : `The camera right now.${seen ? ` This side was ${seenAs(seen)}.` : ''}`,
    side: seen ? `${seen.side}${seen.open ? ' open' : ''}${seen.sure ? '' : '?'}` : 'not named',
  }));
}
