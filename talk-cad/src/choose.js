// Which kept pictures the model is compared with. Plain logic with no DOM, like model.js.

const sideOf = (seen) => seen.side;
const stateOf = (seen) => `${seen.side} ${seen.open ? 'open' : 'closed'}`;
const sharpness = (v) => v.sharp ?? Number.MAX_VALUE; // one added by hand was picked as a good one

// The newest, then each time the one furthest from those before it, so that any number of them spans the session.
function spread(views) {
  const left = views.map((_, i) => i);
  const order = left.splice(-1);
  while (left.length) {
    const gap = (i) => Math.min(...order.map((o) => Math.abs(o - i)));
    const next = left.reduce((a, b) => (gap(b) > gap(a) ? b : a));
    order.push(...left.splice(left.indexOf(next), 1));
  }
  return order.map((i) => views[i]);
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
