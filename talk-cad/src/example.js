// A recorded session, in exactly the lines Claude sends, played back so people
// can see how it goes before they pick up a part. The tests use it too.
export const EXAMPLE = [
  {
    said: "Okay, this is a bracket. It's sixty millimeters wide, the bottom sticks out forty, and it's about this tall.",
    lines: [
      { say: 'Making the L shape. Height and thickness are guesses for now.' },
      { rename: 'Shelf bracket' },
      { param: 'width', value: 60, unit: 'mm', source: 'said', label: 'Overall width' },
      { param: 'reach', value: 40, unit: 'mm', source: 'said', label: 'Bottom leg reach' },
      { param: 'height', value: 45, unit: 'mm', source: 'guess', label: 'Overall height' },
      { param: 'wall', value: 5, unit: 'mm', source: 'guess', label: 'Metal thickness' },
      { feature: { id: 'body', label: 'L-shaped body', type: 'extrude', axis: '+X', both: true, at: [0, 0, 0], depth: 'width', shape: { kind: 'path', start: ['-reach/2', 0], to: [['reach/2', 0], ['reach/2', 'height'], ['reach/2-wall', 'height'], ['reach/2-wall', 'wall'], ['-reach/2', 'wall']] } } },
      { ask: 'Stand the ruler against the back, from the bench to the top.', params: ['height'] },
    ],
  },
  {
    said: "It's thirty five tall, and it's four millimeter plate.",
    lines: [
      { say: 'Set to 35 tall and 4 thick.' },
      { param: 'height', value: 35, unit: 'mm', source: 'said' },
      { param: 'wall', value: 4, unit: 'mm', source: 'said' },
      { ask: 'Show me the holes, with the ruler across one of them.', params: [] },
    ],
  },
  {
    said: 'Two six millimeter holes in the bottom, forty apart, and one ten millimeter hole in the middle of the back.',
    lines: [
      { say: 'Drilling two holes in the bottom and one in the back.' },
      { param: 'bolt_d', value: 6, unit: 'mm', source: 'said', label: 'Bottom hole diameter' },
      { param: 'bolt_gap', value: 40, unit: 'mm', source: 'said', label: 'Bottom hole spacing' },
      { param: 'bolt_edge', value: 14, unit: 'mm', source: 'guess', label: 'Bottom holes from front edge' },
      { param: 'back_d', value: 10, unit: 'mm', source: 'said', label: 'Back hole diameter' },
      { param: 'back_up', value: 20, unit: 'mm', source: 'guess', label: 'Back hole height' },
      { feature: { id: 'bolt_holes', label: 'Two bottom holes', type: 'hole', axis: '-Z', at: ['bolt_gap/2', '-reach/2+bolt_edge', 'wall'], d: 'bolt_d', depth: 'through', repeat: [{ mirror: 'X' }] } },
      { feature: { id: 'back_hole', label: 'Back hole', type: 'hole', axis: '+Y', at: [0, 'reach/2-wall', 'back_up'], d: 'back_d', depth: 'through' } },
      { ask: 'Lay the ruler from the bench up to the middle of the back hole.', params: ['back_up'] },
    ],
  },
  {
    said: 'The outside corners are all rounded, about five.',
    lines: [
      { say: 'Rounding the four outside corners.' },
      { param: 'corner', value: 5, unit: 'mm', source: 'said', label: 'Corner radius' },
      { feature: { id: 'corners', label: 'Rounded corners', type: 'fillet', r: 'corner', edges: [{ dir: 'Z', y: '-reach/2' }, { dir: 'Y', z: 'height' }] } },
      { ask: 'Measure from the front edge to the middle of a bottom hole.', params: ['bolt_edge'] },
    ],
  },
];
