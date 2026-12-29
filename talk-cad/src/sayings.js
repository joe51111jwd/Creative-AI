import { formatSize, goesBothWays, isLength, shownSize, workingJoints } from './model.js';

export const ALL_RIGHT = 'all the sizes are right';
const GROW = 'make it a bit bigger';
const SHRINK = 'make it a bit smaller';
const lengthWords = ({ inches, long = inches ? 8 : 200 }) => `make it ${long} ${inches ? 'inches' : 'mm'} long and keep the proportions`;
const OTHER_LENGTHS = { mm: [100, 50, 20, 500, 1000], in: [4, 2, 20, 40] }; // for a part that the first one makes bigger when it has to be smaller, or the other way round

// Ways to begin, which go to Claude. The page has a button for each while there is no part yet, and the list has the first three.
export const STARTS = [
  'A box, 80 by 50 by 30 mm, with a lid that slides on',
  'A hook for a 25 mm rail that holds two kilos',
  'A phone stand that folds flat',
  'A gripper with two fingers that close together',
];

// What someone can say, as the page lists it. A new command gets its example here.
// `when` names what has to be so for these to do anything, as drawSayings() in app.js works it out. An example in a group can have its own.
// Where one name can't tell, `when` is a function of the same conditions.
// Words that depend on the part are a function of the same conditions. Those of `size`, `askSize`, `one`, `angle`, `closer`, `move`, `center`, `remove`, `limit`, `howFar`, `pivots` and `turn` are found with TO_TRY below,
// which also tells whether the part takes those of `grows` and `toLength`.
// `does` puts an example on the list that Claude gets, see APP_DOES below.
export const SAYINGS = [
  { group: 'Start with', examples: STARTS.slice(0, 3), when: ({ building, steps }) => building && !steps },
  { group: 'Sizes', examples: [{ words: ({ size }) => size, when: 'size' }, { words: ({ askSize }) => askSize, when: 'askSize' }, { words: 'how big is it', when: 'steps' }, { words: 'how heavy is it', when: 'steps' }, { words: 'how much filament does it need', when: 'steps' }, { words: 'will it tip over', when: 'steps' }, { words: 'which sizes are still guesses', when: 'guesses' }, { words: ALL_RIGHT, when: 'confirms' }, { words: 'use the ruler', when: 'disagrees' }, { words: 'keep mine', when: 'disagrees' }] },
  { group: 'All of it', examples: [{ words: GROW, when: 'grows' }, { words: lengthWords, when: 'toLength' }], when: 'model' },
  { group: 'Units', examples: [{ words: 'show it in inches', when: 'metric', does: 'sizes in inches' }, { words: 'use millimetres', when: 'inches' }] },
  { group: 'Undo', examples: [{ words: 'undo that', when: ({ undos }) => undos === 1, does: 'undo' }, { words: 'undo the last two changes', when: ({ undos }) => undos > 1 }, { words: 'redo', when: 'undone' }, { words: 'what did you change', when: 'changed' }, { words: 'never mind', when: 'waiting' }] },
  { group: 'Trying again', examples: ['try again'], when: 'retry' },
  { group: 'View', examples: [{ words: 'show me the back', does: 'turn the view' }, { words: 'show me the inside', does: 'look inside' }, { words: 'turn it a bit to the right', when: 'still' }, { words: 'close the cut', when: 'cut' }, 'zoom in', { words: ({ closer }) => closer, when: 'closer' }, 'zoom to fit'], when: 'steps' },
  { group: 'Moving pieces', examples: [{ words: ({ angle }) => angle, when: 'angle' }, { words: 'open it halfway', when: 'opens' }, 'close it', 'go back to the start position', { words: 'straighten it', when: 'bothWays' }, { words: 'open everything', when: 'several' }, { words: 'pull it out 10 mm', when: 'slides' }, { words: 'show me how it works', when: 'playable' }, { words: ({ one }) => one, when: 'one' }, { words: ({ howFar }) => howFar, when: 'howFar' }, { words: 'what are the joint limits', when: 'jointLimits' }, { words: ({ pivots }) => pivots, when: 'pivots' }, { words: 'how far can it reach', when: 'reaches' }, { words: 'how much can it lift', when: 'lifts' }, { words: 'what is the gear ratio', when: 'geared' }, { words: ({ limit }) => limit, when: 'limit' }, { words: ({ turn }) => turn, when: 'turn' }], when: 'joints' },
  { group: 'Playing', examples: ['slower', 'stop'], when: 'playing' },
  { group: 'Pieces', examples: [{ words: 'what are the pieces', when: 'pieces' }, { words: 'take it apart', when: 'pieces', does: 'spread the pieces' }, { words: 'put it together', when: 'pieces' }, { words: 'put it back', when: 'out' }] },
  { group: 'Hiding', examples: [{ words: ({ piece }) => `hide the ${piece}`, when: 'piece', does: 'hide a piece' }, { words: ({ piece }) => `show only the ${piece}`, when: 'piece' }, { words: 'show everything', when: 'hidden', does: 'show hidden pieces' }] },
  { group: 'Steps', examples: [{ words: ({ move }) => move, when: 'move' }, { words: ({ center }) => center, when: 'center' }, { words: ({ remove }) => remove, when: 'remove' }] },
  { group: 'Letters and threads', examples: [{ words: 'put JAMES 24 on the front in raised letters', when: 'building' }, { words: 'give it a screw lid', when: 'building' }], when: 'model' },
  { group: 'Showing a movement', examples: ['it goes like this'], when: 'watching' },
  { group: 'Looking', examples: ['model this view'], when: 'looks' },
  { group: 'Measuring', examples: ['freeze the picture'], when: 'picture' },
  { group: 'Buying', examples: ['what do I need to buy'], when: 'buys' },
  { group: 'Checking', examples: ['check it', { words: 'does anything collide', when: 'pieces' }, 'are there any problems', { words: 'fix it', when: 'faulty' }], when: 'model' },
  { group: 'Question', examples: ['what was the question'], when: 'asked' },
  { group: 'Reading aloud', examples: [{ words: 'read aloud', does: 'read answers aloud' }, 'stop reading'] },
  { group: 'Mic', examples: ['stop listening'], when: 'listening' },
  { group: 'Light', examples: [{ words: 'light on', when: 'dark', does: 'light' }, { words: 'light off', when: 'lit' }] },
  { group: 'Name', examples: [{ words: 'rename it to phone stand', does: 'name the part' }], when: 'steps' },
  { group: 'Saving', examples: [{ words: 'save it as an STL', does: '3D printing file' }, { words: ({ piece }) => `save the ${piece} as an STL`, when: 'piece' }, { words: 'save it as a 3MF', does: '3MF' }, { words: 'save a film of it moving', when: 'films', does: 'save the animation' }, { words: 'save the project', does: 'save the project' }], when: 'steps' },
  { group: 'Opening', examples: ['open a project', { words: 'open my last part', when: 'earlier', does: 'open an earlier part' }, { words: 'show my earlier parts', when: 'earlier' }], when: 'building' },
  { group: 'Start again', examples: ['new part', 'delete everything'], when: 'started' },
  { group: 'Recording', examples: ['mark that', 'stop and save'], when: 'recording' },
];

// What the page does by itself, each with words that work, for Claude to pass on. Those after the examples are not on the page's own list.
export const APP_DOES = [
  ...SAYINGS.flatMap(({ examples }) => examples).filter(({ does }) => does).map(({ does, words }) => [does, typeof words === 'function' ? words({ piece: 'lid' }) : words]),
  ['CAD file', 'save it as a STEP'],
  ['3D viewer file', 'save it as a GLB'],
  ['print one piece', 'print the lid'],
  ['all commands', 'what can I say'],
];

const spoken = (name) => name.replaceAll('_', ' ').toLowerCase();
const onScreen = (part) => part.features.filter((f) => !f.off).reverse(); // the last ones first, as the first is mostly the body that holds the rest
export const stepNames = (part) => onScreen(part).map((f) => spoken(f.label || f.id));
export const pieceNames = (part) => [...new Set(part.features.filter((f) => f.group && !f.off).map((f) => spoken(f.group)))].reverse();

// A limit that is less than how far the joint goes now, so that saying it changes something.
function limitWords({ type, group, min, max }) {
  const [sizes, goes, unit] = type === 'slide' ? [[50, 20, 10, 5, 2], 'slides out', 'mm'] : [[90, 45, 20, 10, 5], goesBothWays({ min, max }) ? 'turns' : 'opens', 'degrees'];
  const size = sizes.find((v) => v > min && v < max);
  return size ? [`the ${spoken(group)} only ${goes} ${size} ${unit}`] : [];
}

// The joint's own name is for when that of the piece is not clear.
function howFarWords({ id, type, group, min, max }) {
  const goes = type === 'slide' ? 'slide out' : goesBothWays({ min, max }) ? 'turn' : 'open';
  return [group, id].map((name) => `how far does the ${spoken(name)} ${goes}`);
}

// From the joint that carries this one, as the shoulder does the elbow.
function pivotWords({ id, on }, _, joints) {
  const carrier = joints.find((j) => on && j.group === on);
  return carrier ? [`how far is it from the ${spoken(carrier.id)} to the ${spoken(id)}`] : [];
}

// A turn that fits between where a hinge that goes both ways stands and its end, or back when it is at its end. The joint's own name is for when that of the piece is not clear.
function angleWords({ id, type, group, min, max, now }) {
  if (type === 'slide' || min >= 0 || max <= 0) return [];
  const fits = (room) => [30, 20, 10, 5].find((v) => v <= room);
  const [way, size] = fits(max - now) ? ['', fits(max - now)] : [' back', fits(now - min)];
  return size ? [group, id].map((name) => `turn the ${spoken(name)}${way} ${size} degrees`) : [];
}

// The lengths of the part by name, those that are easiest to say first.
const lengthsOf = (part) => {
  const effort = (label) => label.split(' ').length + (/[()[\]]/.test(label) ? 100 : 0);
  return Object.entries(part.params)
    .filter(([, p]) => isLength(p) && p.value > 0)
    .map(([name, p]) => ({ name, p, label: spoken(p.label).replace(/^the /, '') }))
    .sort((a, b) => effort(a.label) - effort(b.label));
};

// A round size a little above `value`: in inches a whole number or a fraction as on a ruler.
export function bitMore(value, unit) {
  const most = value / 4;
  const ten = 10 ** Math.floor(Math.log10(most));
  const step = unit === 'in' ? Math.max(1 / 64, 2 ** Math.floor(Math.log2(most))) : [5, 2, 1].find((n) => n * ten <= most * 1.0001) * ten;
  return (Math.round(value / step) + 1) * step;
}

function sizeWords({ name, p, label }, units) {
  const { value, unit } = shownSize(p, units);
  return [`make the ${label} ${formatSize(bitMore(value, unit), unit)}`, name];
}

// Examples that depend on the part, the best first. drawSayings() lists the first that the command itself takes.
// Those of `size` and `askSize` come with the name of the size that they have to be about.
export const TO_TRY = {
  size: (part, { units }) => lengthsOf(part).map((length) => sizeWords(length, units)),
  askSize: (part) => lengthsOf(part).map(({ name, label }) => [`what is the ${label}`, name]),
  one: (part) => workingJoints(part).map(({ group }) => `show me how the ${spoken(group)} moves`),
  angle: (part) => workingJoints(part).flatMap(angleWords),
  closer: (part) => [...stepNames(part), ...pieceNames(part)].map((name) => `zoom in on the ${name}`),
  move: (part) => [...stepNames(part), ...pieceNames(part)].map((name) => `move the ${name} 5 mm to the left`),
  center: (part) => stepNames(part).map((name) => `center the ${name}`),
  remove: (part) => [...workingJoints(part).map((j) => spoken(j.group)), ...pieceNames(part), ...stepNames(part)].map((name) => `remove the ${name}`),
  limit: (part) => workingJoints(part).flatMap(limitWords),
  howFar: (part) => workingJoints(part).flatMap(howFarWords),
  pivots: (part) => workingJoints(part).flatMap(pivotWords),
  turn: (part) => workingJoints(part).map(({ type, group }) => `the ${spoken(group)} ${type === 'slide' ? 'slides out' : 'opens'} the wrong way`),
  grows: () => [GROW],
  shrinks: () => [SHRINK],
  toLength: (part, now) => [lengthWords(now)],
  otherLengths: (part, { inches }) => OTHER_LENGTHS[inches ? 'in' : 'mm'].map((long) => lengthWords({ inches, long })),
};

// The groups that have something to say now, each with the words of its examples.
export function sayingsFor(now) {
  const counts = ({ when }) => !when || (typeof when === 'function' ? when(now) : now[when]);
  const wordsOf = (example) => {
    const words = example.words ?? example;
    return typeof words === 'function' ? words(now) : words;
  };
  return SAYINGS.filter(counts)
    .map(({ group, examples }) => ({ group, examples: examples.filter(counts).map(wordsOf) }))
    .filter(({ examples }) => examples.length);
}
