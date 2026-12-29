// What someone can say, as the page lists it. A new command gets its example here.
// `when` names what has to be there for these to do anything: a working joint, more than one piece, or a running recording.
export const SAYINGS = [
  { group: 'Sizes', examples: ['make the wall 3 mm'] },
  { group: 'Undo', examples: ['undo the last two changes'] },
  { group: 'View', examples: ['show me the back', 'show me the inside', 'zoom in'] },
  { group: 'Moving pieces', examples: ['open it halfway', 'close it', 'show me how it works'], when: 'joints' },
  { group: 'Pieces', examples: ['take it apart', 'put it together'], when: 'pieces' },
  { group: 'Checking', examples: ['check it'] },
  { group: 'Recording', examples: ['mark that', 'stop and save'], when: 'recording' },
];

export const sayingsFor = (now) => SAYINGS.filter(({ when }) => !when || now[when]);
