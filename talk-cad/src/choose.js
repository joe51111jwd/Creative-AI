// Which kept pictures the model is compared with. Plain logic with no DOM, like model.js.
import { plain } from './pieces.js';

const sideOf = (seen) => seen.side;
const stateOf = (seen) => `${seen.side} ${seen.open ? 'open' : 'closed'}`;
const sharpness = (v) => v.sharp ?? Number.MAX_VALUE; // one added by hand was picked as a good one

// The newest, then each time the one furthest from those before it, so that any number of them spans the session.
// `placeOf` tells how far along each is: by its number, or by its time.
function spread(views, placeOf = (_, i) => i) {
  const left = views.map((view, i) => ({ view, place: placeOf(view, i), gap: Infinity }));
  const order = left.splice(-1);
  while (left.length) {
    for (const o of left) o.gap = Math.min(o.gap, Math.abs(o.place - order.at(-1).place));
    const next = left.reduce((a, b) => (b.gap > a.gap ? b : a));
    order.push(...left.splice(left.indexOf(next), 1));
  }
  return order.map((o) => o.view);
}

// The pictures not studied yet, `views` from old to new, in the order a request takes them: the newest, those added
// by hand, and then the others spread over the time they were kept in, as neighbours show almost the same.
export function toStudy(views) {
  const photos = views.filter((v) => v.added).reverse();
  const taken = spread(views.filter((v) => !v.added), (v) => v.kept);
  return [...new Set([...views.slice(-1), ...photos, ...taken])];
}

// The kept pictures and, before them, so that a kept one wins a tie, the `remembered` ones that add a side known for sure:
// those that went with a sentence are often not kept. `shows(shot, view)` tells whether one stands for a kept one. A scene
// goes once, as the picture whose side is known, and never under another side than the one they named themselves.
export function withRemembered(views, remembered, shows) {
  const known = (shot, v) => v.seen?.sure && (v.seen.said || sideOf(v.seen) === sideOf(shot.seen)) && shows(shot, v);
  const more = [...new Set(remembered)].filter((shot) => shot.seen?.sure && !views.some((v) => v === shot || known(shot, v)));
  return [...more, ...views.filter((v) => v.seen?.sure || !more.some((shot) => shows(shot, v)))];
}

// `views` run from old to new, and `covered` holds what the pictures already in the request
// were seen as. Gives all views, the most useful first: `others` add another side, or may do
// so as nobody said what they show, and `again` are more pictures of the same sides.
export function picturesToCheck(views, covered = []) {
  const best = views.filter((v) => v.seen).reverse().sort((a, b) => !!b.seen.sure - !!a.seen.sure || sharpness(b) - sharpness(a));
  const firstOfEach = (nameOf, from, known = []) => {
    const names = new Set(known.map(nameOf));
    return from.filter((v) => !names.has(nameOf(v.seen)) && names.add(nameOf(v.seen)));
  };
  const sides = firstOfEach(sideOf, best, covered);
  const states = firstOfEach(stateOf, best, [...covered, ...sides.map((v) => v.seen)]);
  const rest = best.filter((v) => !sides.includes(v) && !states.includes(v));
  const second = firstOfEach(stateOf, rest);
  return {
    others: [...sides, ...states, ...spread(views.filter((v) => !v.seen))],
    again: [...second, ...rest.filter((v) => !second.includes(v))],
  };
}

const OPPOSITE = [['front', 'back'], ['left', 'right']];
const ENOUGH = 4; // different sides that Claude saw for sure
const TOGETHER = 6;
const CLEAR = 0.5; // of the sharpest picture of the inside; less is too blurred to win by its pieces

// The share of a picture that `boxes`, each [x, y, w, h], cover together. Where they overlap counts once.
function shareCovered(boxes) {
  const edges = (k) => [...new Set(boxes.flatMap((box) => [box[k], box[k] + box[k + 2]]))].sort((a, b) => a - b);
  const [xs, ys] = [edges(0), edges(1)];
  let area = 0;
  for (const [i, x] of xs.slice(0, -1).entries()) {
    for (const [j, y] of ys.slice(0, -1).entries()) {
      if (boxes.some(([left, top, w, h]) => left <= x && x < left + w && top <= y && y < top + h)) area += (xs[i + 1] - x) * (ys[j + 1] - y);
    }
  }
  return area;
}

// Of pictures of the open inside, the sharpest first, the one that shows the most different pieces, then the one
// where they fill more of the picture, in whole percents, then the sharpest.
function fullest(insides) {
  const limit = CLEAR * Math.max(0, ...insides.map((v) => v.sharp ?? 0));
  return insides.filter((v) => sharpness(v) >= limit)
    .map((view) => ({ view, pieces: new Set((view.seen.pieces ?? []).map(plain)).size, share: Math.round(100 * shareCovered(Object.values(view.seen.boxes ?? {}))) }))
    .sort((a, b) => b.pieces - a.pieces || b.share - a.share)[0]?.view;
}

// The best pictures of up to six different sides, for one comparison with all of them together, or null while
// too few are known: it takes four sure ones, with the bottom and two opposite ones among them. `box` is that
// of the model, [lowest, highest] corner, and tells its long sides from its ends.
export function sidesTogether(views, box) {
  const sure = new Set(views.filter((v) => v.seen?.sure).map((v) => sideOf(v.seen)));
  const whole = (pair) => pair.every((side) => sure.has(side));
  if (sure.size < ENOUGH || !sure.has('bottom') || !OPPOSITE.some(whole)) return null;
  const deep = box && box[1][1] - box[0][1] > box[1][0] - box[0][0];
  const [long, ends] = (deep ? OPPOSITE.toReversed() : OPPOSITE).toSorted((a, b) => whole(b) - whole(a));

  // Of a side seen both ways the closed picture goes, as the inside has a place of its own.
  const best = views.filter((v) => v.seen).reverse()
    .sort((a, b) => !!b.seen.sure - !!a.seen.sure || !!a.seen.open - !!b.seen.open || sharpness(b) - sharpness(a));
  const of = (side) => best.find((v) => v.seen.side === side);
  const insides = best.filter((v) => v.seen.side === 'inside');
  const inside = fullest(insides.filter((v) => v.seen.open && v.seen.sure)) ?? insides[0] ?? best.find((v) => v.seen.open && v.seen.sure);
  const [end, otherEnd] = best.filter((v) => ends.includes(v.seen.side) && v === of(v.seen.side));
  const chosen = new Set([...long.map(of), end, of('bottom'), inside, of('top'), otherEnd].filter(Boolean));
  return [...chosen].sort((a, b) => !!b.seen.sure - !!a.seen.sure).slice(0, TOGETHER);
}
