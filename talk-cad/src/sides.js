// The sides of a part as people name them: which one a sentence shows, and which it talks about.
// Also whether a sentence shows a movement.
import { hasNamed, piecesListed, readSizes, stepsNamed } from './model.js';

const WORDS = {
  front: /front/,
  back: /back|rear/,
  left: /left/,
  right: /right/,
  top: /top/,
  bottom: /bottom|underneath|underside/,
  edge: /edge|edge on|profile|side profile/,
  inside: /inside/,
  details: /holes?|slots?|steps?|details?/,
};
// How a remembered picture is labelled. Holes and slots are not a side: there are many of them.
export const SIDE_NAMES = {
  front: 'The front', back: 'The back', left: 'The left side', right: 'The right side', top: 'The top', bottom: 'The bottom', edge: 'The side profile', inside: 'The inside',
};
// The sides the model has too. A side profile can be any of them.
export const FACES = ['front', 'back', 'left', 'right', 'top', 'bottom'];
// The sides whose pictures are remembered by name. The inside is no side to turn the model to.
export const REMEMBERED = [...FACES, 'inside'];

// Where the eye stands in each view the model has a button for, as seen from the middle of the model.
export const VIEWS = { iso: [1, -1.5, 0.95], front: [0, -1, 0], top: [0, -0.0001, 1], right: [1, 0, 0], left: [-1, 0, 0], back: [0, 1, 0], bottom: [0, 0.0001, -1] };
const OPPOSITE = { front: 'back', back: 'front', left: 'right', right: 'left', top: 'bottom', bottom: 'top', iso: 'back' };

// The named view that is closest to looking from this direction.
export function nearestView([x, y, z]) {
  const near = ([a, b, c]) => (a * x + b * y + c * z) / Math.hypot(a, b, c);
  return Object.keys(VIEWS).reduce((best, name) => (near(VIEWS[name]) > near(VIEWS[best]) ? name : best));
}

// The view to turn to for what viewAsked() gives, when `shown` is on screen.
export function viewFrom(asked, shown) {
  if (asked === 'other') return OPPOSITE[shown];
  if (asked === 'over') return shown === 'bottom' ? 'top' : 'bottom';
  return asked;
}

// "The left-hand side" is the left side. A hand without "side" after it is only a hand.
const tidy = (sentence) => sentence.toLowerCase().replace(/’/g, "'").replace(/[-\s]+/g, ' ').replace(/\b(left|right) hand (?=sides?\b)/g, '$1 ').trim();
const THE = '(?:the|our|my|its|your)';
const OPENING = '^(?:(?:oh|ok|okay|also|and|so|now|well|um|uh) )*';
// Only words that start something new: "the back hinge" is a hinge, not the back.
const MORE = "(?: (?:of|look|see|and|but|so|now|then|here|there|where|which|with|it|it'?s|that|that'?s|this|there'?s|you|i|we|is|has|okay)(?: .*)?)?";
const SHOWN = Object.entries(WORDS).map(([id, words]) => [
  id,
  new RegExp(
    OPENING +
    "(this is |here is |here'?s |that is |that'?s |showing |(?:let'?s )?(?:look at|check out) |(?:look at (?:this|that|it) )?(?:(?:and|so|now) )?you can (?:also |now )?see )?" +
    `((?:more )?${THE} )?(?:${words.source})( side| view| face| up)?` +
    `(${MORE})$`,
  ),
  // "This is what the front looks like". With more after it, it says what is wrong instead.
  new RegExp(`${OPENING}(?:(?:this is|that is|that'?s|here'?s) )?(?:what |how )?${THE} (?:${words.source})(?: side| view| face)?(?: of (?:it|(?:${THE}|this) \\w+))? looks? like(?: this| that)?(?: now| here| right here)?$`),
]);

// "That's the back, not the front" and "that's not the front, that's the back": one side is affirmed and another denied.
// `yes` and `no` are the sides, `the` and `kind` are the words that make a "right" or an "inside" a side.
const ANY_SIDE = Object.keys(SIDE_NAMES).map((id) => WORDS[id].source).join('|');
const KIND = '(?: side| view| face)';
const OF = `(?: of (?:it|(?:${THE}|this|that)(?: \\w+){1,3}?))?`;
const SURELY = '(?:actually |really |clearly |just )?';
const POINTED = '(?:this|that|it)(?: one| side)?';
const IS = `${POINTED}(?: is|'?s) ${SURELY}`;
const IS_NOT = `${POINTED} (?:${SURELY}isn'?t|is ${SURELY}not) |${POINTED}'?s ${SURELY}not `;
const YES = `(?:more )?(?<the>${THE} )?(?<yes>${ANY_SIDE})(?<kind>${KIND})?`;
const NO = `(?:${THE} )?(?<no>${ANY_SIDE})${KIND}?`;
const CORRECTING = '^(?:(?:oh|ok|okay|also|and|so|now|well|um|uh|no|nope|but|wait|sorry|actually|yeah|yes|i think|i mean|i said) )*';
const CORRECTED = [
  `${IS}${YES}${OF} (?:and )?(?:not |${IS_NOT})${NO}${MORE}`,
  `(?:${IS_NOT})${NO}${OF} (?:no |but )?${IS}${YES}${MORE}`,
  `(?:${IS_NOT})${NO}${OF} but (?:rather )?${YES}${OF}`,
].map((words) => new RegExp(`${CORRECTING}${words}$`));
const SIDE_TOO = new RegExp(`^ and (?:now )?(?:${IS})?(?:${THE} )?(?:${ANY_SIDE})${KIND}?$`); // "the front and the back"
const sideCalled = (word) => Object.keys(SIDE_NAMES).find((id) => new RegExp(`^(?:${WORDS[id].source})$`).test(word));

function sideCorrected(plain) {
  for (const pattern of CORRECTED) {
    const said = pattern.exec(plain)?.groups;
    if (!said) continue;
    const side = sideCalled(said.yes);
    if (side === sideCalled(said.no)) return null;
    return ['right', 'inside'].includes(side) && !said.the && !said.kind ? null : side;
  }
  return null;
}

// The side a sentence says is being shown, or null. A side that is only
// mentioned as a place, or a "right" that means yes, is not one.
export function sideShown(sentence) {
  const plain = tidy(sentence.replace(/[.,!?]/g, ''));
  const corrected = sideCorrected(plain);
  if (corrected) return corrected;
  for (const [id, pattern, looksLike] of SHOWN) {
    if (looksLike.test(plain)) return id;
    const m = pattern.exec(plain);
    if (!m) continue;
    const [, lead, the, kind, more] = m;
    const introduced = lead && the;
    if (more && (!introduced || SIDE_TOO.test(more))) return null;
    if (id === 'right' && !introduced && (!kind || kind === ' up')) return null;
    if (id === 'inside' && !the && !kind) return null; // "that's inside" says where something is
    return id;
  }
  return null;
}

const FACE = '(front|back|rear|left|right|top|bottom|under ?side|side)';
const SIDE = `(?:${FACE}(?: side)?|(other) side)`;
const ONE = `the ${SIDE}`;
const FROM = `from (?:${ONE}|(above|below|underneath|behind))`;
const THING = '(?<thing>it|the .+)';
// How people start when they ask to see something. "You can see" is not here: then they show it themselves.
const ASK = "(?:show(?: me)?|let me see|(?:can|could) i see|(?:i want|i'd like|i would like) to see)";
const NAMED = "(isometric|3[- ]?d|corner|normal|top ?down|bird'?s eye) view";
const GO = '(?:(?:go|switch|change) (?:back )?|back )to';
const VIEW_ASKED = [
  `${ASK} (?:(?:the )?${SIDE}(?: view)?|a ${FACE}(?: side)? view)(?: of ${THING})?`,
  `${ASK}(?: ${THING})? ${FROM}`,
  `${ASK} (underneath)(?: ${THING})?`,
  `look(?: at ${THING})? ${FROM}`,
  `see ${THING} ${FROM}`,
  `from ${ONE}`,
  `what does ${ONE}(?: of ${THING})? look like`,
  `${ASK} what ${ONE}(?: of ${THING})? looks like`,
  `what does ${THING} look like ${FROM}`,
  `view ${FROM}`,
  `(?:turn|rotate) ${THING} to the ${FACE}(?: side)?(?: view)?`,
  `(?:${GO} (?:(?:the|a) )?)?${FACE}(?: side)? view`,
  `(?:(?:${ASK}|${GO}) (?:(?:the|an?) )?)?${NAMED}(?: of ${THING})?`,
  `${ASK} the (whole)(?: thing| model)`,
  'reset the (view)',
  '(?:turn|rotate) the (?:whole )?model (around)', // "turn it around" may mean the part in their hands
  '(?:turn|flip) the (?:whole )?(?:model|view) (over|upside down)', // so may "flip it over": see overAsked()
].map((words) => new RegExp(`^${words}$`));
const VIEW_OF = { side: 'right', rear: 'back', topdown: 'top', birdseye: 'top', underside: 'bottom', above: 'top', below: 'bottom', underneath: 'bottom', behind: 'back', around: 'other', upsidedown: 'over', whole: 'iso', normal: 'iso', view: 'iso', isometric: 'iso', '3d': 'iso', corner: 'iso' };
const INSIDE_ASKED = [
  `${ASK} (?:the )?inside(?:(?: of)? ${THING})?`,
  `(?:(?:let me|(?:can|could) (?:i|we)) )?(?:look|see) inside(?: ${THING})?`,
  `what(?:'?s| is) inside(?: ${THING})?`,
  `what does the inside(?: of ${THING})? look like`,
  `(?:${ASK} (?:the|an?) )?(?:cross[- ]?section(?: view)?|section view|x[- ]?ray(?: view)?|cutaway(?: view)?|cut away view)(?: of ${THING})?`,
  `${ASK} (?:the|a) (?:cut away|cut through(?: the middle|(?: the middle of)? ${THING})?)`,
  `(?:cut|slice) ${THING} (?:open|in half|through the middle)`,
].map((words) => new RegExp(`^${words}$`));

// Whether "it" or "the ..." means the whole part, and not one piece of it.
const bare = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^the /, '');
const isWhole = (thing, name) => /^(?:it|the (?:whole )?(?:model|part))$/.test(thing) || bare(thing) === bare(name);

// The view of the model that a whole sentence, in plain words, asks for, or null. `name` is what the part is called.
// It is 'other' for the side opposite to the one on screen, and 'over' for the model turned over: see viewFrom().
export function viewAsked(plain, name = '') {
  const words = tidy(plain);
  for (const pattern of VIEW_ASKED) {
    const m = pattern.exec(words);
    if (!m || (m.groups?.thing && !isWhole(m.groups.thing, tidy(name)))) continue;
    const side = m.slice(1).find((word) => word && word !== m.groups?.thing).replace(/[- ']/g, '');
    return VIEW_OF[side] ?? side;
  }
  return null;
}

// The same for "flip it over" and "turn it upside down", which mean the view only when no part can be in someone's hands.
export const overAsked = (plain) => (/^(?:turn|flip) it (?:over|upside down)$/.test(tidy(plain)) ? 'over' : null);

const FAR = '(?:(?:by )?#|a (?:little bit|bit|little)(?: more| further)?)'; // with # for an angle
const TURN_ASKED = new RegExp(`^(?<verb>turn|rotate|spin|tilt)(?: (?:it|the (?:model|view|part)))?(?: (?<before>${FAR}))?(?: (?:(?:to the )?(?<side>left|right)|(?<rise>up|down)|(?<round>a?round)))?(?: (?<after>${FAR}))?$`);

const WHOLE_TURN = /^(?:spin (?:it|the (?:model|view))|(?:rotate|turn) the (?:model|view))$/; // "turn it" may mean the part in their hands
const BARE_ANGLES = [30, 45, 60, 90, 120, 180, 270, 360]; // what people mean as degrees without saying so

// How far a whole sentence, in plain words, asks to turn the view on from where it is: "rotate it 90 degrees", "turn it a bit to the right",
// "turn it 180", "tilt it up", "spin it around" or only "spin it". In degrees, `around` the upright axis with the front going left, and `down` for the eye, which brings the front up.
// Null for anything else. "Turn it to the left" is here too, but viewAsked() takes it for the left side.
export function turnAsked(plain) {
  const { words, sizes } = readSizes(tidy(plain));
  const angle = sizes.find(({ unit, value }) => unit === 'deg' || (!unit && BARE_ANGLES.includes(value)));
  const said = TURN_ASKED.exec((angle ? [...words.slice(0, angle.from), '#', ...words.slice(angle.to)] : words).join(' '))?.groups;
  if (!said) return null;
  const { verb, before, side, rise, round, after } = said;
  const whole = WHOLE_TURN.test(words.join(' '));
  if ((before && after) || !(before || after || side || rise || round || whole)) return null;
  if (verb === 'tilt' && !rise) return null; // to a side it would lean over
  const far = angle ? angle.value : before || after ? 15 : round || (whole && verb === 'spin') ? 180 : 45;
  if (rise) return { around: 0, down: rise === 'up' ? far : -far };
  return { around: side === 'left' ? far : -far, down: 0 };
}

const ON_SCREEN = '(?:on|in) the (?:screen|view)';
const MODEL = 'the (?:whole )?model';
const FIT_ASKED = new RegExp(`^(?:${[
  'zoom to fit',
  `fit (?:(?:it|${MODEL}) ${ON_SCREEN}|the screen)`,
  `fit (?:(?:it|${MODEL}) )?to (?:the )?screen`,
  'zoom (?:all the way out|out all the way)',
  'reset (?:the )?zoom',
  `cent(?:er|re) (?:the view|(?:it|${MODEL}) ${ON_SCREEN})`,
  `re ?cent(?:er|re)(?: (?:the view|${MODEL}|it ${ON_SCREEN}))?`,
  `i (?:can't|can ?not) see ${MODEL}(?: any ?more)?`,
  `where did ${MODEL} go`,
].join('|')})$`);

// Whether a whole sentence, in plain words, asks to see all of the model from where it is seen now.
export const fitAsked = (plain) => FIT_ASKED.test(tidy(plain));

// The same for "center it" and "recenter it", which mean the view only when nothing else can be meant, as it may be a hole.
export const centerAsked = (plain) => /^(?:re ?)?cent(?:er|re) it$/.test(tidy(plain));

// Whether a whole sentence, in plain words, asks to see the model cut open.
export function insideAsked(plain, name = '') {
  const words = tidy(plain);
  return INSIDE_ASKED.some((pattern) => {
    const m = pattern.exec(words);
    return Boolean(m) && (!m.groups?.thing || isWhole(m.groups.thing, tidy(name)));
  });
}

const CLOSER = /^(?:zoom in on|show me|let me see|look at|where(?: is|'s| are)) the /;
const ONLY_MODEL = /^(?:zoom in on|where(?: is|'s| are)) the /; // the others may be about the real part in front of the camera

// The names of the steps or pieces that a sentence asks to see from closer by: "zoom in on the lid", "where is the slot".
// `words` is the sentence in plain words, and `text` as it was said. Null when a name fits nothing that is on show, or is
// that of a side: "look at the top" does not mean the "top_lid".
export function closerAsked(words, text, part, onCamera = false) {
  const isSide = (name) => !hasNamed(name, part) && Boolean(viewAsked(`show me the ${name}`) || insideAsked(`show me the ${name}`));
  const isShown = (name) => !isSide(name) && stepsNamed(name, part).some((f) => !f.off);
  return piecesListed(onCamera ? ONLY_MODEL : CLOSER, words, text, (names) => names.every(isShown));
}

// Whether that is asked as "what's inside", which in front of the camera may be about the real part.
export const asksWhatsInside = (plain) => /^what(?:'?s| is) inside\b/.test(tidy(plain));

// What can follow a side that is meant itself. After any other word it only says
// where something is: "the top hinge", "the right size", "the front edge".
const AFTER = "of|and|or|but|so|to|at|on|in|from|with|where|which|that|than|then|there|here|it|it's|i|you|we|they|a|the|because|when|if|as|like|for|not|" +
  "is|isn't|are|aren't|was|wasn't|has|hasn't|have|had|looks?|looked|seems?|should|shouldn't|must|needs?|could|can|can't|will|would|won't|does|doesn't|did|didn't|goes|comes|got|gets|" +
  'too|more|less|still|also|just|really|actually|again|now|' +
  'rounder|flatter|longer|shorter|thicker|thinner|wider|narrower|taller|higher|lower|bigger|larger|smaller|deeper|sharper|straighter|steeper|softer|smoother';
const TALKED = { ...WORDS, edge: /side profile|profile|edge on/ }; // "the edge" can be any edge
// "Your right" is how "you're right" is often written down, so that one needs "side" after it.
const MENTIONED = Object.keys(SIDE_NAMES).map((id) => [id, new RegExp(`\\b${THE} (?:${TALKED[id].source})(?: (?:sides?|view|face)\\b|(?<!\\byour right)(?=$|[.,!?;:]| (?:${AFTER})(?![\\w'])))`)]);

// The sides a sentence talks about by name, in the order they come.
export function sidesMentioned(sentence) {
  const plain = tidy(sentence)
    .replace(new RegExp(`\\b(${THE}) (front|back|rear|top|bottom|left|right|inside) (and|or) (?=(?:front|back|rear|top|bottom|left)\\b)`, 'g'), '$1 $2 $3 the ')
    .replace(new RegExp(`\\b(${THE}) left (and|or) (?=right\\b)`, 'g'), '$1 left $2 the ');
  return MENTIONED.map(([id, pattern]) => [id, plain.search(pattern)]).filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1]).map(([id]) => id);
}

const ANY_FACE = REMEMBERED.map((id) => WORDS[id].source).join('|');
const LOOKED_AT = [ // "see the hole in the top" asks for the hole, and "turn it to the left" for no side
  `\\b(?:see|show(?: me)?|view of|look(?:ing)?(?: (?:straight|directly|right|down|up))*(?: (?:at|on|onto|into))?|from) ${THE} (?:${ANY_FACE})\\b`,
  `\\b${THE} (?:${ANY_FACE})(?: side)?(?: of [\\w' ]+?)?(?: is)?(?: (?:straight|directly|right|flat|squarely))? (?:towards?|at|to|faces|facing) (?:me|the camera)\\b`,
].map((words) => new RegExp(words));
const ONE_MORE = new RegExp(`(?:, |\\b(?:and|or|then) )(?:${THE} )?(${ANY_FACE})\\b`, 'g'); // "the front, back and left"
const NOT_A_SIDE = [
  /\b(?:rulers?|tape|calipers?|measur\w*|mm|cm|inch(?:es)?|size|length|width|height|depth|thickness|diameter|how|far|long|wide|deep|thick|tall)\b/,
  /\bclose(?:r|ly|up)?\b(?! (?:it|the|its|your|this|that|them)\b)|\b(?:zoom|finger(?:tip)?|where|which)\b/, // "close the lid" is not "hold it close"
  new RegExp(`\\b(?:${WORDS.details.source})\\b`),
  /\b(?:moves|moving|movement|motion|works|open and close)\b|\bsee .+ move\b|\b(?:open|close)\b.* slowly\b/,
];

// The one side that a question of Claude's asks to be shown, or null: also when it asks for a size, a detail or a movement.
export function sideAsked(question) {
  const plain = tidy(question)
    .replace(/\bunder side\b/g, 'underside')
    .replace(/\bfrom (?:(?:directly|straight|right) )?(above|below|underneath|behind)\b(?! (?:the|its|your)\b)/g, (_, place) => `from the ${VIEW_OF[place]}`)
    .replace(/\b(?:turn|flip|tip|roll|hold) (?:it|the [\w' ]+?) upside down\b/g, '$& to see the bottom');
  if (NOT_A_SIDE.some((words) => words.test(plain)) || !LOOKED_AT.some((words) => words.test(plain))) return null;
  const [side, ...others] = sidesMentioned(plain.replace(/ (?=(?:towards?|faces|facing|straight|directly|flat|squarely)\b)/g, ', '));
  if (others.length || !REMEMBERED.includes(side)) return null;
  return [...plain.matchAll(ONE_MORE)].some(([, word]) => sideCalled(word) !== side) ? null : side;
}

// How people say that a piece moves. The second list also says how something is shaped ("it folds down here"),
// so those words count only when they are shown: "it folds like this".
const MOVING = 'open|close|shut|slide|swing|rotate|spin|flip|pivot|swivel|unfold|retract|move';
const SHOWN_MOVING = `${MOVING}|go|turn|fold|tilt|lift|pop|pull|push|press|roll|drop|come|snap|click|lock|crank|hinge`;
// What hands do to a thing. Many of these are also names of things or shapes: "two screws like this", "the lower bend".
const HANDLED = 'squeeze|twist|unscrew|screw|wind|pump|bend|stretch|extend|pinch';
const does = (verbs) => `(?:${verbs})e?s`;
const HANDLES = `(?<!\\b(?:the|these|those|some|any|more|both|two|three|four|five|six|eight|\\d+|has|have|with|are|of|and|no) )${does(HANDLED)}`;
const IT = "(?:it|this|that|they|these|those|you|we|i|(?:the|this|that|these|those|my|your|its)(?: [\\w']+){1,3}?)";
const WAY = '(?:out|in|up|down|open|shut|closed|back|forwards?|backwards?|around|round|over|off|apart|away|sideways|along|all the way)';
const ITSELF = "(?<!\\b(?:how|where|when|if|once|until|unless|whether|sure|before|after) )\\b(?:it|(?:this|that)(?: [\\w']+){0,2}?)";
const MOVEMENT_SHOWN = [
  // "It goes like this", "you open it like that". In "when I open it it looks like this" the look is shown.
  `(?:\\b(?:${does(SHOWN_MOVING)}|${HANDLES})|\\b(?:it|they|these|those|you|we|i|can|will|would|should|to|gonna) (?:${SHOWN_MOVING}|${HANDLED}))(?: (?!(?:looks?|is|are|was|were|seems?|feels?)\\b)[\\w']+){0,3} (?:like (?:this|that)|this way|that way)\\b`,
  // "Watch how it moves", but not "I want to see how it moves", which asks for it.
  `(?:\\b(?:watch|notice|look(?: at)?)|(?<!\\b(?:to|me|i) )\\bsee|\\b(?:this|that|here)(?: is|'s)) how ${IT} (?:${does(MOVING)}|${MOVING}|turns?|folds?|tilts?|lifts?|comes? (?:off|out|apart)|${HANDLES}|(?<=\\b(?:you|we|i|they|these|those) )(?:${HANDLED}))\\b`,
  `\\b(?:this|that)(?: is|'s) how ${IT} goes?$`,
  `\\bwatch ${IT} (?:${SHOWN_MOVING}|${HANDLED})\\b`,
  // "This slides out", "it opens up here". With other words after it, it may say what is wrong: "it opens up too far".
  `${ITSELF} ${does(MOVING)}(?: ${WAY}){0,2}(?= (?:and|here|there|now|too$|of|from|about|by|\\d)|$)`,
  // "This bit twists", "it clicks open". A place or a size after these tells a shape: "it extends down here".
  `${ITSELF} (?:${does('twist|unscrew|extend')}(?: (?:out|in|off|open|shut|closed))?|${does('click|snap|pop')} (?:open|shut|closed|up|down|out|in|back)(?: (?:open|shut|closed|up|down|out|in))?)(?= (?:and|now|too$)|$)`,
].map((words) => new RegExp(words));
const DENIED = /\b(?:why|not|never|cannot|stop|\w+n't)\b/;

// Whether a sentence says that the person is showing how something moves.
export const movementShown = (sentence) => sentence.split(/[.,!?;:]+(?!\d)/).map(tidy).some((part) => !DENIED.test(part) && MOVEMENT_SHOWN.some((pattern) => pattern.test(part)));

// The words that show a movement, or ''. A pause can cut a sentence in two, so when `text` shows
// none by itself, it is also read as the end of `before`, the phrase heard just before it.
export function movementWords(text, before = '') {
  if (movementShown(text)) return text;
  const joined = `${before.replace(/[\s.,!?;:]+$/, '')} ${text}`;
  return before && movementShown(joined) ? joined : '';
}
