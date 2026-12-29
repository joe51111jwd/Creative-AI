// The pictures for the closing check of scripts/eval.mjs, chosen and described as pictures() in src/app.js does.
import { picturesToCheck } from '../src/choose.js';
import { seenAs } from '../src/turned.js';

const MOST_PICTURES = 6; // as many as the app sends in one request, the MODEL picture among them

// `turns` run from old to new, but the newest of a turn's `photos` comes first in it. `named` is what
// Claude said a photo shows: null when it called it empty, and undefined when it said nothing.
// The newest goes first, as what the camera sees now.
// Gives [{ photo, text, side }], with `side` in a few words for the results.
export function checkPictures(turns, { model = true } = {}) {
  const photos = turns.flatMap((t) => t.photos.toReversed()); // from old to new
  const views = photos.filter((p) => p.named !== null).map((photo) => ({ photo, seen: photo.named }));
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
