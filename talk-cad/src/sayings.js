// What someone can say, as the page lists it. A new command gets its example here.
// `when` names what has to be so for these to do anything, as drawSayings() in app.js works it out. An example in a group can have its own.
export const SAYINGS = [
  { group: 'Sizes', examples: ['make the wall 3 mm'] },
  { group: 'Units', examples: [{ words: 'show it in inches', when: 'metric' }, { words: 'use millimetres', when: 'inches' }] },
  { group: 'Undo', examples: ['undo the last two changes', { words: 'never mind', when: 'waiting' }] },
  { group: 'View', examples: ['show me the back', 'show me the inside', 'zoom in'] },
  { group: 'Moving pieces', examples: ['open it halfway', 'close it', { words: 'pull it out 10 mm', when: 'slides' }, 'show me how it works'], when: 'joints' },
  { group: 'Pieces', examples: ['take it apart', 'put it together'], when: 'pieces' },
  { group: 'Measuring', examples: ['freeze the picture'], when: 'picture' },
  { group: 'Checking', examples: ['check it'] },
  { group: 'Reading aloud', examples: ['read aloud', 'stop reading'] },
  { group: 'Light', examples: [{ words: 'light on', when: 'dark' }, { words: 'light off', when: 'lit' }] },
  { group: 'Start again', examples: ['new part'], when: 'started' },
  { group: 'Recording', examples: ['mark that', 'stop and save'], when: 'recording' },
];

// The groups that have something to say now, each with the words of its examples.
export function sayingsFor(now) {
  const counts = ({ when }) => !when || now[when];
  return SAYINGS.filter(counts)
    .map(({ group, examples }) => ({ group, examples: examples.filter(counts).map((e) => e.words ?? e) }))
    .filter(({ examples }) => examples.length);
}
