// The sides of a part as people name them: which one a sentence shows, and which it talks about.

const WORDS = {
  front: /front/,
  back: /back|rear/,
  left: /left/,
  right: /right/,
  top: /top/,
  bottom: /bottom|underneath|underside/,
  edge: /edge|edge on|profile|side profile/,
  details: /holes?|slots?|steps?|details?/,
};
// How a remembered picture is labelled. Holes and slots are not a side: there are many of them.
export const SIDE_NAMES = {
  front: 'The front', back: 'The back', left: 'The left side', right: 'The right side', top: 'The top', bottom: 'The bottom', edge: 'The side profile',
};

const tidy = (sentence) => sentence.toLowerCase().replace(/’/g, "'").replace(/[-\s]+/g, ' ').trim();
const OPENING = '^(?:(?:oh|ok|okay|also|and|so|now|well|um|uh) )*';
const SHOWN = Object.entries(WORDS).map(([id, words]) => [
  id,
  new RegExp(
    OPENING +
    "(this is |here is |here'?s |that is |that'?s |showing |(?:let'?s )?(?:look at|check out) |(?:look at (?:this|that|it) )?(?:(?:and|so|now) )?you can (?:also |now )?see )?" +
    `((?:more )?the )?(?:${words.source})( side| view| face| up)?` +
    // Only words that start something new: "the back hinge" is a hinge, not the back.
    "( (?:of|look|see|and|but|so|now|then|here|there|where|which|with|it|it'?s|that|that'?s|this|there'?s|you|i|we|is|has|okay)(?: .*)?)?$",
  ),
  // "This is what the front looks like". With more after it, it says what is wrong instead.
  new RegExp(`${OPENING}(?:(?:this is|that is|that'?s|here'?s) )?(?:what |how )?the (?:${words.source})(?: side| view| face)?(?: of (?:it|(?:the|this|my) \\w+))? looks? like(?: this| that)?(?: now| here| right here)?$`),
]);

// The side a sentence says is being shown, or null. A side that is only
// mentioned as a place, or a "right" that means yes, is not one.
export function sideShown(sentence) {
  const plain = tidy(sentence.replace(/[.,!?]/g, ''));
  for (const [id, pattern, looksLike] of SHOWN) {
    if (looksLike.test(plain)) return id;
    const m = pattern.exec(plain);
    if (!m) continue;
    const [, lead, the, kind, more] = m;
    const introduced = lead && the;
    if (more && !introduced) return null;
    if (id === 'right' && !introduced && (!kind || kind === ' up')) return null;
    return id;
  }
  return null;
}

// What can follow a side that is meant itself. After any other word it only says
// where something is: "the top hinge", "the right size", "the front edge".
const AFTER = "of|and|or|but|so|to|at|on|in|from|with|where|which|that|than|then|there|here|it|it's|i|you|we|they|a|the|because|when|if|as|like|for|not|" +
  "is|isn't|are|aren't|was|wasn't|has|hasn't|have|had|looks?|looked|seems?|should|shouldn't|must|needs?|could|can|can't|will|would|won't|does|doesn't|did|didn't|goes|comes|got|gets|" +
  'too|more|less|still|also|just|really|actually|again|now|' +
  'rounder|flatter|longer|shorter|thicker|thinner|wider|narrower|taller|higher|lower|bigger|larger|smaller|deeper|sharper|straighter|steeper|softer|smoother';
const TALKED = { ...WORDS, edge: /side profile|profile|edge on/ }; // "the edge" can be any edge
const MENTIONED = Object.keys(SIDE_NAMES).map((id) => [id, new RegExp(`\\bthe (?:${TALKED[id].source})(?: (?:sides?|view|face)\\b|(?=$|[.,!?;:]| (?:${AFTER})(?![\\w'])))`)]);

// The sides a sentence talks about by name, in the order they come.
export function sidesMentioned(sentence) {
  const plain = tidy(sentence)
    .replace(/\bthe (front|back|rear|top|bottom|left|right) (and|or) (?=(?:front|back|rear|top|bottom|left)\b)/g, 'the $1 $2 the ')
    .replace(/\bthe left (and|or) (?=right\b)/g, 'the left $1 the ');
  return MENTIONED.map(([id, pattern]) => [id, plain.search(pattern)]).filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1]).map(([id]) => id);
}
