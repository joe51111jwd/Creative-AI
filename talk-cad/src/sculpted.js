// What cannot be done to a sculpted body, and what to do instead. OpenCascade would work on it for minutes, or find nothing to do.
// Plain logic with no kernel: it only looks at the steps.

const BY_ITSELF = {
  sheet: {
    round: 'a sheet is round at its rim already',
    hollow: 'a sheet is a thin wall already, as thick as its "t"',
    blend: 'a sheet cannot be blended into what is there, so add the sheet first and put "blend" on the step that joins it',
    edges: 'a sheet is round at its rim already',
    shell: 'a sheet is a thin wall already, so leave the shell out',
  },
  flow: {
    round: 'a flow is smooth all over already',
    hollow: 'give the flow a "wall" instead',
    blend: 'a flow cannot be blended into what is there, so add the flow first and put "blend" on the step that joins it',
    edges: 'a flow is smooth all over already',
    shell: 'give the flow a "wall" instead of a shell',
  },
};

const isSculpted = (f) => Object.hasOwn(BY_ITSELF, f.type);

/** Why a sculpted step cannot take its "round", "hollow" or "blend", or null for any other step. */
export const refusedField = (f, what) => (isSculpted(f) && BY_ITSELF[f.type][what] ? `"${what}" was left out: ${BY_ITSELF[f.type][what]}` : null);

/**
 * Why a fillet, chamfer or shell cannot follow on the steps that made the body so far, or null when it can be tried.
 * A copied group counts as the steps it is made of. Edges that a later step made can be rounded.
 */
export function refusedAfter(f, steps) {
  const sculpted = steps.find(isSculpted);
  if (!sculpted) return null;
  const says = BY_ITSELF[sculpted.type];
  if (f.type === 'shell') return `a shell does not work on a body with a ${sculpted.type} in it: ${says.shell}, or put it before the ${sculpted.type} when it is for another step`;
  if ((f.type === 'fillet' || f.type === 'chamfer') && steps.length === 1 && !sculpted.repeat) return `there is no edge to work on: ${says.edges}, so leave the ${f.type} out`;
  return null;
}
