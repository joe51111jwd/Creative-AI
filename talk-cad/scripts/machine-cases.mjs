// Machines to ask Claude for from words alone, as unlike each other as they can be, so that a change that helps only one of them shows.
//   say    what a person would say, all in one go
//   wants  what the machine has to do, whatever its design, in the form that scripts/machine-check.mjs reads
//   blind  true for one that is only scored and never tuned on
// The blind ones show whether a change helps all machines and not just those that are looked at. So do not open their parts,
// ask why one failed, or change anything to suit one of them. scripts/machines.mjs runs them only with --blind.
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
  {
    name: 'wiper',
    say: 'Make a wiper that is driven by a crank. I turn the crank round and round, and the wiper arm swings back and forth over 80 degrees.',
    wants: [{ joints: 2 }, { swing: 80 }],
    blind: false,
  },
  {
    name: 'robot-arm',
    say: 'Make me a robot arm with five axes and a gripper at the end, driven by servos.',
    wants: [{ joints: 6 }], // the five axes and the gripper
    blind: false,
  },
  {
    name: 'worm-hoist',
    say: 'Make me a small hoist with a hand crank and a worm gear that winds a rope onto a drum. I want to turn the crank 30 times for one turn of the drum, so that it is easy to lift something heavy.',
    wants: [{ joints: 2 }, { ratio: 30 }],
    blind: false,
  },
  {
    name: 'right-angle-drive',
    say: 'I want a drive that goes around a corner, with a crank on the side that turns an upright shaft. The shaft should turn twice as fast as the crank.',
    wants: [{ joints: 2 }, { ratio: 2 }],
    blind: false,
  },
  {
    name: 'rack-press',
    say: 'Make a small hand press, where I turn a wheel on the side and a bar with teeth pushes the ram down. The ram should come down by 50 mm.',
    wants: [{ joints: 2 }, { stroke: 50 }],
    blind: false,
  },
  {
    name: 'screw-table',
    say: 'I need a small table that slides along a base when I turn a hand wheel, moved by a long screw. It should be able to move by 80 mm.',
    wants: [{ joints: 2 }, { stroke: 80 }],
    blind: false,
  },
  {
    name: 'belt-conveyor',
    say: 'Make me a small belt conveyor with a hand crank, to carry little things from one end to the other. The rollers at both ends should go around once for each turn of the crank.',
    wants: [{ joints: 2 }, { ratio: 1 }],
    blind: false,
  },
  {
    name: 'indexing-table',
    say: 'I want a round table that moves on by a sixth of a turn at a time and stands still in between. I turn a crank round and round, and each turn of it should move the table on once.',
    wants: [{ joints: 2 }], // no want tells a sixth of a turn with a stop after it
    blind: false,
  },
  {
    name: 'walking-toy',
    say: 'Make a little toy animal that walks on its legs when I turn a crank.',
    wants: [{ joints: 3 }], // the crank and at least two legs
    blind: false,
  },
  {
    name: 'rising-stand',
    say: 'I need a stand for a small lamp that gets 150 mm taller when I turn a handle. When I turn it the other way, it should go down again.',
    wants: [{ joints: 2 }, { stroke: 150 }],
    blind: false,
  },
  {
    name: 'drill-stand',
    say: 'Make me a bench stand for a drill, with a base, a column and a head that holds the drill. When I pull the lever down, the head should come down by 50 mm.',
    wants: [{ joints: 2 }, { stroke: 50 }],
    blind: true,
  },
  {
    name: 'planetary-gears',
    say: 'I want a planetary gear set where the ring on the outside stays fixed. It should have a ratio of 4 to 1, so the sun gear in the middle turns four times while the carrier with the planets goes around once.',
    wants: [{ joints: 3 }, { ratio: 4 }],
    blind: true,
  },
  {
    name: 'tripod-head',
    say: 'Make a folding head for a camera tripod, with a plate that the camera sits on. It should turn from side to side and tilt up and down, and fold down flat when I put it away.',
    wants: [{ joints: 2 }],
    blind: true,
  },
  {
    name: 'cam-follower',
    say: 'I need a cam on a shaft that pushes a follower up and lets it down again when I turn it. The follower should rise by 12 mm once each turn.',
    wants: [{ joints: 2 }, { stroke: 12 }],
    blind: true,
  },
];
