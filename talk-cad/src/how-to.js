// Answers questions about using the page, such as "how do I save this" or "where is the undo button", with where to press and what to say.

import { FILE_KINDS, fileAsked, printAsked, stepsNamed, stepsToUndo, workingJoints } from './model.js';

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
const ON_COMPUTER = '(?: (?:to|on) (?:my|the|this) (?:computer|laptop|desktop|mac|pc|phone))?';
const EARLIER = '(?:saved|earlier|old|older|previous|last|other)';

// What to say for each kind of file that fileAsked() knows.
const SAVE_WORDS = { stl: 'save it as an STL', step: 'save it as a STEP', glb: 'save it as a GLB', json: 'save the project', film: 'save the animation', pieces: 'save the pieces side by side' };

// "Where is my file", "where did you save it": about a file that was just saved. An earlier or old one is in the app's own list.
// "My step" may be a step of the part, and "the film" the one that plays, so those need "file" or "save".
const KINDS = Object.values(FILE_KINDS).join('|');
const FILE = `(?:(?:the|my|that|this|your) )?(?:(?:new|saved|downloaded|exported) )?(?:(?:(?:${KINDS})[ -])?(?:file|download)|${FILE_KINDS.stl}|${FILE_KINDS.glb})s?`;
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

// `asks` tells whether plain words, without "how do I", are about the topic. `button` is what its button may be called.
// `answer` gets what was asked and how the page is now: whether it is `empty`, on its start screen (`idle`), has an `earlier` part to open, and the name of the file `saved` last.
const TOPICS = {
  file: {
    asks: () => false, // ASKS_FILE finds it, in the whole sentence
    answer: (_, { empty, saved }) => {
      if (saved) return `${saved} is in your browser's downloads folder, usually Downloads, unless the browser asked you for another place.`;
      return `No file has been saved yet${empty ? ', and there is nothing to save' : `: press Save at the top, or say "${SAVE_WORDS.stl}"`}.`;
    },
  },
  print: {
    asks: (words) => printAsked(words) || whole(`(?:(?:3|three)[- ]?d[- ])?print(?: ${IT})?(?: (?:on|with) (?:a|my|the) (?:(?:3|three)[- ]?d[- ])?printer)?`).test(words),
    button: whole('(?:(?:3|three)[- ]?d[- ])?print(?:ing)?'),
    answer: (_, { empty }) => (empty ? 'There is nothing to print yet.' : 'Press Save at the top and then STL, or say "print it".'),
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
    answer: (_, { idle, earlier }) => `${idle ? 'Press “Open a project”, below the two ways to start' : 'Press Save, then “Open a project”'}${earlier ? ', or say "open my last part"' : ''}.`,
  },
  size: {
    asks: whole(`(?:change|edit|adjust|set|correct|fix|modify) (?:(?:an?|the|its|my|one of the) )?(?:size|dimension|measurement)s?(?: of ${IT})?`, `resize ${IT}`),
    answer: () => 'Type over the number under Sizes, or say it, as in "make the wall 3 mm".',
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
};

const NOUNS = /\b(?:model|part|thing|design|project|file|view|size|dimension|measurement|mic|mike|microphone)(?=s?\b)/g;
const FILE_NOUNS = new RegExp(`\\b(?:model|part|thing|design|file|download|piece|work|${KINDS})(?=s?\\b)`, 'g');
const sameName = (name, said) => (name ?? '').toLowerCase().replace(/[-_\s]+/g, ' ').trim() === said;
const isOnPart = (name, part) => stepsNamed(name, part).length > 0 || Object.entries(part.params).some(([id, { label }]) => sameName(id, name) || sameName(label, name));

// The topic that a whole sentence in plain words asks about, with the words that name it: { topic: 'save', words: 'save this' } for "how do I save this".
// Null for anything else, also when `part` has a step, piece or size of its own with that name.
// `onScreen` says whether "turn it" can only mean the view.
export function howToAsked(plain, part, onScreen = true) {
  const named = (words, nouns) => (words.match(nouns) ?? []).some((noun) => isOnPart(noun, part));
  if (ASKS_FILE.test(plain)) return named(plain, FILE_NOUNS) ? null : { topic: 'file', words: plain };
  const [, how] = ASKS_HOW.exec(plain) ?? [];
  const [, where] = ASKS_WHERE.exec(plain) ?? [];
  const [, button] = /^(.+) (?:button|menu)$/.exec(where ?? '') ?? [];
  const words = how ?? (button ? where : where && `open my ${where}`); // "where are my earlier parts"
  if (!words) return null;
  const fits = ({ asks, button: called }) => (button ? called?.test(button) : asks.test?.(words) ?? asks(words, part));
  const topic = Object.keys(TOPICS).find((name) => fits(TOPICS[name]));
  if (!topic || (button ? isOnPart(where, part) : named(words, NOUNS))) return null;
  // "Turn it" may mean the crank, or the real part in front of the camera.
  if (topic === 'turn' && !/\b(?:model|view)\b/.test(words) && (!onScreen || workingJoints(part).length)) return null;
  return { topic, words };
}

export const howToSaid = ({ topic, words }, now) => TOPICS[topic].answer(words, now);
