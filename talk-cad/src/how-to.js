// Answers questions about using the page, such as "how do I save this" or "where is the undo button", with where to press and what to say.

import { jointsByHand } from './linkage.js';
import { FILE_KINDS, MM, aloneNamed, cutsAway, fileAsked, goesBothWays, guessesConfirmed, isBody, isFixed, isNameIn, isWhole, jointsNamed, limitSaid, movedByTie, movedName, onlyBought, pieceFileAsked, piecesListed, plainWords, printAsked, removalNamed, sayToRaise, stepsMoved, stepsNamed, stepsToRedo, stepsToUndo, turnedTo, unitsAsked, wholeFactor, wholeToSize, workingJoints } from './model.js';
import { fitAsked, insideAsked } from './sides.js';
import { ALL_RIGHT, TO_TRY, bitMore, pieceNames, stepNames } from './sayings.js';

const WHO = '(?:i|we|you)';
const WAYS = [
  `(?:(?:tell me|show me|explain|do you know|i don't know) )?how (?:(?:do|can|could|would|should) ${WHO}|${WHO} (?:do|can|could|would|should)|to)`,
  '(?:can|could) i', // "can we" mostly asks to do it
  '(?:is it possible|is there (?:a|any) way|am i able) to',
  `(?:where|what|which button) (?:do|can|should) ${WHO} (?:press|click|tap|go) to`,
  `where (?:do|can|could|should) ${WHO}`,
];
const HERE = '(?: (?:here|in (?:this|the) app|on (?:this|the) page))?';
const ASKS_HOW = new RegExp(`^(?:${WAYS.join('|')}) (.+?)${HERE}$`);
const ASKS_WHERE = new RegExp(`^where(?:'s| is| are| (?:do|can) ${WHO} find) (?:(?:the|my) )?(.+?)${HERE}$`);

const whole = (...ways) => new RegExp(`^(?:${ways.join('|')})$`);
const IT = '(?:it|this|that|(?:the|this|my) (?:(?:whole|3[- ]?d) )?(?:model|part|thing|design))';
const MIC = '(?:(?:the|my) )?(?:mic|mike|microphone)';
const CAMERA = '(?:(?:the|my|a) )?(?:camera|webcam)';
const LIGHT = '(?:the )?lights?';
const VOICE = '(?:the )?(?:read(?:ing)?[ -](?:aloud|out loud)|voice|sound)';
const ALOUD = '(?:aloud|out loud)';
const ON_COMPUTER = '(?: (?:to|on) (?:my|the|this) (?:computer|laptop|desktop|mac|pc|phone))?';
const EARLIER = '(?:saved|earlier|old|older|previous|last|other)';

// What to say for each kind of file that fileAsked() knows.
const SAVE_WORDS = { stl: 'save it as an STL', '3mf': 'save it as a 3MF', step: 'save it as a STEP', glb: 'save it as a GLB', json: 'save the project', film: 'save the animation', pieces: 'save the pieces side by side' };

// "Where is my file", "where did you save it": about a file that was just saved. An earlier or old one is in the app's own list.
// "My step" may be a step of the part, and "the film" the one that plays, so those need "file" or "save".
const KINDS = Object.values(FILE_KINDS).join('|');
const FILE = `(?:(?:the|my|that|this|your) )?(?:(?:new|saved|downloaded|exported) )?(?:(?:(?:${KINDS})[ -])?(?:file|download)|${FILE_KINDS.stl}|${FILE_KINDS['3mf']}|${FILE_KINDS.glb})s?`;
const SAVED = `(?:${IT}|them|those|${FILE}|(?:the|my) (?:${KINDS}|pieces|parts|work))`;
const WHERE = '(?:where|(?:in |to )?(?:what|which) (?:folder|place))';
const ASKS_FILE = whole(...[
  `${WHERE}(?:'s| is| are) ${FILE}(?: saved)?`,
  `${WHERE} did ${FILE} (?:go|end up)`,
  `${WHERE} (?:(?:did|have) ${WHO}|(?:do|will) you|(?:did|does) (?:it|the (?:app|page|browser))) (?:just )?(?:saved?|download(?:ed)?|export(?:ed)?)(?: ${SAVED})?`,
  `${WHERE} (?:did|do|does) ${SAVED} get (?:saved|downloaded|exported)`,
  `${WHERE}(?:'s| is| are| was| were| did| does) ${SAVED} (?:being )?(?:saved?|download(?:ed)?|exported)`,
  `(?:where|how) (?:do|can) ${WHO} find ${FILE}`,
].map((way) => `${way}(?: (?:to|in))?${ON_COMPUTER}`));

// "Watch it back" can only be about a recording. Saving one is ending it, as in "stop and save".
const RECORDING = '(?:(?:the|my|this|that|a|an|all|your) )?(?:(?:last|latest|earlier|old|older|previous|other|saved) )?(?:recording|session recording|recorded session)s?';
const ASKS_RECORDINGS = whole(
  `${WHERE}(?:'s| is| are| was| were| did| do| does) ${RECORDING} (?:being |get )?(?:saved?|kept|stored|go|end up)(?: (?:to|in))?${ON_COMPUTER}`,
  `${WHERE} (?:do|did|have|will) ${WHO} (?:just )?(?:saved?|keep|kept|stored?|put) ${RECORDING}(?: (?:to|in))?${ON_COMPUTER}`,
);
const FINDS_RECORDING = whole(
  `(?:find|see|watch|open|play|view|look at|get to|go to|get) ${RECORDING}(?: back| again)?${ON_COMPUTER}`,
  `(?:watch|play) ${IT} back`,
  `watch ${IT} again`,
);
const ENDS_RECORDING = whole('(?:stop|end|finish)(?: the| this| my)? recording(?: and save(?: it)?)?', 'save (?:the|this|my) recording');

// The words beside a size that nobody has confirmed: "guess", or "chosen for you" in a part made from words alone.
const QUOTE = `["'“”]?`;
const MARK = `(?:(?:the|a|this|that) )?(?:(?:word|mark|label|text)s? )?${QUOTE}(?:(?:still )?(?:a )?guess(?:es|ed)?|chosen for (?:you|me))${QUOTE}(?: (?:mark|label)s?)?(?: (?:beside|next to|by|behind|after|on|at) (?:(?:the|a|this|that|my|some|these|those) )?(?:size|number)s?)?`;
const MARKED = '(?:it|this|that|they|these|those|(?:(?:the|a|this|that|my|some|these|those|all|all the|some of the|so many) )?(?:size|number|dimension|measurement)s?)';
const ASKS_MARK = whole(...[
  `what (?:does|do) ${MARK} (?:mean|stand for)`,
  `what(?:'s| is) (?:meant by ${MARK}|a ${QUOTE}guess${QUOTE})`, // "what is still a guess" asks for the sizes
  `why (?:does|do) ${MARKED} (?:all )?say ${MARK}`,
  `why (?:is|are) ${MARKED} (?:all )?(?:(?:marked|labell?ed|called)(?: as)? )?${MARK}`,
].map((way) => `${way}${HERE}`));

// The buttons for the camera and photos are in a box on the start screen, and under the picture once there is one.
// While the example plays or a size is measured neither is on screen, so the way there comes first.
const VIDEO_BOX = 'in the box “Model from video”';
const toStart = ({ mode, back }) => (mode === 'idle' ? 'press' : `press ${mode === 'measure' ? 'Cancel, then ' : ''}“${mode === 'playing' ? 'Stop the example' : back}”, then`);
const underPicture = ({ mode }, button) => (mode === 'measure' ? `press Cancel, then ${button} under the picture` : `press ${button} under the picture`);
const hasPicture = ({ mode }) => ['live', 'photo', 'measure'].includes(mode);
const sentence = (words) => `${words[0].toUpperCase()}${words.slice(1)}.`;

const whereToOpen = ({ mode }) => (mode === 'idle' ? 'press “Open a project”, below the two ways to start' : 'press Save, then “Open a project”');

// Kinds of file from other programs, as they are said and as a file's name ends. None of them can be opened.
const OTHER_FILES = Object.entries({
  STL: FILE_KINDS.stl, STEP: FILE_KINDS.step, GLB: FILE_KINDS.glb, OBJ: 'obj|o[ -]b[ -]j', '3MF': '\\.?(?:3|three)[ -]?m[ -]?f', DXF: 'd[ -]?x[ -]?f', DWG: 'd[ -]?w[ -]?g', IGES: 'ige?s|i[ -]g[ -](?:e[ -])?s',
});
// "The STL" may be the one that was just saved, so that is for Claude.
const BRINGS_IN = /^(import|upload|open(?: up)?|load(?: up)?|bring(?: in)?) (?:(?:an?|my|another|some|any) )?(?:existing )?(.+?)(?: (?:in|into|to)(?: (?:it|this|talk[- ]?cad|(?:the|this) (?:app|page)))?)?(?: from (?:my|the|this) (?:computer|laptop|phone))?$/;
const CAD = '(?:cad|(?:3|three)[- ]?d)';
const ANY_CAD_FILE = whole(`${CAD}[ -]files?`);
const ANY_MODEL = whole(`(?:${CAD} )?(?:file|model|part|design)s?`);

// The kind of file that "import an STL" is about, or 'other' for "import a model". Null for anything else.
// "Open a step" and "open a part" may be about the model, but only a file is imported or uploaded.
function otherFileAsked(words) {
  const [, verb, thing] = BRINGS_IN.exec(words) ?? [];
  if (!verb) return null;
  const onlyFiles = /^(?:import|upload)$/.test(verb);
  if (/^steps?$/.test(thing) && !onlyFiles) return null;
  const [kind] = OTHER_FILES.find(([, names]) => whole(`(?:${names})s?(?:[ -](?:file|model)s?)?`).test(thing)) ?? [];
  return kind ?? (ANY_CAD_FILE.test(thing) || (onlyFiles && ANY_MODEL.test(thing)) ? 'other' : null);
}
const opensOnly = (kind) => `Talk CAD opens only its own project files and photos, not ${kind === 'other' ? 'files from other CAD programs' : `${kind} files`}`;

// What to say when a file of that name can't be opened, or null when its ending is not one of those kinds.
export function otherFileSaid(name) {
  const [, ending] = /\.([^.]+)$/.exec(name.toLowerCase()) ?? [];
  const [kind] = OTHER_FILES.find(([, names]) => whole(names).test(ending)) ?? [];
  return kind ? `${opensOnly(kind)}.` : null;
}

// What they may hold up to the camera.
const REAL = `(?:${IT}|something|(?:(?:a|an|the|my|this|that|another) )?(?:(?:real|actual|physical) )?(?:part|thing|object))`;

const STARTS_CAMERA = [`(?:turn|switch) on ${CAMERA}`, `(?:turn|switch) ${CAMERA} (?:back )?on`, `(?:start|open|enable) ${CAMERA}`];
const ENDS_CAMERA = whole(`(?:turn|switch) off ${CAMERA}`, `(?:turn|switch) ${CAMERA} (?:back )?off`, `(?:stop|end|disable) ${CAMERA}`);
const FLIPS_CAMERA = whole(`(?:flip|switch) (?:${CAMERA}|(?:the |my )?cameras)`, '(?:use|switch to) (?:the|my) (?:other|front|back|rear) camera');

// All of the model, as "zoom to fit" shows it. "The screen" may be one on the part.
const ALL_OF_IT = whole(`(?:see|view|look at|get back to|go back to) (?:all of ${IT}|${IT} all|(?:the|my) whole (?:model|part|thing|design)|everything)`);
const seesAll = (words) => ALL_OF_IT.test(words) || (fitAsked(words) && !words.includes('screen'));

// A piece or step in general, as in "how do I hide a piece" or "how do I delete something".
const KIND = '(?:piece|part|step|component|feature|bit|thing|object)s?';
const ANY_PIECE = whole(
  'something|anything|one|some|some of (?:it|them)',
  `(?:(?:a|an|one|some|any|single|moving|hidden|of the|of its|of my) )*${KIND}(?: (?:of|on|in|from) ${IT})?`,
  '(?:the|this|that|these|those|its) (?:(?:moving|hidden) )?(?:piece|step|component|feature)s?',
);
const POINTED = /^(?:it|this|that|them)$/;
const ON_PAGE = /\b(?:app|page|window|tab|screen|browser|camera|mic|mike|microphone|light|picture|photo|image|video|film|recording|file|download|project|list|menu|button|example|ruler|background|sound|voice)s?\b/;

// What "hide a piece" or "hide the lid" is about, after one of these verbs: { name }, or {} for no piece in particular.
// Null when it is nothing on the part. Before there is a model, any name may be that of a piece, unless it is something of the page.
function pieceAsked(verbs, words, part, onScreen = true) {
  const [, thing] = new RegExp(`^(?:${verbs}) (.+)$`).exec(words) ?? [];
  if (!thing) return null;
  if (ANY_PIECE.test(thing) || (onScreen && POINTED.test(thing))) return {};
  const [, article, name] = /^((?:one of |all )?(?:the|my|its|this|that|an?) )?(.+)$/.exec(thing);
  if (stepsNamed(name, part).length || jointsNamed(name, part).length) return { name };
  return article && !part.features.length && !ON_PAGE.test(name) ? {} : null;
}

const HIDES = 'hide';
const SHOWS = 'show|unhide|bring back';
const REMOVES = 'remove|delete|get rid of|erase|take away';
const MOVES = 'move|shift|nudge|reposition';
const SWINGS = 'open|open up|close|shut';
const TURNS = 'turn|rotate|spin|swing';
const SLIDES = 'slide|pull|pull out|push in';
// A picture that was added or taken, as in "the last photo" or "that image of it". One "on the lid" is on the part.
const PICTURE = '(?:photo|picture|image)s?';
const KEPT_PICTURE = `(?:(?:(?:one|some|all|any) of )?(?:an?|the|my|this|that|these|those|one|some|all|all the|all my) )?(?:(?:last|latest|newest|new|first|second|third|old|older|previous|other|wrong|bad|blurry|extra|added|uploaded) )*${PICTURE}(?: of ${IT})?(?: (?:that )?i (?:just )?(?:added|took|uploaded))?(?: from (?:the|this|my) (?:project|file|project file|row|list|app|page))?`;
const TAKES_OUT = whole(`(?:${REMOVES}|take out|throw away|throw out|discard) ${KEPT_PICTURE}`, `(?:take|throw) ${KEPT_PICTURE} (?:out|away)`);
const MADE_TO = /^(?:make|get|let) (.+?) (?:to )?(move|open|close|shut)$/; // "how do I make the lid open"
const MAKES_MOVE = whole(`(?:make|get|let) ${IT} (?:to )?(?:move|moving)`);
const STOPS = whole(`(?:stop|end|pause) (?:${IT}(?: (?:from )?(?:moving|playing))?|moving|playing|the (?:movement|motion|animation))`, `make ${IT} stop`);
const PLAYED = `(?:${IT}|the (?:movement|motion|animation))`;
const CHANGES_PACE = whole(...[
  `(?:slow|speed) (?:${PLAYED} )?(?:down|up)`,
  `(?:slow down|speed up) ${PLAYED}`,
  `(?:play ${PLAYED}|make ${PLAYED} play) (?:slower|faster)`,
  `(?:change|set|adjust) the (?:(?:play(?:ing|back)?|animation) )?speed(?: of ${PLAYED})?`,
].map((way) => `${way}(?: a (?:bit|little))?`));
const WAY = /(?: (?:around|round|over|back|left|right|open|shut|closed|up|down|out|in))+$/;
const NUDGED = /(?: (?:a (?:little|tiny|bit|little bit|tiny bit)|slightly|around|over|up|down|left|right|somewhere else|to (?:the (?:side|left|right)|another (?:place|spot))))+$/;
const isOff = (f) => Boolean(f.off);

// The first of these sentences whose piece or step the command itself would find, so that what the answer says works.
const working = (start, sentences, fits) => sentences.find((said) => piecesListed(start, plainWords(said), said, fits));
const orSay = (words) => (words ? `, or say "${words}"` : '');
const inSteps = (button, words) => `Open Steps beside the model and press ${button}${orSay(words)}.`;

// The piece with a slider that was asked about, or else the first one.
function pieceMoved(name, part) {
  const sliders = jointsByHand(part).filter((j) => workingJoints(part).some(({ id }) => id === j.id));
  const meant = name ? jointsNamed(name, part) : [];
  const asked = meant.find(({ id }) => sliders.some((j) => j.id === id));
  if (asked) return { joint: asked, called: meant.length > 1 || sameName(part.name, name) ? movedName(asked, part) : name };
  const joint = sliders.find((j) => jointsNamed(movedName(j, part), part).length) ?? sliders[0];
  return joint && { joint, called: movedName(joint, part) };
}

// What "open the lid", "rotate the base" or "make the lid move" is about, as pieceAsked() tells, or null when Claude has to work it out:
// for a name that fits several joints, or none while something else moves. Turning and sliding need a name and a joint that goes that way, as they may also be about the design.
function swingAsked(words, part, onScreen = true) {
  const [, thing, does] = MADE_TO.exec(words) ?? [];
  const said = does ? `${does} ${thing}` : words;
  const opens = pieceAsked(does === 'move' ? 'move' : SWINGS, said, part, onScreen && part.features.length > 0); // before there is a model, "open it" may be about a file
  const asked = opens ?? [TURNS, SLIDES].map((verbs) => pieceAsked(verbs, said.replace(WAY, ''), part, false)).find((found) => found?.name);
  if (!asked?.name || !workingJoints(part).length) return asked ?? null;
  const joints = jointsNamed(asked.name, part);
  const slides = new RegExp(`^(?:${SLIDES}) `).test(said);
  return joints.length === 1 && (opens || (joints[0].type === 'slide') === slides) ? asked : null;
}

// How to move a piece by hand, and the words for it: "close the lid" when that was asked, or an angle for what turns both ways or was to be turned.
function byHand(words, name, part) {
  const { joint, called } = pieceMoved(name, part) ?? {};
  if (!called) return null;
  const [, , does] = MADE_TO.exec(words) ?? [];
  const verb = does ?? words.split(' ')[0];
  const angles = () => [
    ...TO_TRY.angle({ ...part, joints: [joint] }),
    ...(new RegExp(`^(?:${TURNS})$`).test(verb) ? [`turn the ${called}${joint.now + 30 > joint.max ? ' back' : ''} 30 degrees`] : []),
  ].find((said) => turnedTo(said, part)?.joints.length === 1);
  const say = /^(?:close|shut)$/.test(verb) ? `close the ${called}` : (verb !== 'open' && angles()) || `open the ${called}`;
  return `Drag the ${called} or its slider under the model${orSay(say)}.`;
}

// The ways to ask about the ends of a joint. `more` is there when it should go further than it does.
const GOES = '(?:go|open|move|turn|rotate|swing|bend|tilt|fold|slide|swivel|twist|spin|extend)s?(?: (?:up|out|round|around))?';
const GOING = '(?:going|opening|moving|turning|rotating|swinging|bending|tilting|folding|sliding|swivell?ing|twisting|spinning|extending)(?: (?:up|out|round|around))?';
const A_LIMIT = '(?:(?:joint|angle|travel|movement|motion) )?limits?';
const SETS = '(?:set|change|add|put|adjust|edit|choose|lower|reduce|(?<more>raise|increase|extend|widen))';
const ASKS_LIMIT = [
  `${SETS} (?:(?:an?|the|its|my|another) )?(?:new )?${A_LIMIT}(?: (?:of|for|on|to) (?:how (?:far|wide|much) )?(?<name>.+?)(?: (?:can )?${GOES})?)?`,
  `${SETS} (?<name>.+)'s ${A_LIMIT}`,
  `give (?<name>.+) a ${A_LIMIT}`,
  `(?:limit|restrict|control|${SETS}) how (?:far|wide|much) (?<name>.+?) (?:(?:can|should|may) )?${GOES}`,
  '(?:limit|restrict) (?:(?:the|its) (?:movement|motion|travel)|(?:the (?:movement|motion|travel) of )?(?<name>.+))',
  `(?:stop|keep|prevent) (?<name>.+?) (?:from )?${GOING} (?:(?:too|so|that|as) (?:far|wide|much)|any (?:further|farther|more|wider)|all the way)`,
  `(?:let|make|get|allow|have) (?<name>.+?) (?:(?:be able )?to )?${GOES} (?:(?:a bit|a little|even|much|some) )?(?:(?<more>further|farther|more|wider)|less(?: far)?)`,
].map((way) => new RegExp(`^${way}$`));
const ANY_JOINT = whole('(?:an?|one|any|the|my) joints?');

// What a question about how far a piece may go is about: { name, more }, without a name for no piece in particular.
// Null when it is about something else, or when the name fits several joints or a size.
function limitAsked(words, part) {
  if (['limit', 'limits'].some((name) => isOnPart(name, part))) return null;
  const found = ASKS_LIMIT.map((way) => way.exec(words)?.groups).find(Boolean);
  if (!found) return null;
  const more = Boolean(found.more);
  if (!found.name || ANY_JOINT.test(found.name)) return { more };
  const asked = pieceAsked('limit', `limit ${found.name}`, part);
  if (!asked || (asked.name && (isSize(asked.name, part) || jointsNamed(asked.name, part).length > 1))) return null;
  return { ...asked, more };
}

// The next round place past the open end of a joint, in degrees or mm. Undefined for a hinge that has no room left in a full turn.
function furtherEnd({ type, min, max }, unit) {
  if (type !== 'slide') return [10, 20, 30, 45, 60, 90, 120, 150, 180, 270, 360].find((v) => v > max && v - Math.min(min, 0) <= 360);
  return max > 0 ? bitMore(max / MM[unit], unit) * MM[unit] : undefined;
}

// The sentence that gives the piece that was asked about, or else the first one that takes it, another end. Undefined when the limit command takes none.
function sayLimit({ name, more }, part, unit = 'mm') {
  const meant = name ? jointsNamed(name, part) : [];
  const called = meant.length && !sameName(part.name, name) ? name : null;
  const sentences = (joint) => {
    if (more) {
      const to = movedByTie(joint, part) ? undefined : furtherEnd(joint, unit); // what a tie moves goes no further by itself
      return to === undefined ? [] : [sayToRaise(joint, to, { name: called, opens: !goesBothWays(joint) }, part, unit)];
    }
    const own = TO_TRY.limit({ ...part, joints: [joint] });
    return [called, null, movedName(joint, part)].flatMap((it) => own.map((said) => (it ? said.replace(/^the .+(?= only )/, () => `the ${it}`) : said)))
      .filter((said) => limitSaid(plainWords(said), part)?.joint.id === joint.id);
  };
  return (meant.length ? meant : workingJoints(part)).flatMap(sentences).find(Boolean);
}

// For a model on which nothing can move now: what to say to change that. Saying it would leave the example, so there it is left out.
function nothingMoves({ part, own }, name) {
  if (part.joints?.some((j) => !isFixed(j))) return 'The pieces that move are hidden now: say "show everything" to see them.';
  const solid = part.features.filter((f) => !f.off && !cutsAway(f));
  const pieces = pieceNames({ ...part, features: solid });
  const piece = name && stepsNamed(name, part).some((f) => solid.includes(f)) ? name : new Set(solid.map((f) => f.group)).size > 1 && pieces[0];
  const example = !piece ? 'add a lid on a hinge' : /\b(?:drawer|tray|slider)$/.test(piece) ? `let the ${piece} slide out` : `put the ${piece} on a hinge`;
  return `Nothing on this model can move yet${own ? `: to change that, say for example "${example}"` : ''}.`;
}

// Printing or saving one piece, or all of them apart. "A part" alone may be the whole model.
const PRINTS = '(?:(?:3|three)[- ]?d[- ])?print';
const TO_FILE = `(?:${PRINTS}|save|export|download)`;
const BY_ITSELF = '(?:alone|separately|by itself|on its own)';
const ONE_TO_FILE = whole(`${TO_FILE} (?:(?:only|just) )?(?:(?:(?:a|one|any|a single|one single|only one|the) (?:piece|component)|(?:one|a single|only one) part)(?: (?:of|from) ${IT})?|one of (?:them|(?:the|its|my) (?:piece|part|component)s)|(?:a )?part of it)(?: ${BY_ITSELF})?`);
const EACH_TO_FILE = whole(`${TO_FILE} (?:(?:all )?(?:(?:the|its|my) )?|all of (?:the|its|my) )(?:(?:separate|single|individual) )?pieces(?: (?:apart|separately|individually|one by one|one at a time|side by side|on their own|(?:as|in|to) (?:separate|different) files))?`);
const ONLY_THE = new RegExp(`^${TO_FILE} (?:only|just) the (.+)$`);
const soldOnly = (steps, part) => onlyBought(steps.filter((f) => !f.off), part);

// Which piece "print only the lid" or "save one piece" is about: { name, format }, {} for no piece in particular, or { each: true } for all of them apart. Null for anything else.
function pieceToFile(said, part) {
  if (['piece', 'pieces'].some((name) => isOnPart(name, part))) return null;
  if (ONE_TO_FILE.test(said)) return {};
  if (EACH_TO_FILE.test(said) || fileAsked(said, part) === 'pieces') return { each: true };
  const words = said.replace(new RegExp(` ${BY_ITSELF}$`), '');
  const { piece, format } = pieceFileAsked(words, part) ?? {};
  if (typeof piece === 'string') return new Set(aloneNamed(piece, part).shown.map((f) => f.group ?? '')).size === 1 ? { name: piece, format } : null; // which one is for Claude to find out
  const [, thing] = (!part.features.length && ONLY_THE.exec(words)) || [];
  return thing && !ON_PAGE.test(thing) && !whole(IT).test(`the ${thing}`) && fileAsked(`save the ${thing}`) === null ? {} : null;
}

// The first piece that is not bought and has a name that means all of it and nothing else.
function pieceToMake(part) {
  return [...pieceNames(part), ...stepNames(part)].find((name) => {
    const shown = aloneNamed(name, part)?.shown ?? [];
    const [group, ...more] = new Set(shown.map((f) => f.group ?? ''));
    return shown.length > 0 && !more.length && !soldOnly(shown, part) && part.features.every((f) => f.off || !isBody(f) || (f.group ?? '') !== group || shown.includes(f))
      && pieceFileAsked(`print the ${name}`, part)?.piece === name;
  });
}

// "Make it bigger" or "scale the whole thing down": all of the model, and which way. Null for a piece of it.
const SCALES = [
  /^make (?<thing>.+?)(?: (?:a (?:little |tiny )?bit|a little|slightly|much|a lot))? (?<way>bigger|larger|smaller)$/,
  /^scale (?<way>up|down) (?<thing>.+)$/,
  /^scale (?<thing>.+?)(?: (?<way>up|down))?$/,
  /^(?<way>enlarge|shrink) (?<thing>.+)$/,
];
function scaleAsked(words, part) {
  const { thing, way } = SCALES.map((pattern) => pattern.exec(words)?.groups).find(Boolean) ?? {};
  if (!thing || !(whole(IT).test(thing) || isWhole(thing, part))) return null;
  return { smaller: ['smaller', 'down', 'shrink'].includes(way) };
}

// Why there is no movement to play, or null when there is one.
function cannotPlay(now) {
  if (now.empty) return 'There is no model yet, so there is nothing to play.';
  if (now.playing || now.plays) return null;
  return workingJoints(now.part).length ? 'There is no movement to play now.' : nothingMoves(now);
}

// `asks` tells whether plain words, without "how do I", are about the topic. `button` is what its button may be called.
// `answer` gets what was asked and how the page is now: whether it is `empty`, has an `earlier` part to open, and the name of the file `saved` last.
// Those marked `pieces` are about working with the model. Their answers also get the `part`, whether it is their `own` or the example, how many `pieces` are drawn, whether they are spread
// `apart` or some are lifted `out`, whether the model is cut open (`inside`), and whether it has a movement that `plays` or is `playing` now.
// `recordings` is there when the page can record: the folder they are in (`home`), whether one is running (`on`) or being saved (`ending`), whether the panel has the list (`listed`), and whether it does not build (`only`).
// `guesses` is how many sizes are still guesses, and `invented` whether the part is made from words alone: then there is nothing to confirm, and no button for it.
// `mode` is what stands beside the model: 'idle' for the start screen, 'playing' for the example, 'talk' for the mic alone, 'live' for the camera, 'photo', or 'measure' while measuring.
// `kept` tells how many pictures of the part are kept, `removable` whether the one being measured on is one of them, and `filed` whether the part is in a recording by the time the start screen shows.
// `back` is the button that leads from there to the start screen, `live` whether the camera is on, also while measuring, and `unit` the one that sizes are shown in.
const TOPICS = {
  file: {
    asks: () => false, // ASKS_FILE finds it, in the whole sentence
    answer: (_, { empty, saved }) => {
      if (saved) return `${saved} is in your browser's downloads folder, usually Downloads, unless the browser asked you for another place.`;
      return `No file has been saved yet${empty ? ', and there is nothing to save' : `: press Save at the top, or say "${SAVE_WORDS.stl}"`}.`;
    },
  },
  recordings: {
    asks: (words) => ENDS_RECORDING.test(words) || FINDS_RECORDING.test(words),
    button: whole('(?:stop|end|finish)(?: the)? recording', 'stop and save', 'all recordings'),
    answer: (words, { recordings: { home, on, ending, listed, only } }) => {
      if (ENDS_RECORDING.test(words) || /^(?:stop|end|finish) /.test(words)) {
        if (ending) return 'The recording is already ending, and is saved by itself.';
        if (on) return 'Press “Stop and save”, or say "stop and save".';
        return `Nothing is being recorded now. To begin, press ${only ? '“Start recording”' : '“Start camera” or “Start talking”'} on the start screen.`;
      }
      const files = `The files are in ${home}.`;
      if (listed) return `They are listed on this page under Recordings: press one to watch it back. ${files}`;
      const after = ending ? 'Once this one is saved, press' : on ? 'Say "stop and save" to end this one, then press' : 'Press';
      return `${after} “Watch it back” to see it, or “All recordings” for the list. ${files}`;
    },
  },
  onePiece: { // before `print` and `save`, which would take all the pieces for the whole model
    pieces: true,
    asks: (words, part) => pieceToFile(words, part) !== null,
    answer: (words, { empty, part, pieces }) => {
      if (empty) return 'There is nothing to print or save yet.';
      if (pieces < 2) return `The model is only one piece now: press Save at the top and then STL, or say "${SAVE_WORDS.stl}".`;
      const { each, name, format } = pieceToFile(words, part);
      const fits = name && !soldOnly(aloneNamed(name, part).shown, part);
      const piece = fits ? name : pieceToMake(part);
      if (each || !piece) return 'Press Save at the top and then “STL, pieces apart”, or say "print all the pieces".';
      const save = SAVE_WORDS[format ?? 'stl'].replace('it', `the ${piece}`);
      return (format ?? 'stl') === 'stl' ? `Say "print the ${piece}", or "${save}".` : `Say "${save}".`;
    },
  },
  print: {
    asks: (words) => printAsked(words) || whole(`(?:(?:3|three)[- ]?d[- ])?print(?: ${IT})?(?: (?:on|with) (?:a|my|the) (?:(?:3|three)[- ]?d[- ])?printer)?`).test(words),
    button: whole('(?:(?:3|three)[- ]?d[- ])?print(?:ing)?'),
    answer: (words, { empty }) => {
      if (empty) return 'There is nothing to print yet.';
      return `Press Save at the top and then ${fileAsked(words) === '3mf' ? '3MF, or say "print it as a 3MF"' : 'STL, or say "print it"'}.`;
    },
  },
  save: {
    asks: (words, part) => fileAsked(words, part) !== null || whole(`(?:save|export|download)(?: (?:${IT}|(?:the|my) file|everything))?${ON_COMPUTER}`).test(words),
    button: whole('save', 'export', 'download'),
    answer: (words, { empty }) => (empty ? 'There is nothing to save yet.' : `Press Save at the top, or say "${SAVE_WORDS[fileAsked(words)] ?? SAVE_WORDS.stl}".`),
  },
  undo: {
    asks: (words) => stepsToUndo(words) !== null,
    button: whole('undo'),
    answer: () => 'Press Undo at the top, or say "undo that".',
  },
  redo: {
    asks: (words) => /^redo\b/.test(words) && stepsToRedo(words) !== null, // "put it back" may mean a piece
    button: whole('redo'),
    answer: () => 'Press Redo at the top, or say "redo".',
  },
  name: {
    asks: whole(
      `(?:re)?name (?:${IT}|(?:the|this|my) (?:project|file))`,
      `(?:change|edit|set) (?:the|its|my) (?:(?:part|model|project|design|file)(?:'s)? )?(?:name|title)(?: of (?:${IT}|(?:the|this|my) (?:project|file)))?`,
      `give ${IT} (?:a|another) (?:(?:new|different|better) )?name`,
      `call ${IT} something else`,
    ),
    button: whole('name', 'rename'),
    answer: () => 'Type over the name at the top, or say "rename it to phone stand".',
  },
  new: {
    asks: whole('(?:start|start on|begin|make|do|create|open) (?:a new|the next) (?:part|model|project|design)', 'start another (?:part|model|project|design)', 'start (?:over|from (?:scratch|zero))'),
    button: whole('new', 'new (?:part|project|model)'),
    answer: () => 'Press New part at the top, or say "new part".',
  },
  open: {
    asks: whole(
      '(?:open|load) (?:an?|the|my|another) (?:project|file)s?',
      `(?:open|load|find|see|get|get back|get back to|go back to|bring back|return to|continue) (?:(?:an?|the|my|one of my) )?(?:${EARLIER} )+(?:part|model|project|design|file)s?`,
    ),
    button: whole('open', 'open(?: an?)? (?:project|file)', 'earlier parts?'),
    answer: (_, now) => sentence(`${whereToOpen(now)}${now.earlier ? ', or say "open my last part"' : ''}`),
  },
  import: {
    asks: (words) => otherFileAsked(words) !== null,
    answer: (words, now) => `${opensOnly(otherFileAsked(words))}: for a project, ${whereToOpen(now)}.`,
  },
  size: {
    asks: whole(`(?:change|edit|adjust|set|correct|fix|modify) (?:(?:an?|the|its|my|one of the) )?(?:size|dimension|measurement)s?(?: of ${IT})?`, `resize ${IT}`),
    answer: () => 'Type over the number under Sizes, or say it, as in "make the wall 3 mm".',
  },
  scale: {
    asks: (words, part) => scaleAsked(words, part) !== null,
    answer: (words, { empty, part, own, unit }) => {
      if (empty) return 'There is no model yet, so there is nothing to resize.';
      const { smaller } = scaleAsked(words, part);
      const now = { inches: unit === 'in' };
      const fits = (factor) => factor && factor < 1 === smaller;
      const says = own ? [
        TO_TRY[smaller ? 'shrinks' : 'grows'](part).find((said) => fits(wholeFactor(said, part))),
        [...TO_TRY.toLength(part, now), ...TO_TRY.otherLengths(part, now)].find((said) => fits(wholeToSize(said, part, unit)?.factor)),
      ].filter(Boolean) : []; // saying it may leave the example
      return says.length ? `Say ${says.map((said) => `"${said}"`).join(', or ')}.` : 'Type over the numbers under Sizes.';
    },
  },
  guess: { // before `remove`, for "how do I get rid of the guesses"
    asks: whole(
      '(?:confirm|accept|approve) (?:(?:an?|the|my|this|that|these|those|all|all the|all of the|one of the) )?(?:size|guess|dimension|measurement|number)(?:e?s)?',
      "(?:confirm|say|tell you)(?: that)? (?:a|the|all the) (?:size|guess|dimension|measurement|number)(?:e?s)? (?:is|are) (?:right|correct)",
      '(?:get rid of|remove|delete|clear|fix|settle|change|correct) (?:(?:an?|the|my|this|that|these|those|all|all the|all of the) )?guess(?:es)?(?: (?:mark|label)s?)?',
    ),
    answer: (words, { empty, part, own, guesses, invented }) => {
      const chosen = /\bchosen\b/.test(words) || (invented && !empty);
      const means = chosen ? '“Chosen for you” beside a size means that Claude chose it, for a part made from words alone.' : '“Guess” beside a size means that Claude judged it by eye.';
      if (empty) return `${means} There is no model yet, so no size has that mark.`;
      if (invented) return `${means} There is nothing to confirm: to change a size, type over its number under Sizes.`;
      if (!guesses) return `${means} No size is a guess now: to change one, type over its number under Sizes.`;
      const press = "To settle a guess, press “That's right” beside it";
      return own && guessesConfirmed(ALL_RIGHT, part) ? `${means} ${press}, type over the number, or say "${ALL_RIGHT}".` : `${means} ${press} or type over the number.`;
    },
  },
  turn: {
    asks: whole(
      `(?:turn|rotate|spin|tilt|flip) (?:${IT}|the (?:3[- ]?d )?view)(?: (?:around|round|over))?`,
      'move the (?:3[- ]?d )?(?:model|view)(?: around)?',
      `(?:see|look at|view) ${IT} from (?:(?:the|an|all|every|any) )?(?:other|another|different|all)?(?: ?(?:side|angle|direction)s?)`,
    ),
    answer: () => 'Drag the model, press Front, Top or Side under it, or say "show me the back".',
  },
  mic: {
    asks: whole(`(?:turn|switch) (?:on|off) ${MIC}`, `(?:turn|switch) ${MIC} (?:back )?(?:on|off)`, `(?:mute|unmute|start|stop|enable|disable|use) ${MIC}`, '(?:un)?mute(?: (?:it|you|myself))?', 'stop (?:it|you) (?:from )?listening'),
    button: whole('mic', 'mike', 'microphone', 'mute'),
    answer: () => 'Press Mic beside the box for typing to turn it on or off, or say "mute" to turn it off.',
  },
  measure: {
    asks: whole(`measure(?: (?:${IT}|something|(?:a|the) (?:size|distance|length)))?(?: (?:on|in|from) (?:the|a|my) (?:picture|photo|image))?`, 'take (?:a )?measurements?'),
    button: whole('measur(?:e|ing)'),
    answer: (_, now) => {
      if (now.mode === 'measure') return 'Drag the marks on the picture, then press “Use it” under it.';
      if (hasPicture(now)) return 'Press Measure under the picture, or say "measure it".';
      const first = now.mode === 'talk' ? 'press Photo beside “Read aloud”' : `${toStart(now)} “Start camera” or “Use a photo” ${VIDEO_BOX}`;
      return `Measuring needs a picture: ${first}, and then Measure under the picture.`;
    },
  },
  camera: {
    asks: whole(...STARTS_CAMERA, ENDS_CAMERA.source, FLIPS_CAMERA.source, `(?:use|get to|go to|switch to) ${CAMERA}`, 'start (?:filming|the video)', `show you ${REAL}`, `show ${REAL} to (?:you|${CAMERA})`),
    button: whole('(?:(?:start|stop|flip) )?(?:camera|webcam)', 'flip'),
    answer: (words, now) => {
      const first = now.mode === 'measure' ? 'press Cancel, then ' : '';
      if (ENDS_CAMERA.test(words) || /^stop /.test(words)) return now.live ? sentence(`${first}press “${now.back}” to turn the camera off`) : 'The camera is off already.';
      if (FLIPS_CAMERA.test(words) || /^flip\b/.test(words)) {
        return now.live ? sentence(`${first}press Flip on the picture`) : `The camera is off: ${toStart(now)} “Start camera” ${VIDEO_BOX}, and then Flip on the picture.`;
      }
      if (now.live) return `The camera is on: ${first}hold the part up, turn it slowly, and press “Model this view” or say "model this view".`;
      return sentence(`${toStart(now)} “Start camera” ${VIDEO_BOX}, then turn the part slowly and say what it is`);
    },
  },
  photo: {
    asks: whole(`(?:add|use|upload|load|open|send|send you|give you|show you|attach|import) (?:(?:an?|the|my|another|more|some) )?(?:photo|picture|image)s?(?: of ${IT})?(?: from (?:my|the|this) (?:computer|laptop|phone))?`),
    button: whole('(?:(?:add|use)(?: a)? )?(?:photo|picture|image)s?'),
    answer: (_, now) => {
      if (now.mode === 'talk') return 'Press Photo beside “Read aloud”.';
      return sentence(hasPicture(now) ? underPicture(now, 'Photo') : `${toStart(now)} “Use a photo” ${VIDEO_BOX}`);
    },
  },
  units: {
    asks: (words) => unitsAsked(words) !== null || whole(`(?:change|switch|set|choose|pick) (?:(?:the|my) )?units?(?: of ${IT})?`, 'switch between (?:mm|millimet(?:er|re)s) and inches', 'switch between inches and (?:mm|millimet(?:er|re)s)').test(words),
    button: whole('units?', 'mm', 'inch(?:es)?'),
    answer: (words, { unit }) => {
      const already = unitsAsked(words) === unit ? `Sizes are in ${unit === 'in' ? 'inches' : 'millimetres'} already: to change that, press` : 'Press';
      return `${already} the ${unit} button above the model, or say "show it in ${unit === 'in' ? 'millimetres' : 'inches'}".`;
    },
  },
  zoom: {
    asks: (words) => whole(`zoom(?: (?:in|out|in and out|in or out))?(?: (?:on|of) (?:${IT}|the view))?`, `(?:see|look at|view) ${IT} (?:closer|closer up|up close)`, `(?:get|go|come|move) (?:(?:a (?:bit|little)|much) )?(?:closer|up close)(?: to ${IT})?`).test(words) || seesAll(words),
    answer: (words, { empty }) => {
      if (empty) return 'There is no model to zoom in on yet.';
      const say = seesAll(words) ? '"zoom to fit"' : /^zoom out\b/.test(words) ? '"zoom out"' : '"zoom in", and "zoom to fit" to see all of it again';
      return `Scroll or pinch on the model, or say ${say}.`;
    },
  },
  aloud: {
    asks: whole(
      `(?:turn|switch) (?:on|off) ${VOICE}`,
      `(?:turn|switch) ${VOICE} (?:back )?(?:on|off)`,
      `(?:(?:make|let|have) you |get you to )?(?:read|talk|speak)(?: (?:it|to me|the answers))? ${ALOUD}`,
      `(?:hear|listen to) (?:the|your) answers?(?: ${ALOUD})?`,
      `(?:stop you|stop you from|stop) reading(?: ${ALOUD})?`,
    ),
    button: whole(`read(?:ing)? ${ALOUD}`),
    answer: (words, { mode }) => {
      const say = `say "${/\b(?:off|stop)\b/.test(words) ? 'stop reading aloud' : 'read aloud'}"`;
      if (mode === 'talk') return `Press “Read aloud” beside Photo, or ${say}.`;
      return mode === 'live' || mode === 'photo' ? `Press “Read aloud” under the picture, or ${say}.` : sentence(say);
    },
  },
  light: {
    asks: whole(`(?:turn|switch) (?:on|off) ${LIGHT}`, `(?:turn|switch) ${LIGHT} (?:back )?(?:on|off)`, `(?:use|start|enable) ${LIGHT}`),
    button: whole('lights?'),
    answer: (words, now) => {
      if (now.live) return sentence(`${underPicture(now, 'Light')}, or say "light ${/\boff\b/.test(words) ? 'off' : 'on'}"`);
      return `The light only works with the camera on: ${toStart(now)} “Start camera” ${VIDEO_BOX}, and then Light under the picture.`;
    },
  },
  hide: {
    pieces: true,
    asks: (words, part, onScreen) => pieceAsked(HIDES, words, part, onScreen) !== null,
    button: whole('hide'),
    answer: (words, { empty, part }) => {
      if (empty) return 'There is no model yet, so there is nothing to hide.';
      const names = [pieceAsked(HIDES, words, part)?.name, ...pieceNames(part), ...stepNames(part)].filter(Boolean);
      return inSteps('Hide', working(/^hide the /, names.map((name) => `hide the ${name}`), (said) => said.every((name) => stepsNamed(name, part).some((f) => !f.off))));
    },
  },
  show: {
    pieces: true,
    // "Show a part" may be about the camera, and "show the lid" about a closer look, so something has to be hidden or be called so.
    asks: (words, part) => whole(`(?:${SHOWS}) (?:everything|(?:(?:a|the|my) )?hidden ${KIND})`, `unhide ${KIND}`).test(words)
      || (part.features.some(isOff) && whole(`(?:${SHOWS}) (?:a|the) (?:piece|step)s?`).test(words))
      || [pieceAsked(SHOWS, words, part)?.name].some((name) => name && stepsNamed(name, part).some(isOff)),
    button: whole('show', 'unhide'),
    answer: (words, { empty, part }) => {
      if (empty) return 'There is no model yet, so nothing is hidden.';
      if (!part.features.some(isOff)) return 'Nothing is hidden now.';
      const name = pieceAsked(SHOWS, words, part)?.name;
      return inSteps('Show', working(/^show the /, name ? [`show the ${name}`] : [], (said) => said.every((one) => stepsNamed(one, part).some(isOff))) ?? 'show everything');
    },
  },
  remove: {
    pieces: true,
    asks: (words, part, onScreen) => pieceAsked(REMOVES, words, part, onScreen) !== null,
    button: whole('remove', 'delete'),
    answer: (words, { empty, part, own }) => {
      if (empty) return 'There is no model yet, so there is nothing to remove.';
      const name = pieceAsked(REMOVES, words, part)?.name;
      return inSteps('Remove', own && working(/^remove the /, name ? [`remove the ${name}`] : TO_TRY.remove(part), (said) => removalNamed(said, part) !== null));
    },
  },
  // After "remove", which has the pieces that are called so.
  picture: {
    asks: TAKES_OUT,
    button: whole(`(?:remove|delete)(?: (?:this|the|a))? ${PICTURE}`),
    answer: (_, now) => {
      const { mode } = now;
      if (!now.kept) return 'No picture is kept now, so there is none to remove.';
      if (mode === 'measure' && now.removable) return 'Press “Remove this picture” under the picture.';
      const open = 'press the one to remove in the row of small pictures, and then “Remove this picture” under it';
      if (mode === 'measure') return sentence(`press Cancel, then ${open}`);
      if (hasPicture(now)) return sentence(open);
      // The row stands only with the camera or a photo. After a recording, Start would begin a new part without these pictures.
      return sentence(`${toStart(now)} ${now.filed ? '“Carry on with this part”' : '“Start camera” or “Use a photo”'} to see your pictures again, then ${open}`);
    },
  },
  inside: {
    pieces: true,
    asks: (words, part) => insideAsked(words, part.name)
      || whole(`(?:look|see|peek|view)(?: (?:at|what's|what is))? (?:the )?(?:inside|into)(?: of)?(?: (?:${IT}|(?:a|the) (?:piece|step)))?`).test(words)
      || Boolean(pieceAsked('(?:look|see|peek) (?:inside|into)(?: of)?|(?:see|look at|view) the inside of', words, part)),
    button: whole('inside'),
    answer: (_, { empty, inside }) => {
      if (empty) return 'There is no model to look inside yet.';
      return inside ? 'You see the inside now: press Inside under the model again, or say "close the cut", to close it.' : 'Press Inside under the model, or say "show me the inside".';
    },
  },
  apart: {
    pieces: true,
    asks: (words, part) => {
      const [, thing] = /^(?:take|pull) (.+) apart$/.exec(words) ?? /^(?:disassemble|explode) (.+)$/.exec(words) ?? /^put (.+?) (?:back )?together$/.exec(words) ?? [];
      const spreads = whole('(?:see|view|look at|spread(?: out)?) (?:the|its|all|all the|all its) (?:(?:separate|single|individual) )?pieces(?: (?:apart|out|separately|on their own))?');
      return (spreads.test(words) && !isOnPart('pieces', part))
        || whole(`(?:take|pull) apart(?: ${IT})?`).test(words)
        || (Boolean(thing) && (whole(IT, 'everything', '(?:all )?the pieces').test(thing) || sameName(part.name, thing.replace(/^(?:the|my) /, '')) || (!part.features.length && /^the /.test(thing) && !ON_PAGE.test(thing))));
    },
    button: whole('(?:take|pull) (?:it )?apart', 'exploded view', 'put together'),
    answer: (words, { empty, pieces, apart, out }) => {
      if (empty) return 'There is no model to take apart yet.';
      if (pieces < 2) return 'The model is only one piece now, so there is nothing to take apart.';
      const joins = /together/.test(words);
      if (apart) return `${joins ? '' : 'The pieces are apart now: to join them, '}${joins ? 'P' : 'p'}ress Put together under the model, or say "put it together".`;
      if (joins && out) return 'Press Put it back on the model, or say "put it back".';
      return `${joins ? 'The pieces are together now: to spread them, p' : 'P'}ress Take apart under the model, or say "take it apart".`;
    },
  },
  move: {
    pieces: true,
    asks: (words, part) => {
      const asked = pieceAsked(MOVES, words.replace(NUDGED, ''), part, false);
      return asked !== null && !(asked.name && jointsNamed(asked.name, part).length > 1); // which one is for Claude to find out
    },
    answer: (words, { empty, part }) => {
      if (empty) return 'There is no model yet, so there is nothing to move.';
      const name = pieceAsked(MOVES, words.replace(NUDGED, ''), part)?.name;
      const moved = name && jointsNamed(name, part).length > 0 && byHand(words, name, part);
      if (moved) return moved;
      const example = (name ? [`move the ${name} 5 mm to the left`] : TO_TRY.move(part)).find((said) => stepsMoved(said, part));
      return `Say how far and which way${example ? `, as in "${example}"` : ''}.`;
    },
  },
  limit: {
    pieces: true,
    asks: (words, part) => {
      const asked = limitAsked(words, part);
      return asked !== null && (!workingJoints(part).length || sayLimit(asked, part) !== undefined); // else Claude has to find a way
    },
    answer: (words, now) => {
      const { empty, part, own, unit } = now;
      if (empty) return 'There is no model yet, so there is nothing to limit.';
      const asked = limitAsked(words, part);
      if (!workingJoints(part).length) return nothingMoves(now, asked.name);
      const said = sayLimit(asked, part, unit) ?? sayLimit(asked, part);
      return own ? `Say "${said}".` : `On a part of your own, say for example "${said}".`; // saying it would change the example
    },
  },
  swing: {
    pieces: true,
    // "Open a part" may be about an earlier one.
    asks: (words, part, onScreen) => !whole(`(?:${SWINGS}) (?:something|anything|(?:(?:a|an|one|some|any) )?(?:part|step|thing|object)s?)`).test(words)
      && !MAKES_MOVE.test(words) && swingAsked(words, part, onScreen) !== null,
    answer: (words, now) => {
      if (now.empty) return 'There is no model yet, so there is nothing to open or close.';
      const name = swingAsked(words, now.part)?.name;
      return byHand(words, name, now.part) ?? nothingMoves(now, name);
    },
  },
  play: {
    pieces: true,
    asks: (words, part, onScreen, playing) => MAKES_MOVE.test(words) || (playing && STOPS.test(words)) || whole(`(?:play|animate) ${IT}`, '(?:play|start) the (?:movement|motion|animation)', `(?:see|watch) (?:${IT} (?:move|moving|work|working)|how ${IT} (?:moves|works)|the (?:movement|motion|animation))`).test(words),
    button: whole('play'),
    answer: (words, now) => {
      const { part, playing } = now;
      const why = cannotPlay(now);
      if (why) return why;
      if (playing) return 'It plays now: press Stop under the model, or say "stop", to end it.';
      const { called } = (MAKES_MOVE.test(words) && pieceMoved(null, part)) || {};
      return `Press Play under the model, or say "play it"${called ? `, or drag the ${called} or its slider` : ''}.`;
    },
  },
  // Only how fast the page plays the movement. With a speed on the part, as of a motor, that one may be meant.
  pace: {
    pieces: true,
    asks: (words, part) => CHANGES_PACE.test(words) && !isNameIn('speed', part)
      && !Object.entries(part.params).some(([id, { label }]) => /\bspeed\b/i.test(`${id} ${label ?? ''}`.replace(/_/g, ' '))),
    answer: (words, now) => {
      const why = cannotPlay(now);
      if (why) return why;
      const say = /^(?:change|set|adjust) /.test(words) ? '"slower" or "faster"' : /\b(?:slow|slower|down)\b/.test(words) ? '"slower", or "half speed"' : '"faster", or "double speed"';
      return now.playing ? `Say ${say}.` : `Press Play under the model, and then say ${say}.`;
    },
  },
};

const NOUNS = /\b(?:model|part|thing|design|project|file|view|size|dimension|measurement|number|guess|recording|mic|mike|microphone|camera|webcam|photo|picture|image|unit|name|title|read aloud|voice|sound|light)(?=(?:e?s)?\b)/g;
const FILE_NOUNS = new RegExp(`\\b(?:model|part|thing|design|file|download|piece|work|${KINDS})(?=s?\\b)`, 'g');
const sameName = (name, said) => (name ?? '').toLowerCase().replace(/[-_\s]+/g, ' ').trim() === said;
const isSize = (name, part) => Object.entries(part.params).some(([id, { label }]) => sameName(id, name) || sameName(label, name));
const isOnPart = (name, part) => stepsNamed(name, part).length > 0 || isSize(name, part);

// The topic that a whole sentence in plain words asks about, with the words that name it: { topic: 'save', words: 'save this' } for "how do I save this".
// Null for anything else, also when `part` has a step, piece or size of its own with that name.
// `onScreen` says whether "turn it" can only mean the view, `playing` whether "stop it" can mean the movement, and `clicked` whether they clicked on a step.
export function howToAsked(plain, part, onScreen = true, playing = false, clicked = false) {
  const named = (words, nouns) => (words.match(nouns) ?? []).some((noun) => isOnPart(noun, part) || isOnPart(`${noun}s`, part));
  if (ASKS_FILE.test(plain)) return named(plain, FILE_NOUNS) ? null : { topic: 'file', words: plain };
  if (ASKS_RECORDINGS.test(plain)) return named(plain, NOUNS) ? null : { topic: 'recordings', words: plain };
  if (ASKS_MARK.test(plain)) return named(plain, NOUNS) ? null : { topic: 'guess', words: plain };
  const [, how] = ASKS_HOW.exec(plain) ?? [];
  const [, where] = ASKS_WHERE.exec(plain) ?? [];
  const [, button] = /^(.+) (?:button|menu)$/.exec(where ?? '') ?? [];
  const words = how ?? (button ? where : where && `open my ${where}`); // "where are my earlier parts"
  if (!words) return null;
  // "Can I hide the lid" asks to do it, "show me how to open the lid" may ask to see it move, and "can I hide a piece" asks how.
  const wantsIt = /^(?:(?:can|could) i|show me how) /.test(plain) && !/ (?:something|(?:a|an|one|any) (?:moving )?(?:piece|part|step))$/.test(words);
  const fits = ({ asks, button: called, pieces }) => {
    if (button) return called?.test(button);
    return !(pieces && (wantsIt || !how)) && (asks.test?.(words) ?? asks(words, part, onScreen, playing));
  };
  const topic = Object.keys(TOPICS).find((name) => fits(TOPICS[name]));
  if (!topic || (button ? isOnPart(where, part) : !TOPICS[topic].pieces && named(words, NOUNS))) return null;
  if (topic === 'camera' && ['camera', 'webcam'].some((name) => isOnPart(name, part))) return null; // also for "how do I show it to you"
  if (topic === 'import' && !how) return null; // "where is my CAD file" asks for the file
  // "Turn it" may mean the crank, or the real part in front of the camera.
  if (topic === 'turn' && !/\b(?:model|view)\b/.test(words) && (!onScreen || workingJoints(part).length)) return null;
  if (topic === 'scale' && (clicked || /^(?:can|could) i /.test(plain))) return null; // "it" is the step they clicked on, or it asks to do it
  if (topic === 'units' && unitsAsked(plain) !== null) return null; // "can I see it in inches" asks to do it
  if (topic === 'measure' && how && /^where /.test(plain)) return null; // it asks for the place on the part
  return { topic, words };
}

// "Delete the photo", which is only told how, as the page cannot know which one is meant. Null when it may be about something on the part.
export function pictureToRemove(plain, part) {
  const named = ['photo', 'picture', 'image'].some((noun) => isOnPart(noun, part) || isOnPart(`${noun}s`, part));
  return TAKES_OUT.test(plain) && !named ? { topic: 'picture', words: plain } : null;
}

// "Turn on the camera" and "add a photo" need a press on the page, so they get the answer to "how do I turn on the camera".
// "Use the photo" may be about one that Claude has, and with something on the part called so, any of them may mean that.
const NEEDS_PRESS = whole(...STARTS_CAMERA, ENDS_CAMERA.source, FLIPS_CAMERA.source, '(?:add|use|upload|attach|import) (?:(?:an?|another|some|more) )?(?:photo|picture|image)s?');
export const pressNeeded = (plain, part) => (NEEDS_PRESS.test(plain) && !['camera', 'webcam', 'photo', 'picture', 'image'].some((name) => isOnPart(name, part)) ? howToAsked(`how do i ${plain}`, part) : null);

export const howToSaid = ({ topic, words }, now) => TOPICS[topic].answer(words, now);
