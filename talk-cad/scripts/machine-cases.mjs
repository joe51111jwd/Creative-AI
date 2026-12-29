// Machines to ask Claude for from words alone, as unlike each other as they can be, so that a change that helps only one of them shows.
//   say    what a person would say, all in one go
//   wants  what the machine has to do, whatever its design, in the form that scripts/machine-check.mjs reads
//   blind  true for one that is only scored and never tuned on
export const MACHINES = [
  {
    name: 'gearbox',
    say: 'Make me a small gearbox with a hand crank. It should have a ratio of 3 to 1, so I turn the crank three times and the output shaft goes around once.',
    wants: [{ joints: 2 }, { ratio: 3 }],
    blind: false,
  },
  {
    name: 'piston',
    say: 'I want a crank that pushes a piston back and forth in a cylinder when I turn it. The piston should have a stroke of 40 mm.',
    wants: [{ joints: 2 }, { stroke: 40 }],
    blind: false,
  },
  {
    name: 'gripper',
    say: 'Make a gripper with two jaws, where turning one knob moves both jaws at the same time. Each jaw should slide 15 mm, so that they close on whatever is between them.',
    wants: [{ joints: 3 }, { stroke: 15 }],
    blind: false,
  },
  {
    name: 'scissor-lift',
    say: 'I need a little scissor lift, a platform on crossed arms that stays level. It should rise by 60 mm.',
    wants: [{ joints: 3 }, { stroke: 60 }],
    blind: false,
  },
];
