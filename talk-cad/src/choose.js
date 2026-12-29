// Which kept pictures the model is compared with. Plain logic with no DOM, like model.js.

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

// The best pictures of up to six different sides, for one comparison with all of them together, or null while
// too few are known: it takes four sure ones, with the bottom and two opposite ones among them. `box` is that
// of the model, [lowest, highest] corner, and tells its long sides from its ends. Places that stay free go to more
// pictures of the open inside, as each shows springs, ribs and channels that another hides.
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
  const inside = insides.find((v) => v.seen.open && v.seen.sure) ?? insides[0] ?? best.find((v) => v.seen.open && v.seen.sure);
  const [end, otherEnd] = best.filter((v) => ends.includes(v.seen.side) && v === of(v.seen.side));
  const chosen = new Set([...long.map(of), end, of('bottom'), inside, of('top'), otherEnd].filter(Boolean));
  const sureFirst = (a, b) => !!b.seen.sure - !!a.seen.sure;
  const sides = [...chosen].sort(sureFirst).slice(0, TOGETHER);
  const open = best.filter((v) => v.seen.side === 'inside' || v.seen.open);
  const more = open.filter((v) => !chosen.has(v) && !sureFirst(open[0], v)).sort((a, b) => sharpness(b) - sharpness(a));
  return [...sides, ...more].slice(0, TOGETHER).sort(sureFirst);
}
