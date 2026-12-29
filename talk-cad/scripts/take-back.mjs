// Whether what the last comparison did to the model stays, for the accuracy check. The same two
// steps in the same order as keepEarlier and judge in src/app.js.
import { picturesToCheck } from '../src/choose.js';
import { changedNames, gotWorse, lineReader, modelText } from '../src/model.js';
import { seenAs } from '../src/turned.js';

const JUDGED_SIDES = 3; // as in src/app.js

export const KEPT = 'kept';
export const FAULTS = 'taken back for faults';
export const JUDGED = 'taken back by the judge';

// The best photo of each side, as photosToJudge in src/app.js picks them.
function photosToJudge(photos) {
  const { others } = picturesToCheck(photos);
  return others.filter((v, i) => !v.seen || others.findIndex((o) => o.seen?.side === v.seen.side) === i).slice(0, JUDGED_SIDES);
}

// `before` and `after` are { part, report, sheet }: the reports as the kernel gave them, and the MODEL
// pictures in base64, null where there is nothing to draw. `photos` run from old to new, each with its
// `data` and what was `seen` in it. `ask` gets { pictures, images } of the one 'judge' request, and gives the answer.
// Gives KEPT, FAULTS or JUDGED.
export async function afterCheck({ before, after, photos, ask }) {
  if (!before.part.features.length) return KEPT;
  if (gotWorse(before.report, after.report)) return FAULTS;
  const { steps, sizes } = changedNames(before.part, after.part);
  const real = photosToJudge(photos);
  if (!before.sheet || !after.sheet || !real.length || !(steps.length || sizes.length)) return KEPT;
  const raw = await ask({
    pictures: [
      ...real.map(({ seen }) => `A photo of the real part${seen ? `, ${seenAs(seen)}` : ''}.`),
      `BEFORE. ${modelText(before.part)}`,
      `AFTER. ${modelText(after.part)}`,
    ],
    images: [...real.map((p) => p.data), before.sheet, after.sheet],
  });
  const lines = [];
  lineReader((line) => lines.push(line)).push(raw, true);
  return lines.find((l) => ['before', 'after', 'same'].includes(l.better))?.better === 'before' ? JUDGED : KEPT;
}
