// How common mechanisms are usually built, so the inside of one can be
// worked out from what it is. Fractions are of the longest outside length.
// `yields` names the entries that say more about the same thing: any of them wins when it is mentioned too,
// unless the words fit `apart`: a robot arm with a turntable turns on its own base, but one on a turntable stands on another thing.

import { emptyPart } from './model.js';

// An engine is named by how many cylinders it has: "V8 engine", "inline four", "engine with 4 cylinders".
const MORE = ['three', '3', 'four', '4', 'five', '5', 'six', '6', 'eight', '8', 'ten', '10', 'twelve', '12'];
const COUNTS = ['one', '1', 'single', 'two', '2', 'twin', ...MORE];
const INLINE = MORE.map((n) => `inline ${n}`);
const ENGINES = [
  ...INLINE,
  ...COUNTS.flatMap((n) => [`v${n} engine`, `v ${n} engine`, `inline ${n} engine`, `in line ${n} engine`, `straight ${n} engine`]),
  ...[...COUNTS, 'a'].flatMap((n) => ['cylinder', 'piston'].flatMap((piece) => [`engine with ${n} ${piece}`, `engine that has ${n} ${piece}`])),
];

// "A 6 legged robot" and "a robot with six legs". The robot has to be named: a table has four legs too.
const LEGGED = [
  'legged robot', 'leg robot', 'legged crawler', 'humanoid robot', 'robot humanoid', 'biped robot', 'bipedal robot', 'robot biped', 'quadrupedal robot', 'robot quadruped',
  ...['dog', 'spider'].flatMap((animal) => [`robot ${animal}`, `robotic ${animal}`, `${animal} robot`]), 'spider bot',
  ...['robot', 'robots', 'crawler robot', 'crawler robots', 'crawler'].flatMap((one) => ['', 'two ', '2 ', 'four ', '4 ', 'six ', '6 ', 'eight ', '8 '].flatMap((n) => [`${one} with ${n}legs`, `${one} on ${n}legs`])),
];

export const MECHANISMS = [
  {
    name: 'Hinge',
    words: ['hinge'],
    yields: ['Box with a hinged lid', 'Living hinge or other part that bends'],
    about: `Bodies: two flat leaves and one pin.
Leaves: equal thin plates, 0.3 to 0.5 wide each and 0.02 to 0.04 thick, with 2 to 4 countersunk screw holes in each. Along the inner edge each leaf curls into knuckles, tubes that alternate with those of the other leaf, usually 3 or 5 in all, with a small gap between them.
Pin: a solid rod through every knuckle, the full length, 0.05 to 0.08 across; the knuckles are about twice that outside. It may have a head or ball at the ends. A sprung hinge has a coil around the pin.
Moves: one leaf turns about the pin's own axis, from flat open to closed face to face.`,
  },
  {
    name: 'Living hinge or other part that bends',
    words: ['living hinge', 'flexure', 'compliant mechanism', 'print in place hinge', 'bends instead of a hinge'],
    yields: ['Box with a hinged lid', 'Box with a snap-on lid'],
    // Beam theory gives the bends. Sizes of printed strips and arms: hubs.com on living hinges and on snap-fit joints. The 60 % for
    // repeated bending and the gain of a tapered arm: Bayer, Snap-Fit Joints for Plastics. S is a careful guess from
    // those and from data sheets, where PETG yields at 5 %; nobody has bent a printed one for these notes.
    about: `Bodies: one printed piece, thick where it stays stiff and thin where it bends, with no pin and no gap. Three kinds: a living hinge, a thin strip between two thick plates; a snap arm, held at one end with a hook at the other; a flexure stage, a block on two parallel thin blades.
Letters: t is the thickness of the thin part in the direction it bends, L its free length between the thick parts, S how far its skin may stretch. Sizes are in mm, angles in degrees. Half of t or twice L bends twice as far or more, so change these first. Width only makes it stiffer.
Stretch: for bending again and again S is about 0.01 for PLA, 0.015 for ABS and ASA, 0.02 for PETG, 0.03 for nylon and polypropylene and 0.1 for TPU. For a single bend about 1.6 times that. A living hinge is bent harder and wears out: S = 0.05 for PETG, nylon and polypropylene.
Which lasts: polypropylene and nylon last longest. TPU bends furthest but holds nothing in place, so it suits the strip alone, with stiff plates. A PETG strip lasts some dozens of bends, and PLA soon snaps, also when it is kept bent: say so when they choose it for a living hinge.
Layers: they run along the bend from one thick part to the other, never across it, or it splits between two layers. A strip lies flat on the bed. An arm lies on its side, and blades stand on edge, so that the whole outline is drawn in every layer.
Living hinge: t = 0.4 to 0.6 mm, two or three layers, as wide as the plates. The plates are 2 to 4 mm thick. For a bend of A degrees L = A * t / (114.6 * S), and at least 5 mm: with S = 0.05 a strip of 0.4 mm needs 6.3 mm for 90 degrees and 12.6 mm for 180.
Where the strip sits: level with one face of the plates. H is how far the plates stand above the middle of the strip on the side they fold to. They meet at 180 - 2 * atan(2 * H / L) degrees: with t = 0.4 and L = 12.6, plates of 3 mm that fold away from the strip's side meet at 132 degrees, and those that fold to its side, where H = t / 2, at 176. For a box in two halves the strip is therefore level with the rims that meet.
Snap arm: t = 1 to 2 mm at the root and at least 5 mm wide, L = 10 to 20 * t, with a fillet of 0.5 * t at the root. Its end may bend by y = 0.67 * S * L * L / t: 20 mm long and 1.6 mm thick that is 3.4 mm in PETG and 1.7 in PLA. An arm that thins to half of t at its end may bend 1.6 times as far. The hook reaches 1 mm or more, but less than y, with a slope of 25 to 35 degrees to slide in on. Leave 0.3 to 0.5 mm of room round it in its catch, and free space of y + 0.5 mm behind the arm.
Flexure stage: two equal blades, t = 0.8 to 1.2 mm, L = 40 to 60 mm and 8 to 15 mm wide, 0.5 to 1 * L apart, from a thick frame to a thick block. The block stays level and goes sideways by at most y = 0.33 * S * L * L / t to each side, and no more than 0.1 * L: 40 mm long and 1.2 mm thick that is 4 mm by the second rule in PETG, where the first gives 8.8, and also in PLA, with 4.4. It also comes nearer to the frame by 0.6 * y * y / L, 0.24 mm here. Leave y + 0.5 mm free on both sides and put a stop on the frame there.
Groups: the app moves stiff pieces and does not bend them, so the thin part stays straight in the picture: say so. What moves is a group of its own although it is printed in one piece with the rest. The two groups touch where they are joined, without a gap and without running into each other.
Joints: a living hinge has one hinge whose axis runs along the fold, in the middle of the strip: half of L from either plate and half of t deep. Model it as printed, flat, at 0. One half of the strip belongs to each plate. Its limits are 0 to the A it was made for, and at least 2 degrees less than where the plates meet. A snap arm has one hinge in the middle of its thickness, L / 3 from the root, as that is where the bent arm seems to turn: the first third belongs to the fixed body, the rest with the hook is the group, from 0 to asin(1.5 * y / L) with y the reach of the hook + 0.2 mm. A stage is one group with one slide square to the flat of the blades, from -y to y, and the blades belong to the frame.
Ties: none.
A hinge with a pin that is printed in place, with 0.3 to 0.5 mm of room round the pin, is another thing: build that when they speak of a pin or knuckles.
Moves: the plate folds about the middle of the strip, the arm swings aside and springs back behind its catch, the block goes to and fro without turning. Let go, all but a worn living hinge go back by themselves.`,
  },
  {
    name: 'Spring clamp or clothes peg',
    words: ['spring clamp', 'clothes peg', 'clothespeg', 'clothes pin', 'clothespin'],
    about: `Bodies: two mirrored levers and one spring; a clamp also has a pivot pin and two soft jaw pads.
Levers: each runs the full length, jaw at one end and handle at the other, 0.1 to 0.2 wide. They touch or nearly touch at the jaws and spread to 0.3 to 0.6 at the handles. A peg's levers are solid bars with a shallow groove across for the spring and rounded notches near the jaw; a clamp's are ribbed or U-section, hollow on the inner side, with ears that overlap at the pivot.
Spring: a coil lying across the width between the levers, 0.3 to 0.5 from the jaw end, about 0.1 across, its two legs pressing the handles apart. In a clamp the pivot pin runs through the coil.
Moves: the levers rock in opposite directions about the axis of the coil; squeezing the handles opens the jaws.`,
  },
  {
    name: 'Scissors or pliers',
    words: ['scissors', 'pliers', 'vise grip', 'vice grip'],
    about: `Bodies: two long levers that cross, one pivot screw or rivet, and often two handle covers.
Levers: near mirror images, lapped over each other at the pivot, where each is cut to half thickness in pliers or simply lies flat against the other in scissors.
Scissors: blades 0.4 to 0.6 long, 0.02 thick, tapering to a point; handles end in closed finger loops, 0.2 to 0.3 long, open through the middle, often one larger than the other.
Pliers: jaws 0.2 to 0.3 long, thick, with fine grooves on the gripping faces and sometimes a cutter next to the pivot; handles curve outward, 0.6 to 0.7 long, in soft sleeves. Some have a small spring between the handles.
Pivot: 0.05 to 0.1 across, on the centre line where the levers cross, square to their flat faces.
Moves: the levers turn in opposite directions about the pivot, so opening the handles opens the other end.`,
  },
  {
    name: 'C-clamp',
    words: ['c clamp', 'g clamp', 'see clamp', 'sea clamp'],
    about: `Bodies: a C-shaped frame, a long screw, a swivel pad and a sliding handle bar.
Frame: one solid casting, 0.5 to 0.7 long, usually a T or I section 0.06 to 0.1 thick, with a small flat fixed pad at one end of the C and a threaded round boss at the other. Throat depth is 0.3 to 0.4.
Screw: a threaded rod 0.05 to 0.08 across and 0.5 to 0.7 long, through the boss and in line with the fixed pad. A round swivel pad, about twice the rod's width, sits on its inner end in a ball joint.
Handle: a thin bar through a cross hole near the outer end of the screw, 0.25 to 0.35 long, with a stop at each end.
Moves: the screw turns about its own axis and travels along it toward the fixed pad; the bar slides in its hole.`,
  },
  {
    name: 'Ballpoint pen',
    words: ['ballpoint', 'ball point', 'ballpoint pen', 'click pen', 'biro', 'pen'],
    yields: ['Pantograph'],
    about: `Bodies: a hollow barrel, often in two halves screwed together, a tapered tip, an ink refill, a small spring, a push button with its cam, and a clip. All but the clip are round and share one long axis.
Barrel: a tube 0.07 to 0.09 across with walls about 0.01, narrowing over the front 0.1 to a hole just wider than the refill's point.
Refill: a thin tube 0.02 to 0.04 across and 0.7 to 0.8 long, with a finer metal point at the front.
Spring: a short coil, 0.1 to 0.15 long, around the front of the refill, held between a step inside the tip and a shoulder on the refill.
Button: 0.05 to 0.1 sticks out of the rear, resting on a toothed cam that turns to lock.
Clip: a flat springy strip 0.25 to 0.35 long, fixed at the rear and standing just off the barrel.
Moves: button and refill slide along the long axis, about 0.03 to 0.05. A capped pen has no spring or button.`,
  },
  {
    name: 'Padlock',
    words: ['padlock', 'pad lock'],
    about: `Bodies: a body block, a U-shaped shackle, a lock cylinder and, hidden inside, a latch with a spring.
Body: a solid-looking block or a stack of plates, 0.5 to 0.6 of the height with the shackle closed, 0.5 to 0.65 wide and 0.2 to 0.3 thick, with rounded edges. Two round holes in the top take the shackle's legs.
Shackle: a bent round rod 0.1 to 0.15 across; one leg is longer and stays in the body, the short one has a notch near its end for the latch. A spring under the long leg pushes it up.
Lock cylinder: a round plug 0.2 to 0.25 across, set in the underside with a thin key slot; a combination lock has numbered rings or a front dial instead.
Moves: the shackle slides up along its legs by 0.1 to 0.15, then turns about the axis of the long leg. The plug turns about its own axis.`,
  },
  {
    name: 'Lock with a key',
    yields: ['Padlock'],
    words: [
      'lock with a key', 'lock with key', 'lock with keys', 'locks with a key', 'locks with keys', 'lock that opens with a key', 'lock and key', 'lock and a key', 'key lock', 'keyed lock', 'key cylinder',
      'cylinder lock', 'lock cylinder', 'pin tumbler', 'pin tumbler lock', 'pin tumbler cylinder', 'tumbler lock',
    ],
    // The sizes of the example are built and turned in test/machine-check.test.js.
    about: `Bodies: a housing with a round bore and a row of 3 to 5 pin holes above it, a plug that turns in the bore, a key, a key pin and a driver pin with a spring in each hole, and a sliding bolt behind the plug. Three pieces move against each other: the housing with driver pins and springs is the fixed body, the plug with key, key pins, disc and crank pin is one group, the bolt is one group.
Model it with the right key in and the bolt out. All joints are then at 0.
Sizes: L is the longest outside length, from the end of the key's bow to the back of the housing. R is the plug's radius, 0.12 * L, D the diameter of a pin, 0.06 * L, S the distance from pin to pin, 0.1 * L, G the gap between moving pieces, 0.2 to 0.4 mm printed. The bore has radius R + G, each pin hole is D + 2 * G wide. Make them params.
Example in mm: L = 68, R = 8, G = 0.3, D = 4, S = 7, K = 3.5, H = 8, C = 6, four pins, cuts 1, 3, 2, 2.5.
Places: the plug's axis is Y, the front of the housing is at Y = 0 and the key goes in towards +Y. The pins stand along Z over the axis. Heights are measured from the axis.
Key: a flat blade 0.6 * D thick and H high, its uncut upper edge at height K, about 0.45 * R. Each cut has a flat floor D + 2 * G long under its pin and sides at 45 degrees, so that the pins ride up as the key goes in. Cuts are 0.25 * D to 0.75 * D deep, and two neighbours differ by no more than S - D - 2 * G. Behind the last cut the tip slopes down at 45 degrees to 0.5 below the floor of the pin holes, so that it gets under the pins. A bow as thick as the blade rests with its shoulder on the plug's front.
Plug: the key slot is G larger all round than the blade and closed above and below, so that it never opens the round side. It ends 1 mm behind the key's tip, and the plug is solid for at least 3 mm behind it. The pin holes come down from the top through the slot to K - deepest cut - 1: without the key the key pins drop onto that floor, and the driver pins drop across the edge of the plug and lock it.
Key pins: each stands on the floor of its cut, with a flat top. Length of a key pin = sqrt(R*R - D*D/4) - K + cut. Its top is then a little below R, so that its corners just reach the round side of the plug and do not stick out as it turns. In the example 5.25, 7.25, 6.25 and 6.75. A cut of a wrong depth lifts or drops its pair, and one of the two pins then lies across the edge.
Driver pins: all alike, 1.5 * D long, with the lower end at R + G, level with the top of the bore, so that they stay outside the plug's edge. The split between the pins is there for every pin, whatever its cut.
Springs: one over each driver pin, 0.9 * D across, in a space 2 * D long, which is more than the deepest cut plus turns * wire. Sink its ends into the driver pin and the roof of the hole, so that they hang together with the housing. The holes are made from the top and closed by a strip, 3 mm thick.
Housing: a block 0.4 * L wide and 0.53 * L deep, from 15 below the axis to the top of the strip, 25.3 above it in the example. The first pin is 6 behind the front.
Held: the plug goes in from the front. A rim of radius R + 2, 2 thick, sits G in front of the housing, and a disc of the same radius, 3 thick, is screwed onto the plug's end G behind the block. Both are wider than the bore, so that the plug cannot slide out either way.
Crank pin: D across, on the back of the disc, C from the axis, with C + D / 2 no more than R. It starts 45 degrees above the side where the bolt comes out, at X = C*cos(45), Z = C*sin(45) with the bolt towards +X.
Bolt: a flat bar along X, 5 thick, G behind the disc. It has an upright slot at X = C*cos(45), D + 2 * G wide, from C*sin(45) - D / 2 - G to C + D / 2 + G in height, with 3 mm of bar above and below. The crank pin ends level with the bolt's far face.
Case: behind the block a room for the disc, 2 wider all round, and beyond it on both sides a channel for the bolt, G larger all round, at least 8 of which hold the bolt at each end. The bolt's tip sticks out by its whole way and ends level with the case when it is drawn in; behind its tail the channel is longer by that way plus 1. A cover, G behind the bolt, is screwed on last. In the example the block is 36 deep, the room goes from X = -12 to 12, the case from -32 to 22, its channel from -30, the bolt from -20 to 30.5, and the case ends 48 behind the front.
Joints: the plug has a hinge on its axis, "-Y", 0 to 90. The bolt has a slide along "+X", from "-2*C*cos(45)" to 0. Key and key pins have none, as they are in the plug's group; one that has to be a piece of its own gets a group with a "fixed" joint "on" the plug. Housing, driver pins and springs stay.
Ties: one pin, groups bolt and plug in that order, as the slot is in the first, at the crank pin, "along":"Z", the way of the slot. No "ratio": the pin and slot give the way by themselves, 2 * C * cos(45), 8.49 in the example.
Moves: the key turns the plug a quarter turn, the crank pin goes over the axis from one side to the other and draws the bolt in. The key pins go round inside the plug while the driver pins stay above it. The key comes out only at 0, where the pins stand under their holes.`,
  },
  {
    name: 'Tape dispenser',
    words: ['tape dispenser', 'tape holder', 'tape gun'],
    about: `Bodies: a weighted base, a removable hub, the roll of tape and a toothed cutter.
Base: long and low, hollow from below or filled with a weight, 0.35 to 0.45 wide and 0.4 to 0.5 high. Its middle is a deep open well between two side walls, and an arm slopes up to the front. A rubber or foam sheet covers the underside.
Hub: a spool 0.2 to 0.3 across that fills the core of the roll, with a stub axle at each end resting in open-topped slots in the side walls, about 0.6 to 0.7 back from the front.
Cutter: a thin metal strip with fine teeth across the front end of the arm, as wide as the tape, with a small flat ledge just behind it where the tape rests.
Moves: hub and roll turn about the axle, which runs across the width; the hub lifts straight out. There are usually no springs.`,
  },
  {
    name: 'Door latch',
    words: ['door latch', 'door catch', 'latch bolt', 'latch'],
    about: `Bodies: a case, a sliding bolt, a spring, a face plate, a turning cam and a separate strike plate.
Case: a hollow tube or a thin box, 0.7 to 0.8 long and 0.2 to 0.3 across, with a square or slotted hole through its side for the handle's spindle.
Bolt: solid, 0.15 to 0.2 across, sticking 0.1 to 0.15 out of the front, with one side sloped or rounded so it rides over the strike.
Spring: a coil in line with the bolt and behind it, pushing it out.
Face plate: a thin flat plate at the front, 0.3 to 0.4 wide and about 0.9 tall, with a hole for the bolt and a countersunk screw hole above and below. The strike plate is similar, with a rectangular opening.
Moves: the bolt slides along the case; the cam turns about the spindle, square to the bolt, and draws it back.`,
  },
  {
    name: 'Combination lock',
    words: [
      'combination lock', 'combo lock', 'number lock', 'dial lock', 'puzzle box lock', 'code lock', 'letter lock', 'cryptex', 'combination padlock', 'combo padlock',
      'lock with a combination', 'lock with a code', 'lock with numbers', 'lock with dials', 'lock with number dials',
    ],
    // Built from these sizes in test/machine-check.test.js.
    about: `Bodies: a housing, 3 or 4 dials in a row on one axis, and a bar that slides along that axis with one tooth for each dial. The housing is the fixed body, each dial is a group and the bar with its teeth, nose and knob is one group.
How it locks: each dial has an inner ring with one gap in it. A tooth of the bar gets through only where that gap is, so one dial that is turned away holds the bar.
Sizes: L is the length of the housing along the axis, its longest outside length, without nose and knob. N is the number of dials and G the gap between moving pieces, 0.2 to 0.4 mm printed. Make them params, and the axis X, with the housing from x = 0 to L.
Example: N = 3, L = 60, G = 0.3, E = 6, D = 36, R = 8, A = 14, K = 10, B = 5, W = 4, T = 15.6, P = 15.9, S = 10.6.
Housing: an end plate E = 0.1*L thick at each end, about D wide, joined by a rail about 0.4*D wide along the underside, 1 mm clear of the dials, and by a tube on the axis, A = 0.23*L across, that the dials turn on. The rest stays open, so that fingers reach the dials. Tube and both plates have a bore of R + 2*G for the bar.
Slot: a slot W + 2*G wide through the wall of the tube on its +Z side only, from plate to plate. The teeth stand out through it.
Dials: rings D = 0.6*L across and T = (L - 2*E - (N+1)*G)/N thick, G apart and G from the plates. From one to the next it is P = T + G, and dial k, counted from 0, begins at x = E + G + k*P.
Inside a dial: two parts, one behind the other. First the free space, B + G long and 2*(K + G) across, in which its tooth stands while locked, so that the dial can turn. Then the inner ring for the rest of T, with a bore of A + 2*G that runs on the tube, and one gap W + 1 wide, cut from the bore out to K + G, through the whole ring on the +Z side.
Bar: a round rod R = 0.13*L across. Each tooth is a block B = 0.08*L long and W = 0.07*L wide that reaches from inside the rod to K = 0.17*L from the axis, through the slot. Tooth k begins where dial k begins. K is at least 2 mm more than A/2 + G, or the tooth has little to push against, and W + 1 is less than the way from one number to the next at that radius, or the number beside the right one opens it too.
Slide: S = P - G - B, which is T - B. The tooth goes from the free space right into the gap of its own dial and stops level with the far side of that dial. So the dials cannot turn while it is open. The thicker the dials, the longer the slide.
Nose and knob: the rod sticks out S at x = 0 as the bolt, and is level with the plate when open. At the other end it goes through the plate to a knob, 0.3*L across, that starts G outside it.
Shackle in place of a knob: the rod is the long leg of a U. Its short leg goes S - 1 deep into a blind hole in the plate, beside the dials, and comes free when the bar slides out.
Kept from turning: the teeth lie in the slot of the tube, G free on each side. Without that the bar turns along with the dials and the lock opens at any number.
Stops: the plate at x = 0 stops the first tooth when it shuts, and the other plate stops the last tooth when it opens, each with G left. So the bar cannot be pulled out.
Assembly: the plate at x = L is a piece of its own, screwed to the rail. The dials go on the tube, then the bar goes in with its teeth through all gaps, then this plate, then the knob. Model that plate in the fixed body.
Numbers: n on each dial, evenly round its rim, 360/n degrees apart, 10 as a rule. An index line on top of both plates, at +Z, shows which one counts. The right number of a dial stands at +Z when its gap does, right above it. The number that is j higher goes -j*360/n degrees round "+X" from there, and comes to the line when the dial turns by j*360/n. Engrave each with its own "text" step, 0.8 mm deep into the rim, turned with "rot" about the axis. Pick a right number for each dial if none is told, and say which.
Model it with all gaps in line at +Z, so the right numbers show, and the bar in the locked place. From there the bar can slide and each dial can turn. With a dial drawn turned away the bar would run into it.
Joints: each dial has a hinge about "+X" on the axis, 0 to 360. The bar has a slide along "+X" from 0 to S. None is "on" another.
Ties: none, neither between dials nor between dials and bar. It is the shape that locks: say that the app lets each move by itself, and that the bar only gets through with all dials at 0.
Other design: a stack of discs on one shaft, each with one gap in its outer edge, and a side bar along the stack that drops into the gaps when all are in line. The dial turns the last disc, and a pin on each disc takes the next one along. The side bar has a slide straight towards the shaft, as far as the gaps are deep, and the bolt is free once it is in.
Moves: the dials turn one by one until the right numbers are at the line, then the bar slides along the axis and its nose comes in. Pushed back, it locks once a dial is turned.`,
  },
  {
    name: 'Box with a sliding lid',
    words: [
      ...['lid', 'cover'].flatMap((top) => [
        `sliding ${top}`, `slide on ${top}`, `slide in ${top}`, `${top} that slides`, `${top}s that slide`, `${top} which slides`, `${top} slides`, `${top}s slide`,
      ]),
      'pencil box',
    ],
    about: `Bodies: an open box and a flat lid that slides out at one end.
Box: a floor and four walls 0.03 to 0.05 thick, at least 2.5 mm, open at the top. The lid leaves along the longest side, so one short end is the closed end and the other the open end.
Grooves: one along the inside of each long wall, level and at the same height, joined by one across the inside of the closed end. Each is half the wall deep. Above it the wall goes on as a lip 0.02 to 0.03 high, at least 1.5 mm, that keeps the lid from lifting out. At the open end both run out through the end face.
Low wall: between the long walls, the wall at the open end stops at the bottom of the grooves, so that the lid passes over it. Cut away all of it above that, the lip too.
Lid: a flat plate 0.025 to 0.04 thick, at least 2 mm, that lies in the grooves below the lip. With play for the room on each side, 0.2 to 0.4 mm, it is as wide as the inside of the box + 2 * (groove depth - play), and reaches from play short of the end of the groove at the closed end to the outer face of the open end.
Room: cut the grooves with one "pocket" step in the box, "for" the lid, with the play as its "gap", after the walls and the low wall.
Stop: the end of the groove at the closed end stops the lid when it shuts. A small bump under the lid, just inside the low wall, 0.1 to 0.2 wide and 0.2 mm higher than the play, clicks over that wall and keeps the lid shut.
Finger notch: a shallow dip in the top of the lid near the open end, 0.15 to 0.25 wide across the lid and at most half its thickness deep.
Model it shut, with the lid in its grooves.
Joints: the lid is a group of its own with one slide along the grooves, pointing out of the open end, from 0 to 0.9 of the lid's length, so that its last end is still held.
Moves: the lid slides straight out over the low wall and back, without lifting or turning.`,
  },
  {
    name: 'Hole punch',
    words: ['hole punch', 'hole puncher', 'paper punch'],
    about: `Bodies: a base, a lever, two round punch pins (one in a single-hole punch), a return spring on each pin, a pivot pin, and a tray for the waste paper.
Base: a sheet metal or cast body, the full length and 0.4 to 0.6 deep, with a narrow paper slot along the front, about 0.02 high, and a round die hole under each pin. The hollow space below is closed by a thin plastic tray that snaps on and covers the underside.
Lever: a wide hollow cover, open underneath, 0.8 to 1 long, hinged at the back between two upright ears.
Punch pins: solid, 0.05 to 0.06 across, upright in guides above the paper slot, evenly spaced about the middle and roughly 0.6 to 0.7 apart, each with a short coil spring around it.
Moves: the lever swings down about the pivot, which runs along the length at the back; the pins slide straight down and the springs lift them again. A single-hole punch is built like pliers, with one pin at the jaw and a spring between the handles.`,
  },
  {
    name: 'Desk lamp with parallel arms',
    words: ['desk lamp', 'lamp arm', 'balanced arm lamp', 'swing arm lamp', 'architect lamp', 'architect s lamp', 'architects lamp', 'drafting lamp', 'anglepoise'],
    about: `Bodies: a heavy base or table clamp, a base bracket on an upright post, a lower and an upper pair of parallel bars, an elbow plate between the pairs, a head bracket, a shade with its bulb holder, and two to four springs.
Base: a solid disc 0.2 to 0.3 across and 0.02 to 0.04 thick. The bracket's post, 0.01 to 0.02 across, stands in a hole in it.
Bars: thin square tubes or flat strips, 0.01 to 0.02 wide and 0.35 to 0.45 long. The two bars of a pair are equally long from pin to pin and lie 0.03 to 0.06 apart.
Pins: one at each end of each bar, all running across the width. The lower pair joins the base bracket to the elbow plate, the upper pair joins the elbow plate to the head bracket. The two pins of a pair sit as far apart, and at the same slant, at both of its ends, so that the bars stay parallel.
Springs: long thin coils beside the bars, from the bracket to a point partway up a bar, holding the weight of the arm.
Shade: a hollow cone or cup, open at the front, 0.15 to 0.25 across, on one pin at the head bracket.
Moves: a lower bar turns about its pin on the base bracket; its twin turns by the same angle and the elbow plate is carried along an arc without tilting, with everything beyond it. The upper pair does the same about the elbow plate and carries the head bracket. The shade tilts about its own pin, and the whole arm turns about the upright post. A lamp with single bars or a bendy neck has no such pairs.`,
  },
  {
    name: 'Bench vise',
    words: ['bench vise', 'bench vice', 'table vice', 'woodworking vice', 'vise'],
    about: `Bodies: a fixed body with the back jaw, a sliding front jaw with its beam, a long screw, a nut, a handle bar, two jaw plates and often a swivel base.
Body: a heavy casting, 0.4 to 0.6 long, with a rectangular channel right through it below the jaw and ears with bolt holes at the foot.
Sliding jaw: one piece with a beam 0.1 to 0.15 wide and 0.4 to 0.6 long that fits the channel closely. The beam is hollow, open underneath, and covers the screw.
Jaw plates: hard flat strips with a fine pattern, 0.25 to 0.4 wide and 0.05 to 0.1 high, one screwed to each jaw, face to face.
Screw: a threaded rod 0.04 to 0.07 across and 0.5 to 0.7 long, inside the beam and parallel to it. A collar holds it in the front jaw, where it can turn but not slide. Its thread runs through the nut, a block fixed to the body inside the channel.
Handle: a thin bar 0.3 to 0.4 long through a cross hole in the screw's head at the very front, with a stop at each end.
Moves: the screw turns about its own axis, the handle bar with it. The nut stands still, so each turn slides the screw, the sliding jaw and the bar together along the screw's axis by one thread step, 0.01 to 0.02. The bar also slides in its hole, and a swivel base lets the whole vise turn about an upright axis.`,
  },
  {
    name: 'Winged corkscrew',
    words: ['winged corkscrew', 'wing corkscrew', 'corkscrew', 'cork screw', 'wine opener'],
    about: `Bodies: a frame, a toothed shaft with a handle on top and a spiral worm below, two wings, and two pins.
Frame: an open cage, 0.5 to 0.7 high, with a round collar at the bottom, 0.15 to 0.2 across, that sits on the bottle's neck. At the top a short sleeve guides the shaft, with a pair of ears on each side for a wing.
Shaft: a round rod 0.05 to 0.07 across on the middle line. The teeth are rings all the way round it, so they still mesh when it turns. The handle, a flat loop or cross bar 0.2 to 0.3 wide, is fixed to its top.
Worm: a pointed spiral of wire, 0.3 to 0.35 long and 0.04 to 0.06 across, fixed in the lower end of the shaft and hidden in the cage.
Wings: mirrored levers 0.5 to 0.6 long, hanging beside the frame. The inner end of each is a part of a gear, with 3 to 6 teeth at 0.06 to 0.08 from its pin, meshing with the shaft from its own side.
Pins: one for each wing, through the ears, square to the shaft and level with each other.
Moves: the shaft slides along its own axis, and both wings turn about their pins by equal angles in opposite directions. Shaft down lifts the wings; pressing the wings down, 120 to 140 degrees, draws the shaft, worm and handle up by 0.13 to 0.2. The handle also turns the shaft and worm about their axis, which does not move the wings by itself. A waiter's corkscrew is a different thing: a folding handle with one hinged lever, and no teeth.`,
  },
  {
    name: 'Toggle clamp',
    words: ['toggle clamp', 'hold down clamp', 'holddown clamp'],
    about: `Bodies: a base bracket, a clamping arm, a handle, a pair of short links that work as one, four pins or rivets, and a spindle with a rubber tip.
Base: bent sheet metal, 0.25 to 0.4 long, with a flat foot with four screw holes and two upright cheeks.
Arm: a U-shaped or doubled flat bar, 0.4 to 0.6 long, with a slot at its free end. The spindle, a threaded rod 0.03 to 0.05 across, stands in the slot between two nuts and points down.
Handle: a flat lever 0.5 to 0.7 long with a soft grip, holding two of the pins close together at its lower end.
Pins: all parallel, across the width, 0.02 to 0.04 across. The arm turns on one in the base and the links on another in the base. The handle is pinned to the arm at one point and to the free end of the links at another, and to nothing else.
Moves: the arm turns about its pin in the base, by about 90 degrees. Pulling the handle takes the arm and the links along together, so none of the three moves alone. It locks when the links' two pins and the handle's pin on the arm come into one line, or just past it, where a stop holds it: then pushing up on the arm cannot open it.`,
  },
  {
    name: 'Lever press or nutcracker',
    words: [
      'lever press', 'lever operated press', 'press with a lever', 'press with a long lever', 'hand press', 'hand press with a lever', 'arbor press', 'arbour press',
      'can crusher', 'can press', 'bottle crusher', 'nutcracker', 'nut cracker', 'garlic press', 'garlic crusher', 'juice press', 'citrus press', 'lemon squeezer', 'potato ricer',
    ],
    about: `Bodies: a frame with a guide, a long lever on a pin, a ram that slides in the guide, and a pair of short links between lever and ram. The lever's pin goes round in an arc and the ram goes straight, so the two are never pinned to each other directly: that locks. A nutcracker or garlic press is only two hinged arms, see TWO ARMS. An arbor press has no link: a gear on the handle's shaft moves teeth on the ram, so build it as a rack and pinion, one tie of pi * M * teeth / 360 mm per degree.
Sizes: S is the wanted stroke, D the pins' diameter, 5 to 10 mm, G the gap around what moves, 0.3 to 0.5 mm, W the wall around a hole, at least 0.8 * D, and F = D / 2 + G + W half the width of lever, links and ram. Holes that turn on a pin are D + 2 * G wide.
Short arm: a, from the lever's pivot to its pin for the links, and A, the angle the lever turns to each side of level, give S = 2 * a * sin(A). Take A = 30 and a = S. If that is less than 3 * F, the links run into the frame: take a = 3 * F and A = asin(S / (2 * a)).
Place of the ram: the lever's pin moves sideways by a * (1 - cos(A)). Halve that: e = a * (1 - cos(A)) / 2, and put the ram's middle line at a - e from the pivot. The links then lean by the same small angle to both sides, and the stroke is exactly S.
Links: L from pin to pin is the larger of 0.4 * a and 1.35 * (2 * F + G). A shorter one leans too far, or lets the lever run into the top of the ram.
Force: the ram presses about H / a times as hard as the hand, H being the length from the pivot to the hand, and a little harder toward the ends. H is 4 to 6 * a. The hand moves as many times further.
Guide: a block around the ram, G larger all round, W thick and K long, K at least 4 * F and at least S / 2, or the ram tilts and jams. Make ram and hole square or flat, not round, so that the ram cannot turn. Its top is F + 2 * G below the ram's pin at the lowest, so that the links stay above it.
Ram: 2 * F wide with a round end about its pin at the top. A pressing plate, wider than the hole, sits on its lower end, F + 4 * G + S + K below the pin, so that it just clears the guide at the highest. At the lowest it stops above the base by the height that is left of what is pressed.
Layers, along the pins: lever and ram lie in the middle, equally thick. The links lie on both sides of them, G away, and are one group with their two pins, which go through lever and ram. The frame has a cheek on both sides of the lever, G away, that hold the pivot pin.
Frame: a base, a column under the pivot that carries the guide by an arm, and the cheeks on top, F to each side of the pivot. Between the cheeks it is open to 2 * F + G below the pivot, or the lever hits it when it is down. The plate and what it presses must fit in front of the column, within a - e - F - G of the ram's middle; for something wider, set the column back and let the cheeks reach forward. The pivot is higher above the base than H * sin(A) + F + 30 mm, so that the hand does not hit the table.
Model it in the middle of the stroke with the lever level. With the pins along Y, the pivot at [0, 0, Z] and the ram on the +X side, the lever's pin is at [a, 0, Z] and the ram's at [a - e, 0, Z - sqrt(L^2 - e^2)].
Joints: the lever is driven, a hinge at the pivot, axis "+Y", so that it presses as the angle grows, from -A to A. The links have a hinge at the lever's pin, "on" the lever, and the ram a slide along "-Z", which goes S / 2 to each side of 0. Give both wide limits.
Ties: one pin, groups links and ram, at the ram's pin.
SLOT INSTEAD OF LINKS: a pin in the ram slides in a slot along the lever. The ram's middle line is c from the pivot, S = 2 * c * tan(A), so c = S / (2 * tan(A)), with A at most 25, as the slot also pushes the ram sideways, and K at least S. If c is less than 3 * F, take c = 3 * F and A = atan(S / (2 * c)). The slot is D + 2 * G wide and goes from c - D / 2 - G to c / cos(A) + D / 2 + G from the pivot; a shorter one locks the lever. The ram's top is a fork with a prong on each side of the lever, open to 2 * F + G below its pin and closed by W below that. Count the guide's top and the plate from there, 2 * F + G + W below the pin instead of F. The gain is H / c with the lever level and falls to H * cos(A)^2 / c. Ties: one pin, groups lever and ram in that order, at the ram's pin, [c, 0, Z], "along":"X".
TWO ARMS, for a nutcracker or a garlic press: two equal arms, H long, hinged at one end, with what is pressed between them at n from the pin. It is pressed H / n times as hard as the hand squeezes.
Arms: shut, their inner faces are parallel and g apart, the pivot halfway between them. For something N thick, g is 0.3 to 0.5 * N, n at least 1.5 * (N - g), and they open by asin((N - g) / n) + 3 degrees. Shallow hollows with ridges at n keep a nut from slipping out.
Hinge of the arms: one arm ends in two ears that hold the pin, the other in a tongue between them, G from each and round about the pin. Ears and tongue reach F from the pin, and the arms get their full width only from F + g + G on, or they run into the ears when they open.
Garlic press: the lower arm carries an open box at n with many 1.5 to 2 mm holes in its floor. The upper arm carries a plunger, G smaller all round than the box, on a pin of its own, so that it goes in straight: a slide of its own and a pin tie as for the slot above.
Joints of the arms: the lower one is the fixed body, the upper one has a hinge at the pin, from 0 shut to fully open. No ties, except for a plunger.
Moves: pulling the lever down swings the links a little and pushes the ram straight down its whole stroke; lifting it draws the ram back up. The arms of a nutcracker turn about their one pin.`,
  },
  {
    name: 'Scissor jack',
    words: ['scissor jack', 'scissors jack', 'car jack'],
    about: `Bodies: a base plate, a top saddle, two lower and two upper arms, two side blocks, a long screw, and pins.
Base: a flat or shallow U-shaped plate, 0.3 to 0.4 long and 0.15 to 0.2 wide. The saddle is smaller, 0.1 to 0.2 long, often with a groove or raised edges.
Arms: four U-shaped channels, open on one side so that they nest when folded, all 0.35 to 0.45 long from pin to pin. Seen from the side they form a diamond.
Pins: two side by side in the base for the lower arms, two in the saddle for the upper arms, and one at each side corner, where a lower and an upper arm meet on a side block. All run across the width. The two arms that meet at the base, and the two at the saddle, have gear teeth on their ends that mesh.
Screw: a threaded rod 0.02 to 0.04 across, lying level from corner to corner, the full length. It is threaded through one side block and only turns in the other, against a collar. An eye or hex for the crank is on its outer end.
Moves: turning the screw about its own axis draws the side blocks together. All four arms turn by the same angle, the two of each pair in opposite directions, and the saddle goes straight up without tilting, from 0.15 to 0.25 high when folded to 0.7 to 0.8. The screw rises with the side blocks, half as far as the saddle.`,
  },
  {
    name: 'Hand crank with gears',
    words: ['hand crank', 'geared crank', 'gear crank', 'crank gear', 'crank and gear', 'crank with gear', 'hand cranked gear'],
    yields: ['Gearbox or gear train', 'Planetary gears', 'Cycloidal drive', 'Worm drive', 'Rack and pinion', 'Linear slide with a screw or belt', 'Two-axis table or gantry', 'Gear pump', 'Peristaltic pump', 'Syringe pump', 'Conveyor', 'Automaton or moving figure'],
    about: `Bodies: a frame or housing, a crank arm with a knob, a drive shaft, a large gear, a small gear and a driven shaft.
Frame: one or two flat plates 0.03 to 0.06 thick, or a closed box, with a round hole or a fixed post for each shaft.
Crank: a flat arm 0.3 to 0.5 long, fixed to the outer end of the drive shaft. The knob, 0.08 to 0.12 across and 0.15 to 0.25 long, stands on a pin at the arm's far end, parallel to the shaft and pointing away from the frame.
Gears: discs 0.04 to 0.08 thick with teeth of one size, the large one 0.4 to 0.5 across and the small one 0.1 to 0.25, each fixed to its own shaft. They lie in one plane.
Shafts: parallel, 0.04 to 0.08 across. Their distance is half the sum of the two gears' widths, measured halfway up the teeth, so that the teeth mesh without cutting into each other.
Moves: the crank arm, drive shaft and large gear turn as one about the drive shaft's axis. The small gear and driven shaft turn the other way about their own axis, faster by the large gear's tooth count divided by the small one's. The knob is carried round and spins freely on its pin. When the shafts are square to each other the gears are cones whose axes meet in a point.`,
  },
  {
    name: 'Gearbox or gear train',
    words: ['gearbox', 'gear box', 'gear train', 'geartrain', 'reduction gear', 'reduction gearbox', 'gear reduction', 'gear reducer', 'speed reducer'],
    yields: ['Planetary gears', 'Cycloidal drive', 'Worm drive'],
    about: `Bodies: a housing, its cover, an input shaft, an output shaft, often one or more shafts between them, and two or more gears.
Housing: a closed box with walls 0.03 to 0.05 thick, split so that the shafts can be laid in; the cover is the other half or one wall, screwed on.
Shafts: parallel, 0.05 to 0.1 across. Each is held at both ends, in a bearing or a round boss in two opposite walls, with the holes in line. Only the input and the output go on through a wall. A shaft never ends in the air.
Gears: with M one size for all that mesh, a gear is M * teeth wide halfway up its teeth, and M more on each side to the tips. Two meshing gears lie in one plane with their axes M * (teeth_a + teeth_b) / 2 apart, a tooth of one facing a gap of the other. The housing clears all tips.
Stages: a small gear drives a large one. The next small gear is fixed on the large one's shaft, beside it in another plane, and drives the next large one.
Ratio: input turns for one output turn = the product over all meshes of driven teeth / driving teeth. A gear that only sits between two others changes the direction, not the ratio.
Moves: each shaft, with all gears fixed on it, is one group with one hinge about its own axis. One tie for each mesh, from the driving to the driven shaft: ratio -driving / driven, with both axes pointing the same way.`,
  },
  {
    name: 'Planetary gears',
    words: ['planetary gear', 'planetary gearset', 'planetary gearbox', 'planetary gear box', 'planetary reduction', 'planetary drive', 'planet gear', 'sun gear', 'epicyclic gear', 'epicyclic gearbox', 'epicyclic gear box', 'epicyclic drive'],
    about: `Bodies: a housing, a ring gear with teeth on its inside, a sun gear on the input shaft, 3 or 4 equal planet gears, and a carrier with a pin for each planet and the output shaft.
Teeth: all one size, each gear M * teeth wide halfway up its teeth. ring = sun + 2 * planet. (sun + ring) / number of planets is a whole number, or evenly spaced planets do not fit in.
Places: sun, ring and carrier share one axis. The planets lie in the plane of the sun, evenly round it, their axes M * (sun + planet) / 2 from its axis. Each meshes with the sun inside and the ring outside, and clears the next planet.
Held: the ring is fixed in the housing. The carrier, a plate on each side of the planets, holds both ends of every planet pin. The input and output shafts stand in bearings in opposite end walls; the inner end of the sun's shaft turns in the carrier.
Ratio: with the ring fixed and the carrier as output, sun to carrier is 1 + ring / sun, both turning the same way.
Moves: sun and carrier each have a hinge about the main axis. Each planet has its own hinge about its pin, "on" the carrier, so that it is carried round. All axes point the same way. Ties: sun to carrier, ratio sun / (sun + ring); carrier to each planet, ratio -ring / planet. The ring has no joint.`,
  },
  {
    name: 'Cycloidal drive',
    words: ['cycloidal drive', 'cycloid drive', 'cyclo drive', 'cycloidal gearbox', 'cycloidal gear box', 'cycloid gearbox', 'cyclo gearbox', 'cycloidal reducer', 'cycloid reducer', 'cyclo reducer', 'cycloidal gear reducer', 'cycloidal speed reducer', 'cycloidal reduction', 'cycloidal disc', 'cycloidal disk'],
    // The outline, its limit and the second disc are tried in test/mechanisms.test.js, the whole drive in test/machine-check.test.js.
    about: `Bodies: a housing with N + 1 round ring pins, an input shaft with an eccentric, a disc with N lobes, an output plate with 4 to 8 pins and the output shaft, and a cover. Input shaft, disc and output plate are a group each.
Sizes: R is the radius of the circle through the middles of the ring pins, D the diameter of a ring pin, E the eccentricity, which is how far the middle of the disc is from the main axis, and G the gap all round, 0.15 to 0.25 mm printed, 0.05 machined. Make them and N params. The whole is about 2.6 * R across. D is 0.25 to 0.5 of the distance between two pins, 2*R*sin(180/(N+1)). Example: N = 10, R = 40, D = 6, E = 2, G = 0.2.
Eccentricity: K = E*(N+1)/R is 0.5 to 0.75. E stays below R/(N+1) * sqrt(1 - ((D/2+G)/R)*((D/2+G)/R)*(N+2)*(N+2)*(N+2)/(27*N)), or the lobes cut into themselves. When it does not, make D smaller. D is also more than 2*E + 1, so that the wall can hold the pins.
Outline of the disc, from its own middle, for t in degrees, with W = sqrt(R*R + E*E*(N+1)*(N+1) - 2*R*E*(N+1)*cos(N*t)):
x = R*cos(t) - E*cos((N+1)*t) - (D/2+G)*(R*cos(t) - E*(N+1)*cos((N+1)*t))/W
y = R*sin(t) - E*sin((N+1)*t) - (D/2+G)*(R*sin(t) - E*(N+1)*sin((N+1)*t))/W
The gap is already in it, so add no other. Never draw the lobes as circles or a sine wave: they jam. One lobe is enough: an extrude with a path that starts at [0,0], goes to the point for t = 0 and on with one "curve" through the 12 points for t = 30/N, 60/N and so on to 360/N, with "at" [E,0,z] and "repeat" {"circle":{"count":"N","axis":"Z","center":["E",0,0]}}. Write the points as expressions, so that they follow the sizes.
Places: the main axis is Z. Model it with the eccentric towards +X: the middle of the disc is at [E,0], the first ring pin at [R,0], the others evenly round the main axis. A dent of the disc then lies at the first pin.
Housing: a cup with a round room of radius R + 2*E - D/2 + 0.5, so that the ring pins are partly sunk in its wall. They stand on its floor and are as high as the disc or higher. The cover closes the room.
Input: a shaft through the floor, on the main axis, and on it the eccentric, a round disc about 0.5 * R across with its middle at [E,0], as thick as the lobed disc. It is more than the shaft plus 2*E across. The disc has a bore for it, 2*G wider, or a ball bearing between them.
Output: the plate lies on the far side of the disc, with its shaft through the cover on the main axis. Its pins are evenly round the main axis, about 0.55 to 0.6 * R out, and 0.12 to 0.2 * R across. They go through holes in the disc that are as far out from the middle of the disc. Each hole is the output pin plus 2*E plus 2*G across: 6 + 4 + 0.4 = 10.4 in the example. Leave at least 3 mm of disc between holes, bore and dents; the dents are R - E - D/2 - G from its middle.
Heights: disc 0.15 to 0.25 * R thick. 0.3 to 0.5 mm between floor, disc, plate and cover. The output pins and the eccentric stop as far short of what lies behind them.
Two discs: one disc shakes at speed. A second one in the next layer sits on a second eccentric towards -X, its middle at [-E,0], its outline turned by 180/N about its own middle, but its holes not turned.
Ratio: N turns of the input give one turn of the output, the other way round. When the output plate is held and the ring turns instead, it is N + 1 to 1, the same way round as the input.
Joints: all axes "+Z". The input has a hinge on the main axis, 0 to "360*N" for one turn of the output. The disc has a hinge at [E,0,z] "on" the input, "-360*(N+1)" to 0. The output has a hinge on the main axis, -360 to 0, and is not "on" another. The housing with the ring pins has none.
Ties: input to disc, ratio "-(N+1)/N", as its hinge is carried round by the input: against the housing it then turns back by 1/N of a turn for each turn of the input. Input to output, ratio "-1/N". No tie between disc and output.
Moves: the input turns, the middle of the disc goes round with the eccentric, and the disc rolls slowly backwards inside the ring pins. Its holes push the output pins along, so that the output turns as the disc does, without the wobble.`,
  },
  {
    name: 'Differential',
    words: ['differential', 'differential gear', 'differential gearbox', 'differential gear box', 'diff gear', 'car differential'],
    about: `Bodies: a housing, a carrier with a cross pin, two equal side gears, each on its own half shaft, and one or two equal small planet gears on the cross pin. Two are balanced, one is enough for a toy.
Teeth: all four gears are cones with one M, side teeth S and planet teeth P, both even, such as 16 and 10. Each side gear gets "partner" P and each planet "partner" S.
Places: everything is measured from the centre, where the shafts and the cross pin meet, with the half shafts along X and the pin along Z. The wide ends of the side gears are at X = -M * P / 2 and +M * P / 2, those of the planets at Z = -M * S / 2 and +M * S / 2, and all four narrow towards the centre: gear axis "-X" for the one at +X, "-Z" for the one at +Z. "h" is 0.35 of that distance. Side gears get "turn" "90 + 180/S", planets 0, so that a gap faces each tooth.
Sizes: M * S is 0.25 to 0.35. Half shafts are 0.2 * M * S across, the pin 0.2 * M * P.
Room: the tips of a gear reach M * teeth / 2 + 1.3 * M * sqrt(1 + (teeth / partner)^2) from its axis. A is that for a planet plus 0.5 mm, B that for a side gear plus 0.5 mm.
Carrier: an open frame, 0.5 * M * S wide along Y and 2 * M thick, whose two end plates start at A to each side along X and whose two bars start at B to each side along Z. The gears go in through its open sides. Each end plate has a tube on its outside, round the half shaft, that turns in the housing. The cross pin goes through both planets and is held tight in both bars.
Held: each half shaft starts in its side gear, never reaches the pin, and turns in the bore of the end plate and tube, 0.2 mm wider all round. The planets turn on the pin with the same room. A collar half as wide as M * teeth on the wide end of each gear reaches to 0.3 mm from the plate or bar and keeps the gear in mesh.
Housing: a base and two end walls with a bore for each tube, 0.2 mm wider all round, 0.5 mm outside the end plates. The carrier's corners sweep a circle about X, so the base stays 1 mm clear of it. A wheel or other output is fixed to the outer end of each half shaft, outside the walls.
Input: when a motor or drive shaft turns it, a large gear of G teeth is fixed round one tube or end plate of the carrier, and a pinion of N teeth on its own shaft meshes with it. The pinion and its shaft stay clear of the turning carrier. On a parallel shaft, also about "+X", the tie from pinion to carrier has ratio -N / G. On a square shaft both are cones: ratio N / G when the large one narrows towards +X and the pinion's axis points away from the carrier, -N / G when it narrows towards -X.
Joints: model it as placed, all joints at 0. Carrier and both half shafts each have a hinge about "+X" through the centre, -360 to 360, and none of the three is "on" another. Each planet is a group of its own, "on" the carrier, with a hinge through the centre that points outwards along the pin, "+Z" for the upper and "-Z" for the lower, and limits of 360 * S / P each way.
Ties: joints left (at -X), right (at +X) and carrier, "ratios" [0.5, 0.5]. For each planet joints left, right and planet, "ratios" ["S/P/2", "-S/P/2"], the same for both as each points outwards. No tie with one "ratio" between the half shafts, which would lock them together.
Moves: the carrier turns at half the sum of the two half shafts. When both turn alike the whole inside goes round as one and the planets do not spin. When one stands still the other turns twice as far as the carrier. When the carrier stands still they turn opposite ways.`,
  },
  {
    name: 'Worm drive',
    words: ['worm gear', 'worm drive', 'worm wheel', 'worm gearbox', 'worm gear box', 'worm reducer', 'worm and wheel', 'worm and gear'],
    about: `Bodies: a housing with a cover, a worm on the input shaft, and a worm wheel on the output shaft.
Worm: a screw thread round a shaft, with 1 start, sometimes 2 to 4, and 3 to 6 turns long. From one ridge to the next is pi * M.
Wheel: M * teeth wide halfway up its teeth, usually with 20 to 60 teeth. They slant a little to follow the thread, and their tips are often hollowed to wrap round the worm.
Places: the shafts are square to each other and do not meet. Their axes are half the worm's width plus half the wheel's apart, both measured halfway up the teeth. The middle of the worm lies over the middle plane of the wheel, a ridge in a gap.
Held: each shaft at both ends, in bearings or bosses in opposite walls: the worm's on either side of the wheel, the wheel's on either side of the worm. Collars keep the worm from sliding.
Ratio: worm turns for one wheel turn = wheel teeth / starts. With 1 start the wheel usually cannot drive the worm.
Moves: each shaft has one hinge about its own axis. One tie from worm to wheel, ratio -starts / teeth for a right-handed thread with the worm's axis "+X", the wheel's "+Y" and the wheel below the worm (-Z); plus when the wheel is above, and the other sign again for a left-handed thread.`,
  },
  {
    name: 'Rack and pinion',
    words: ['rack and pinion', 'pinion and rack', 'rack and gear', 'rack gear', 'gear rack', 'toothed rack'],
    about: `Bodies: a housing, a rack, a pinion and its shaft, often with a knob or crank.
Rack: a straight bar with teeth along one side, as long as its travel plus the part that stays in the guide. From tooth to tooth is pi * M.
Pinion: a small gear, usually 12 to 30 teeth, M * teeth wide halfway up its teeth and fixed on its shaft.
Places: the shaft is square to the rack. Its axis is M * teeth / 2 from the line halfway up the rack's teeth, a tooth of the pinion in a gap of the rack.
Held: the shaft at both ends, in bosses in two walls on either side of the rack. The rack slides in a close channel in the housing that backs it up opposite the pinion, so that the teeth cannot part, and is open at the ends to let it out.
Ratio: one turn of the pinion moves the rack by pi * M * teeth, so each degree by pi * M * teeth / 360 mm.
Moves: the shaft with the pinion has a hinge about its own axis, the rack a slide along its length. One tie from pinion to rack, ratio pi * M * teeth / 360: minus with the pinion's axis "+Y", the rack's "+X" and the rack below the pinion (-Z), plus when the rack is above. The rack's limits keep its teeth at the pinion.`,
  },
  {
    name: 'Belt or chain drive',
    words: ['belt drive', 'chain drive', 'timing belt', 'toothed belt', 'pulley drive', 'belt and pulley', 'sprocket', 'roller chain'],
    about: `Bodies: a frame, two or more pulleys, or sprockets for a chain, each fixed on a shaft of its own, one belt or chain round them all, and a tensioner.
Frame: a plate or two parallel plates, 0.03 to 0.06 thick, or a closed box. It clears the belt and the rims all round, and one plate or cover comes off so that the belt can be put on.
Pulleys: discs 0.1 to 0.5 across, with a seat for the belt between two rims, or a groove for a round or V-shaped belt. The seat is 1.05 to 1.15 of the belt's width, at least 0.5 mm wider than the belt. Each rim is at least 1 mm thick and stands out past the belt's outer face by about the belt's thickness, so that the belt cannot run off.
Belt: 0.03 to 0.1 wide and 0.005 to 0.02 thick, at least 1 mm. A toothed belt has its teeth inside and runs on toothed pulleys, pitch * teeth / pi wide at the belt's middle line. Unless they ask for the teeth, make belt and seats smooth and keep the tooth counts as sizes.
Sprockets: flat toothed discs without rims, 0.55 of the pitch thick, the pitch being the way from one chain roller to the next. The teeth reach in between the chain's side plates and keep it on. The rollers lie on a circle pitch / sin(180 / teeth) across; the gaps between the teeth go down to 0.6 of the pitch less than that, the tips to 0.6 more. A hub beside the disc is narrower than 0.9 of the pitch less.
Shafts: all parallel, 0.03 to 0.08 across. The belt pulls them toward each other, so each is held at both ends, in bearings or bosses in two plates, or on one side in a long boss, at least 2 to 3 times as long as the shaft is wide, with its pulley close to it.
Places: all pulleys lie in one plane, the middles of their seats at the same height along the shafts, or the belt runs off. The shafts of two pulleys are at least the difference of their diameters apart, so that the belt goes at least a third of the way round the small one, and far enough that the rims clear each other.
Tensioner: a smooth roller on a pin, in the plane of the pulleys, that presses on the side of the belt that runs slack, just after the driving pulley. Its pin sits on a small plate with one or two slots, square to that side of the belt, for the screws that hold it, or on an arm that turns about a bolt and is held by a screw in a curved slot or pulled by a spring. Instead of it the motor's own plate can have slots, along the line between the two shafts.
Belt step: one extrude of one "belt" shape, as deep as the belt is wide, in a group of its own without a joint: it stays where it is while the pulleys turn. Its pulleys have the same middles and seat diameters as the real ones, a roller that presses from outside with "side":"outside".
Chain step: the same, 1.2 of the pitch deep, with "t" 0.9 of the pitch and each "d" the rollers' circle minus 0.9 of the pitch. Then in its group a "cut" with the same "belt" shape but "t" 0.8 of the pitch, 0.65 of the pitch deep and in the middle of the width: the channel in which the teeth run.
Joints: one hinge for each shaft, with all that is fixed on it as its group, about its own axis. All axes point the same way. The driving one goes from 0 to 360, the others get wide limits.
Ties: one from the driving to each driven pulley, ratio first diameter over second, both where the belt lies. With a toothed belt or a chain it is first teeth over second. It is plus for pulleys on the same side of the belt, as both turn the same way, and minus for one on the other side of it.
Moves: the driving shaft turns, and the belt takes all the others round with it, a smaller pulley faster and a larger one slower.`,
  },
  {
    name: 'Conveyor',
    words: ['conveyor', 'conveyor belt', 'belt conveyor', 'roller conveyor', 'transport belt'],
    about: `Bodies: a frame of two side frames, cross members and legs, a driven drum at one end, an idler drum at the other, one flat belt round both as a closed loop, a bed plate or carrying rollers under its upper run, and a motor or crank. A roller conveyor has only frame and rollers: see further down.
Places: below, the belt runs along X, all shafts lie along Y, and heights count from the middle of the drums. The driven drum is at the +X end, where the load leaves, so that it pulls the upper run tight. The middles of the drums are 0.84 apart, each 0.08 from the end of the side frames.
Side frames: two equal upright plates or channels, 1 long, 0.1 high and 0.015 to 0.02 thick, at least 3 mm, with their middle at the height of the drums. The belt's top then stands 0.01 above them, and wide loads pass over. Between them is the belt's width plus 0.04.
Cross members: two to four bars 0.03 across, square to the side frames and screwed to both, with their middle 0.02 below that of the drums. There they lie inside the loop and touch neither bed nor belt. One side frame comes off, so that the closed belt can be put on.
Drums: both 0.1 across and 0.02 longer than the belt is wide, so that 0.01, at least 2 mm, stays free to each side frame. Model them as plain cylinders. A real one is 1 to 2 percent wider in the middle, which keeps the belt from running off sideways; if they want that, "d" in the belt step is the widest place. The driven drum has a rough or rubber face, as only friction moves the belt.
Belt: 0.15 to 0.4 wide and 0.01 thick, at least 1 mm, smooth and without teeth. One extrude along Y of one "belt" shape, as deep as the belt is wide, in a group of its own without a joint: it stays where it is while the drums turn. In "around" stand the driven drum, the carrying rollers if any from there to the idler, and the idler, each with its real middle and diameter.
Bed: a flat smooth plate 0.015 thick, at least 2 mm, fixed to both side frames, its top 0.3 mm below the underside of the upper run, so that the belt slides on it and does not sag. It ends 0.06 from the middle of the driven drum and 0.08 from that of the idler, which needs room to be moved.
Carrying rollers: instead of the bed for heavy loads, 0.05 across and as long as the drums, 0.08 to 0.12 from one to the next, their tops level with those of the drums. The first and last are at least 0.1 from the middle of a drum. A long belt also has one or two under the lower run, which carry it from below.
Driven drum: fixed on a shaft 0.025 to 0.03 across that turns in a bearing in each side frame. The shaft goes on through one of them, 0.05 or more, to the motor or crank.
Idler: its shaft turns in two bearings too, each in a block 0.07 long and high. The block sits in a level slot in the side frame, 0.04 longer than itself, and a screw from the end of the frame pushes it away from the driven drum. That tightens the belt, and turning one screw more than the other keeps the belt in the middle. Model both blocks in the middle of their slots, as part of the fixed body and without a joint: they are only set once.
Bearings: bought ones, at most 0.05 across. Where the nearest size is wider, make drums, blocks and side frames larger. In a small printed one, plain holes 0.2 mm wider than the shaft do.
Drive: a motor on a bracket outside a side frame, its shaft in line with the driven drum's and joined to it by a coupling. Or a crank arm 0.1 to 0.15 long with a knob, fixed on the end of that shaft and clear of side frame, legs and ground all the way round.
Legs: two pairs, 0.2 to 0.4 high and 0.03 across, fixed to the outside of the side frames about 0.2 from each end, clear of the drive, with a bar across each pair at least 0.03 below the lower run, and feet. A small one for a table has short feet that keep the lower run at least 0.03 above it.
Joints: one hinge for each drum and carrying roller about its own middle, with all that is fixed on it as its group. All axes are "+Y", so that positive takes the upper run towards +X. The driven drum goes from 0 to 360, each other one from 0 to 360 times its ratio, and from minus that to 0 where the ratio is minus.
Ties: as in a belt drive, one from the driven drum to the idler and to each carrying roller, ratio driven drum's diameter over the other's, so 1 for equal drums. It is plus, as all inside the loop turn the same way, and minus for a roller that carries the lower run from below, "side":"outside" in the belt step.
Roller conveyor: no belt, drums, bed or motor. Between the same side frames lie equal rollers 0.04 to 0.06 across, 1.2 to 1.5 times that from one to the next, so that at least three are always under the shortest load. Their tops are all level, 0.01 above the side frames. Each turns with bearings or 0.2 mm of room on an axle of its own that stands fixed in both side frames. Each is a group with its own hinge about "+Y", -360 to 360, and no tie: each turns freely, only where a load rolls over it. The cross members lie below the rollers.
Moves: motor or crank turns the driven drum, and the belt takes the idler round with it the same way, at the ratio of their diameters. The upper run carries the load to the driven drum, and the lower run comes back empty. On a roller conveyor the load is pushed or rolls down a slight slope.`,
  },
  {
    name: 'Crank and piston',
    words: [
      'crank and piston', 'crank with piston', 'piston and crank', 'piston engine', 'crank slider', 'slider crank', 'crankshaft', 'crank shaft',
      'crank and slider', 'engine piston', 'steam engine', 'combustion engine',
      'cylinder engine', 'stroke engine', 'inline engine', 'in line engine', 'v twin', ...ENGINES,
      'car engine', 'toy car engine', 'model car engine', 'truck engine', 'motorcycle engine', 'motorbike engine',
      'petrol engine', 'gasoline engine', 'gas engine', 'diesel engine',
      'piston pump', 'pump with piston', 'pump with a piston',
    ],
    about: `Bodies: a fixed block with a cylinder, a crankshaft, a connecting rod and a piston with its wrist pin.
Block: holds the crankshaft in a round bearing at each end and has a round bore, open toward the shaft. The middle line of the bore crosses the shaft's axis at a right angle.
Crankshaft: one body. Two round journals on the axis turn in the bearings; between them one or two flat webs carry the crank pin, parallel to the axis and off it by the crank radius.
Rod: a flat bar with a round eye at each end, the big one around the crank pin, the small one around the wrist pin.
Piston: a short cylinder, a close sliding fit in the bore, hollow from below so that the rod can swing in it. The wrist pin goes across it, parallel to the crankshaft.
Sizes: the stroke is twice the crank radius. The rod, from pin to pin, is at least three times the crank radius; one that is not longer than the radius locks. The bore is at least the stroke plus the piston's height long. At the bottom the wrist pin is the rod's length minus the radius from the shaft's axis, and the piston must still clear the webs there. The space around the shaft clears the webs and the big eye all the way round.
Room for the rod: it leans to both sides, most at 90 degrees, by asin(r / L), with r the crank radius and L the rod's length, and must not touch the lower edge of the bore, the block below it or the piston's skirt. With the crank at angle a from the top, the lean is b = asin(r * sin(a) / L) and the wrist pin is y = r * cos(a) + L * cos(b) above the shaft's axis. At a height h above that axis the rod's middle line is (y - h) * tan(b) to the side and its edge W / (2 * cos(b)) further, W being the rod's width. Work out the sum for h at the lower edge of the bore and a = 60, 70 and 80, where it is largest: it must be at least 0.5 mm less than half the bore's width, taken at the rod's faces, sqrt(R * R - T * T / 4) for a bore of radius R and a rod T thick. In the skirt, s below the wrist pin, the sum is s * tan(b) + W / (2 * cos(b)), largest at a = 90, and must fit in its hollow the same way. If it does not fit, begin the bore higher, but not above the skirt's lower end at the bottom of the stroke, h = L - r - s, make the rod longer or narrower, or cut a slot through the block or the skirt in the plane the rod swings in. All of the block between the shaft's space and the bore stays as clear.
Model it with the crank pin at the top, in line with the bore, and the piston at its highest.
Joints: the crank turns about the shaft's axis, 0 to 360. The rod turns about the crank pin, "on" the crank. The piston slides along the bore. Rod and piston get wide limits.
Ties: one pin, groups rod and piston, at the wrist pin.
Moves: turning the crank carries the big eye round and the piston goes down and up once in each turn. Each further cylinder has its own rod, piston, joints and tie, and in line also its own crank pin on the same shaft: 180 degrees apart for 2 cylinders, 120 for 3, at 0, 180, 180 and 0 for 4, and at 0, 120, 240, 240, 120 and 0 for 6. In a V two rods, one from each row of bores, sit side by side on one shared pin, so a V8 has four pins, 90 degrees apart; the rows stand 60 to 90 degrees apart. A flywheel, a disc with a heavy rim outside the block, is fixed to the shaft and in its group. An older steam engine also has a piston rod that leaves the cylinder through its end cover, to a crosshead sliding in a guide of its own, where the connecting rod begins.`,
  },
  {
    name: 'Scotch yoke or quick return',
    words: ['scotch yoke', 'slotted yoke', 'quick return', 'slotted lever', 'shaper mechanism'],
    about: `Bodies: a base, a crank with a pin, and what the pin moves by a slot: a yoke, or a lever that pushes a ram. Build only the one they ask for: the Scotch yoke goes to and fro evenly, the quick return goes slowly one way and fast back.
Sizes for both: R is the crank radius, from the shaft's axis to the middle of the crank pin, D the pin's diameter, 0.03 to 0.06, W the wall around a slot, at least 0.8 * D, and G the gap around what moves, 0.3 to 0.5 mm. F = D / 2 + G + W is half the width of a bar with a slot in it. A slot is D + 2 * G wide.
Crank, in both: a disc of radius R + D on a shaft that turns in a bore in the base, with the pin standing on its face. Shaft, disc and pin are one group.
SCOTCH YOKE
Pieces: a base with two guides, the crank and the yoke.
Sizes: the stroke is 2 * R, with R at most about 0.14.
Yoke: a plate with a straight slot, square to the way it slides, and a stem on each side along that way, in line with the shaft's axis. The slot is at least 2 * R + D + 2 * G long, with its middle on the line of the stems; a shorter one locks the crank. The plate is F to each side of the slot's middle line and closed at both ends of the slot, W thick.
Guides: one on each side, a block on the base with a square hole, G larger all round than the square stem, so that the yoke cannot turn. Each begins R + F + 2 * G from the shaft's axis, where neither yoke nor disc reaches it, and is at least 1.5 times as long as the stem is wide, or the stem jams. Each stem ends at least R beyond the outer face of its guide, or it slips out.
Layers, along the shaft: base, G, disc, G, yoke with its stems. The pin ends level with the far face of the yoke. The guides stand beside the disc and reach past the yoke.
Model it in the middle of the stroke: the slot's middle line runs through the shaft's axis and the pin is in it at R to the side, at one end of the slot. With the shaft along Z and the stems along X, the pin is at [0, R].
Joints: the crank is driven, a hinge about the shaft's axis, 0 to 360. The yoke has a slide along its stems, which goes R to each side of 0; give it wide limits.
Ties: one pin, groups yoke and crank in that order, as the slot is in the first, at the crank pin, "along":"Y", the way of the slot.
QUICK RETURN
Pieces: a base with a pivot post and two guides, the crank, a slotted lever and a ram.
Sizes: C, from the shaft's axis to the lever's pivot, is 2 * R, up to 3 * R. The pivot has to lie outside the crank circle and clear of the disc: C is more than R + D plus the post's radius. L, from the pivot to the pin at the lever's far end, is at least C + R + 2 * F, so that this pin clears the slot. The lever swings by the angle A whose sine is R / C to each side, 30 degrees at C = 2 * R. The stroke is 2 * L * R / C. For a given stroke, R = stroke * C / (2 * L). R is about 0.09, C 0.18 and L 0.36.
Lever: a flat bar, 2 * F wide with round ends, with a hole at the pivot. Its slot runs along it, from C - R - D / 2 - G to C + R + D / 2 + G from the pivot; a shorter one locks the crank. A pin like the crank's stands on its far end, on the side of the ram.
Ram: a bar that slides square to the line from pivot to shaft, with a plate in its middle, F to each side, that has a slot for the lever's pin, square to the ram's way. This pin sinks by L * (1 - cos(A)) toward the pivot as the lever swings, so the slot reaches from D / 2 + G beyond its highest place to D / 2 + G below its lowest.
Guides: as for the yoke, one on each side, but each begins L * R / C + F + 2 * G from the middle, where neither lever nor plate reaches it, and the ram ends at least L * R / C beyond them.
Layers, along the shaft: base, G, disc, G, lever, G, ram. The crank pin ends level with the lever's far face, or it runs into the ram. The post has a shoulder that carries the lever at its height, and also ends at the lever's far face. The lever's own pin ends level with the ram's far face.
Model it with pivot, shaft, crank pin and the lever's pin on one straight line, in that order, and the ram in the middle of its stroke. With the shaft at the origin along Z and the ram along X, the pivot is at [0, -C], the crank pin at [0, R] and the lever's pin at [0, L - C].
Joints: the crank is driven, a hinge about the shaft's axis, 0 to 360. The lever has a hinge at its pivot, on the base and not "on" the crank, and the ram a slide along its way. Give both wide limits.
Ties: two pins, both "along":"Y". Groups lever and crank, at the crank pin. Groups ram and lever, at the lever's pin. The slot is always in the first group. These pins give the uneven movement by themselves, so send no "ratio" or "follows".
Moves: the crank goes round and its pin slides up and down the slot. The yoke goes to and fro once in each turn. The quick return's lever swings and pushes the ram. Its slow stroke takes 180 + 2 * A degrees of the crank, the fast one 180 - 2 * A, 240 against 120 at C = 2 * R; the slow one goes the way the crank pin moves where it is farthest from the pivot, so choose the crank's axis, "+Z" or "-Z", for that.`,
  },
  {
    name: 'Four-bar linkage',
    words: ['four bar linkage', '4 bar linkage', 'four bar mechanism', '4 bar mechanism', 'linkage', 'rocker linkage', 'crank rocker'],
    about: `Bodies: a fixed base, a crank, a coupler, a rocker and four pins. The base counts as the fourth bar: its length is the distance between its two pivots.
Bars: flat strips with round ends and a hole at each end, 0.03 to 0.06 thick.
Pins: all parallel. One holds the crank to the base, one the crank to the coupler, one the coupler to the rocker and one the rocker to the base. Each is fixed in one body and turns freely in the hole of the other, with a head or clip at the end.
Layers: bars that cross while they move lie side by side along the pins, not in one plane, with a small gap or washer between them. No pin or post reaches into the layer of a bar that sweeps over it.
Sizes, from pin to pin: for a crank that goes all the way round, the crank is the shortest, and the shortest and the longest bar together are no longer than the other two together. Keep them clearly shorter: when both sums are equal, all bars come into one line, where the linkage can flip over. When the sum is longer, no bar goes all the way round and the crank locks partway. Lengths that work: crank 30, base 100, coupler 90, rocker 70.
Model it in a pose where the coupler and the rocker are not in one line, with the pin between them exactly at its distance from both others.
Joints: the crank turns about its pivot on the base, 0 to 360. The coupler turns about its pin on the crank, "on" the crank. The rocker turns about its own pivot on the base. Coupler and rocker get wide limits.
Ties: one pin, groups coupler and rocker, at the pin that joins them.
Moves: the crank goes round, the rocker swings to and fro and the coupler does some of both. With opposite bars equally long, the coupler stays parallel to the base.`,
  },
  {
    name: 'Pantograph',
    words: [
      'pantograph', 'pantagraph', 'drawing copier', 'drawing enlarger', 'copying linkage', 'copying arm', 'copying mechanism', 'tracing arm', 'tracing linkage',
    ],
    about: `Bodies: a base or table clamp with the fixed pivot, two long bars, two short bars, a tracing pin, a pen holder, a foot, and pins with washers. All bars lie level above the paper.
Sizes: L is a long bar from end pin to end pin, and the sizes here are shares of it. S is the scale, how many times larger the copy is, from 1.5 to 3.
Bars: flat strips with round ends, 0.05 to 0.06 wide and 0.015 to 0.025 thick. Long bar 1 goes from the fixed pivot to the apex, long bar 2 from the apex to the pen. Short bar 1 is pinned to long bar 1 at L / S from the fixed pivot, short bar 2 to long bar 2 at L / S from the apex. The two short bars meet at the tracer, L / S along short bar 1 and L - L / S along short bar 2. So the short bars and the parts of the long bars between them and the apex form a parallelogram. Never guess these lengths: with any other the copy is distorted.
Line: fixed pivot, tracer and pen are always on one straight line, in this order. The scale is the distance from pivot to pen over the distance from pivot to tracer.
Example: L = 300 and S = 3 give L / S = 100. Short bar 1 is pinned 100 from the fixed pivot, short bar 2 100 from the apex, and the tracer is 100 along short bar 1 and 200 along short bar 2. With the pen 360 from the pivot the tracer is at 120, and 360 / 120 = 3. For a copy 3 times smaller, swap pen and tracer.
Model it in this pose, as (along, across) from the fixed pivot at (0, 0): apex (0.6 * L, 0.8 * L), pin of short bar 1 (0.6 * L / S, 0.8 * L / S), pin of short bar 2 (0.6 * L + 0.6 * L / S, 0.8 * L - 0.8 * L / S), tracer (1.2 * L / S, 0), pen (1.2 * L, 0).
Holes: for other scales each bar has a row of equal holes along its middle line, each marked with its scale. On both long bars and on short bar 1 they are at L / S, on short bar 2 at L - L / S from its pin. For L = 300 the scales 1.5, 2, 2.5 and 3 are at 200, 150, 120 and 100, and on short bar 2 at 100, 150, 180 and 200. Both short bars are thus 2 / 3 * L from their pin to the last hole. To change the scale, move all three pins of the short bars to the holes with the same mark.
Layers: two are enough. Long bar 1 and short bar 2 are in the lower one, long bar 2 and short bar 1 in the upper one, with a washer or a gap of 0.3 to 1 mm between them. Bars in the same layer are parallel and never meet.
Pins: all upright. Each is fixed in one bar and turns freely in the other, 0.2 mm wider all round, with a flat head above and below. The fixed pivot is a post on the base, up into long bar 1. The base stays below the bars and reaches no further than 0.1 from the pivot, so that the tracer clears it.
Down to the paper: the tracing pin is the pin of the two short bars, fixed in short bar 2, and ends in a blunt point. The pen holder is an upright tube with a clamp screw at the end of long bar 2. A smooth round foot under the apex, on long bar 1, keeps the bars level.
Joints: four hinges about "+Z". Long bar 1 turns about the fixed pivot on the base, -45 to 45. Long bar 2 turns about the apex, "on" long bar 1, -45 to 60. Short bar 1 turns about its pin "on" long bar 1, short bar 2 about its pin "on" long bar 2, both -180 to 180. Tracing pin and foot belong to the group of their bar, the pen holder to that of long bar 2.
Ties: one pin, groups short bar 1 and short bar 2, at the tracer. The other pins are the hinges.
Moves: it has two free movements, so two joints are driven, those of the two long bars, and the short bars follow. Together they take the tracer anywhere over the drawing, and the pen makes the same path S times as large, the same way up.`,
  },
  {
    name: 'Walking leg',
    words: [
      'walking robot', 'walking mechanism', 'walking machine', 'walking leg', 'robot leg', 'robotic leg', 'hexapod', 'quadruped robot', 'humanoid leg', 'biped leg', 'bipedal leg', ...LEGGED,
      'strandbeest', 'strand beest', 'strandbeast', 'strand beast', 'klann linkage', 'klann mechanism', 'jansen linkage', 'jansen s linkage', 'jansen mechanism',
    ],
    yields: ['Stewart platform'],
    apart: / (?:walk(?:s|ing)?|leg|strand ?bea?st|klann|jansen) /,
    // The pins are the example leg of US patent 6,260,862 (Klann), its two poses divided by the crank's 0.268.
    about: `Bodies: a robot dog, robot spider, hexapod, humanoid or other robot on legs has a body and jointed legs with a motor in each joint, as in the last four paragraphs, and not the crank linkage. The linkage is for a strandbeest, for a walking toy or machine driven by one crank or motor, or when they ask for it. It has a frame, one crankshaft and, for each leg, four flat bars: a connecting rod, a lower rocker, an upper rocker and the leg itself. This is the Klann linkage. The Jansen linkage of a strandbeest does the same with more bars; use these proportions unless they ask for that one.
Bars: the rod has three holes, crank pin, elbow and knee. The lower rocker joins its frame pin to the elbow, the upper rocker its frame pin to the hip. The leg is one stiff bar, bent at the knee, from the hip over the knee to the foot.
Sizes: fractions of the crank, from the shaft's axis to the crank pin, as (along, up) from that axis, for a leg on the minus side. Never guess or round them further: other lengths lock or drag the foot. The whole leg is about 6.5 cranks high.
Fixed to the frame: shaft (0, 0), lower rocker (-2.2, -0.66), upper rocker (-0.87, 2.3).
Pose A: crank pin (-1, 0), elbow (-3.2, 0), knee (-5.1, 0.43), hip (-2.74, 2.8), foot (-5.97, -2.8).
Pose B, half a turn on: crank pin (1, 0), elbow (-1.2, 0), knee (-3.1, 0.43), hip (-2.24, 3.66), foot (-2.24, -2.8).
Model each leg exactly in pose A or B, whichever has its crank pin where the shaft has it. For a leg on the plus side change the sign of every "along", also of the frame pins and the crank pin.
Layers: all pins are parallel to the shaft. Bars that cross lie side by side along the pins with a small gap. The rod sweeps across the shaft's axis, so the shaft stops at the web of the crank there, and a further crank goes on from the other end of the pin.
Joints: the shaft with all its cranks is one group and turns about its axis, 0 to 360. Each rod turns about its crank pin, "on" the shaft. Each leg turns about its knee, "on" its rod. The rockers turn about their frame pins. All but the shaft get -360 to 360.
Ties: two pins for each leg. Groups rod and lower rocker, at the elbow. Groups leg and upper rocker, at the hip.
Moves: while the crank pin passes above the shaft, the foot goes along the ground in a nearly flat line 3.7 long, within 0.2; while it passes below, the foot is lifted by up to 1.9 and brought back.
Several legs: spread the cranks evenly round the shaft, two of them half a turn apart, one leg in pose A and one in pose B, so that one foot lands as the other lifts. Two legs on one crank pin, one on each side of the shaft, step at the same time: one is then in pose A and the other in pose B. Eight legs stand firmly: at each end of the shaft two cranks half a turn apart, each with a leg on both sides. With four, each has its own crank, front left and back right step together and the other two half a turn later; only two feet are down then, so make them wide.
Motor in each joint: a robot dog, robot spider or humanoid gets this kind. It has no crank, linkage or ties. Each leg is a chain of hinges, each "on" the piece before it and the first on the body, with a motor at each. Thigh and shin are about equally long. All legs are alike, left and right mirrored, and all feet stand on one level.
Spider or hexapod: six legs unless they say otherwise, eight for a spider with as many as a real one. Three hinges for each leg: a hip block turns on the body about an upright axis, 45 each way, the thigh lifts on that block about a level axis, 45 each way, and the shin bends at the knee about an axis parallel to that, 0 to 120. Model the thigh level, pointing away from the body, and the shin straight down. With four legs the hips sit at the corners of the body, each leg pointing out diagonally. With six or eight, three or four hips are spread evenly along each side, the legs fanned out: with six the middle one points straight out and the others 45 degrees to the front and back, with eight they point 20 and 60 degrees to the front and back, and the hips turn only 15 each way. Six legs step three at a time, front and back of one side with the middle one of the other; eight step four at a time, first and third of one side with second and fourth of the other; four step one at a time.
Robot dog: four legs under a long body, one hip near each corner, front and back hips at least 2.2 thighs apart. Three hinges for each leg: a hip block tips sideways on the body about a level axis along the body, 30 each way, the thigh swings beside the body about a level axis across it, 45 each way, and the shin bends at the knee about an axis parallel to that. Model all four legs with the thigh sloping 45 degrees down to the back and the shin 45 degrees down to the front, so that the foot is right below the hip. From there the knee straightens by up to 80 and folds by up to 50. Thigh and shin lie outside the body's sides, clear of them. Front left and back right step together, then the other two.
Humanoid or biped: two legs side by side under the hips, modelled straight down, far enough apart that the feet clear each other. At least four hinges for each leg: a hip block tips sideways about a level axis from front to back, 20 each way, the thigh swings on it about a level axis across the body, 90 forward and 30 back, the shin folds back at the knee, 0 to 120, and the foot tips at the ankle, 30 each way, both about axes parallel to the thigh's. The foot is a flat sole, longer to the front than to the back of the ankle. One leg steps at a time, with the body's weight over the other foot.`,
  },
  {
    name: 'Stewart platform',
    words: [
      // Speech comes in as "Stuart" or "steward", too.
      ...['stewart', 'stuart', 'steward', 'gough', 'stewart gough', 'gough stewart', 'hexapod', 'hexapod motion', 'motion'].map((kind) => `${kind} platform`),
      ...['six', '6'].flatMap((n) => [`${n} axis platform`, `${n} dof platform`, `platform on ${n} legs`, `platform with ${n} legs`]), '6dof platform', 'hexapod stage', 'hexapod positioner',
    ],
    // The telescoping kind is built in test/machine-check.test.js, the servo kind is moved in test/mechanisms.test.js.
    about: `Bodies: a base, a platform and six legs between them. In the telescoping kind each leg is a tube and a rod that slides in it, two bodies. In the servo kind each leg is a horn on a servo of the base and a rod of fixed length, two bodies too.
Sizes: B is the radius of the circle of the lower balls, 0.45 of the base's width, P that of the upper balls, 0.7 * B, and H the height between the two circles in the middle pose, 1.1 * B. D is the width of a ball, 0.12 * B. Base and platform are round plates, B + D and P + D in radius and 0.08 * B thick.
Places: the balls sit in close pairs, three pairs below and three above, the upper ones turned by 60 degrees. Seen from above the legs go from the lower angle to the upper one: 12 to 48, 108 to 72, 132 to 168, 228 to 192, 252 to 288 and 348 to 312 degrees. So the two legs of a lower pair lean apart, to two different upper pairs. A ball is at [r * cos(angle), r * sin(angle), z]. Legs straight up, or pairs right above each other, hold nothing against a turn.
Model it in the middle pose, platform level and all legs equally long, c = sqrt(B^2 + P^2 - 2 * B * P * cos(36) + H^2) from ball to ball: only from there can it go both ways.
Balls: one at each end of a leg, a "sphere" of D, in a round cup 1.5 * D across on the plate, which reaches 0.15 * D past the middle of the ball. Cut the seat with a sphere of D + 0.4 mm. The plates' faces are D away from the middles of the balls.
Telescoping leg, measured from the lower ball: a neck of 0.5 * D to 1.3 * D, the tube D across from 1.2 * D to 0.65 * c, its bore 0.5 * D + 0.4 mm wide from 0.17 * c out of the open end, and the rod 0.5 * D across from 0.35 * c to the upper ball. It can go 0.17 * c in and out. Draw neck, tube, bore and rod as "tube" steps without "wall", with a path of two points on the line between the balls.
Servo leg: the horn is h = 0.25 * B long and level in the middle pose, with the lower ball at its tip. Its shaft points straight out from the middle of the base, axis ["cos(a)","sin(a)",0] with a the angle of that ball, and lies h beside the ball, square to that axis, on the side away from the other leg of the pair. The servo sits behind the horn, further in. The rod goes from ball to ball, c long.
Joints of the platform: four, one after the other, each "on" the one before: slide "+Z" for the lift, hinge "+Z" for the turn, hinge "+X" and hinge "+Y" for the tilts. The first three are on helper groups without steps, the last on the platform itself. The hinges go through the middle of the upper circle. Limits: lift 0.1 * B, turn 15 degrees and tilts 12 degrees, each way.
Joints of a leg: it hangs from the platform. Helper group swing_1 "on" the platform, hinge "+X" through the upper ball, then hinge "+Y" through the same point "on" swing_1. In the servo kind that one is on the rod itself, rod_1, and the horn has its own hinge about its shaft, -60 to 60. In the telescoping kind it is on a second helper group, leg_1: the rod is "fixed" "on" leg_1, and the tube slides "on" leg_1 too, not on the rod, along [lower ball - upper ball], from -0.17 * c to 0.17 * c, its real ends. The hinges of swing, leg and rod get -360 to 360.
Ties: one pin for each leg, at its lower ball: groups rod_1 and horn_1, or tube_1 and base. So the base is a group with a name, without a joint. Never put a pin at the upper ball: the app then takes the lift and the tilts for something that the legs move, and they cannot be moved by hand. No second tie on a leg either, or it locks.
Drive: a real one moves all six ways, and its motors are in the six legs. In the app the four ways of the platform are moved and the legs follow, so those ways get no motor of their own. The two shifts sideways are left out, as the app mixes them with the tilts and these then stop halfway. Say so: it shows lift, turn and both tilts.
Moves: the platform lifts, turns and tilts two ways about its middle, and all six legs swing and get longer or shorter, or their horns turn, and stay on both ends. In the servo kind a tilt also lifts it a little. Far out in several ways at once it stops where a leg is at its end.`,
  },
  {
    name: 'Cam and follower',
    words: ['cam and follower', 'cam follower', 'camshaft', 'cam shaft'],
    about: `Bodies: a frame, a camshaft with one or more cams, a follower for each cam and often a return spring.
Frame: a round bearing at each end of the shaft, and above each cam a straight guide, a hole or sleeve that the follower's stem fits closely.
Cam: a thick disc fixed to the shaft, so both are one group. Make it with a "cam" step that names the tie below: its outline is worked out from the table of that tie, so never draw it yourself, also not as a round disc set off its centre.
Follower: a straight stem with a small roller at its end that rests on the cam's edge, in one group. Its line crosses the shaft's axis at a right angle. Only the roller meets the cam: the stem is narrower than the roller, or holds it in a fork that is wider than the cam is thick.
Spring: a coil around the stem, between the guide and a collar, pressing the follower onto the cam.
Sizes: the lift is the largest height in the table minus the smallest. "d" of the cam is its smallest diameter, wider than the shaft, and "roller" is the diameter of the follower's roller. The cam reaches d/2 + lift from the shaft's axis, and the space around the shaft clears that all the way round. The guide is at least twice as long as the stem is wide, or the stem jams, and the roller stays clear of the guide at full lift.
Model it with the cam at 0 and the follower at its lowest place, on the side of the shaft that its slide points to: the middle of the roller is d/2 + roller/2 from the shaft's axis.
Joints: the cam turns about the shaft's axis, 0 to 360. The follower has its own slide along its stem, pointing away from the shaft, from 0 to the lift.
Ties: one for each follower, with "follows", from the cam's hinge to the follower's slide: [[0,0],[120,lift],[180,lift],[300,0],[360,0]] rises, rests at the top, comes down and rests at the bottom. The first number is the cam's angle and the second the follower's height there. The table goes on for a full turn and ends at the height it starts from. Spread a high lift over more degrees, or the cam gets larger.
Motion: none to send. Turning the cam takes the follower along by the tie.
Moves: the cam turns with its shaft, and the follower slides up as the nose comes round and down again after it, without turning.`,
  },
  {
    name: 'Automaton or moving figure',
    words: [
      'automaton', 'automata', 'crank toy', 'cranked toy', 'hand crank toy', 'hand cranked toy', 'toy with a crank', 'moving figure', 'figure that moves', 'figure on a crank',
      'waving figure', 'figure that waves', 'waves its arm', 'waves his arm', 'waves her arm', 'waves its hand', 'waves his hand', 'waves her hand',
      'flapping bird', 'flapping wing', 'flaps its wing', 'flap its wing', 'wings that flap', 'wings flap',
    ],
    about: `Bodies: a box open at the front or a frame, one shaft with a hand crank, a cam, crank pin or gear on it for each movement, a rod up from each, and the figure on top.
Frame: a base, two upright walls and a top, 4 to 5 mm thick. The shaft goes through both walls in holes 0.4 mm wider, with a collar inside each wall, 0.5 mm off it. Everything on the shaft clears base, walls and top by 2 mm all the way round.
Shaft: 8 mm across, with all cams, crank pins, webs, collars and the handle in one group. The arm of the handle is outside, 1 mm off the wall, with a knob at its end. Arm and knob stay shorter than the shaft is high, or they hit the table.
Which way: what a crank pin or eccentric swings turns about an axis parallel to the shaft. Wings that flap or arms that wave at the sides need the shaft from front to back, along Y; a head that nods to the front needs it from side to side, along X.
Gaps: 0.3 to 0.4 mm round shafts, pins and rods, 0.4 mm between pieces side by side on one pin, and 1 mm on each side of a rod in a slot. Pins are 4 mm across, or 3 for a hinge, and rods 4 mm thick with an eye 8 mm across round each pin.
UP AND DOWN: a cam with a follower. The cam is a "cam" step, d 20, h 8, roller 8, a lift of 5 to 15 mm. The rod has the roller at its foot and slides through a guide in the top. Make the rod square, 6 mm, in a square hole, as a round one lets the figure turn. The guide is at least 12 mm long, a boss on the top if needed. Its slide points up, from 0 to the lift, with one tie with "follows" from the crank: [[0,0],[120,lift],[180,lift],[300,0],[360,0]]. The figure's weight brings it down.
WINGS OR ARMS: a crank pin between two webs on the shaft, R = 6 to 12 mm off its axis, with one rod for each wing side by side on that pin. The webs are discs of radius R + 5, 0.4 mm beside the rods.
Each wing has its hinge at a = 13 mm from the middle, 5 mm outside a body 16 mm wide, on a pin along the shaft's way between two ears of the body, in front of and behind the wing. The rod's upper pin is in the wing itself, only e = 2 * R out from the hinge: the wing then swings 30 degrees up and about 30 down. A pin closer to the hinge locks; e = 3 * R gives 20 each way.
The hinges are 9 * R above the shaft, at the height of the body's underside, so that the rods never reach the body. In the wing is a slot round the pin, 0.5 * e but at least 8 mm to each side of it and 1 mm wider than both rods, with the pin across it.
The top has one long slot for both rods, from -(a + e + 4) to a + e + 4 across. The body stands on two posts, in front of and behind this slot, clear of the wings.
Model it with the crank pin at the top and both wings up by 30 degrees, each step of a wing with the same "rot" about its hinge. The upper pins are then at a + e * cos(30) to the side and e * sin(30) above the hinges, and each rod is drawn straight from the crank pin to its own.
Joints: the crank 0 to 360. Each rod has a hinge about the crank pin, "on" the crank, and each wing a hinge on the body, all with wide limits, -720 to 720. Ties: one pin for each wing, groups rod and wing, at the upper pin. No "ratio" and no "follows".
One waving arm is the same with one rod, the shoulder as the hinge.
NODDING: an eccentric, a round disc on the shaft with its middle E = 3 to 4 mm off the axis, 2 * E + 4 mm wider than the shaft. A rod with a ring round the disc, 0.6 mm wider inside and 4 mm thick, goes up through a slot in the top to a pin in the head, 4 * E beside the hinge at the neck. Model it with the disc's middle straight above the shaft and the head level: it nods 30 degrees down and comes back. The rod's hinge is at the disc's middle, "on" the crank, and one pin ties rod and head; both hinges get -720 to 720.
TURNING: two bevel gears, "gear" steps with "partner", 16 teeth each, module 1.5, h 4. One is on the shaft, the other at the foot of an upright round rod that turns in the top, with a collar 0.4 mm above and one below it. With the shaft along Y, axis lines crossing at [0,0,s]: the first has "axis":"+Y" at [0,-module*teeth2/2,s] and no "turn", the second "axis":"-Z" at [0,0,s + module*teeth1/2] and "turn":"180/teeth2". The rod ends above the shaft. Hinges about "+Y" and "-Z", the second with wide limits, tie ratio -teeth1/teeth2. More teeth on the second turn the figure slower.
Figure: fastened to its rod, so in the rod's group: a square peg, or a round one with a flat, 8 to 10 mm into a hole 0.2 mm wider, glued. A piece that stands still is on a post of the top instead.
Timing: every movement hangs on the one crank, so each comes once in a turn. To let one come later by p degrees, put its crank pin or eccentric p degrees further back round the shaft, and draw its rod and figure as they stand there. For a cam, let its table rest first: [[0,0],[p,0],[p + 120,lift],[360,0]]. Every table begins at 0 with 0, so for one that goes down while the other goes up, model it at its top with a slide from -lift to 0 and [[0,0],[180,-lift],[360,0]]. Cams and pins sit side by side along the shaft, 2 mm apart.
Moves: turning the handle once takes every movement through its whole way and back to where it began.`,
  },
  {
    name: 'Universal joint',
    words: ['universal joint', 'u joint', 'universal coupling', 'cardan joint', 'cardan shaft', 'cardan'],
    about: `Bodies: two shafts, each with a forked yoke fixed on its end, a cross between them, and a frame with a bearing for each shaft.
Centre: the middle lines of both shafts and both axes of the cross all meet in one point. Put it at the origin and measure everything from there. The bend is the angle between the shafts, 20 to 30 degrees at most here.
Cross: one body, two round bars of equal length that cross at a right angle, so it has four round ends, each 0.2 to 0.25 of the yoke's width across.
Yokes: a round hub on the shaft and two flat arms that reach just past the centre, one on each side of it, with round ends and a hole through both for two opposite ends of the cross. Each arm is 0.3 to 0.4 of the yoke's width wide and 0.15 thick. The floor between the arms is 0.55 of the yoke's width from the centre, so that the other yoke's arms clear it when the joint is bent.
Places: the second yoke is turned a quarter turn against the first, so each holds its own pair of ends. With the first shaft along X and the second rising from it by the bend in the XZ plane, the first yoke's arms are above and below the centre and hold the ends of the cross along Z; the second yoke's arms are at the two sides and hold the ends along Y. The Y ends are square to both shafts, so the cross is modelled straight and only the second yoke with its shaft is slanted.
Held: each shaft turns in a bearing of the frame, in line with it and behind its yoke. Without the second bearing nothing keeps the bend.
Joints: all three hinges go through the centre. The first yoke turns about "+X", 0 to 360. The cross turns about "+Z", "on" the first yoke. The second yoke turns about its own shaft, axis ["cos(bend)",0,"sin(bend)"], and is not "on" the cross or the first yoke. Cross and second yoke get wide limits, -720 to 720.
Ties: one pin, groups cross and second yoke, at the middle of one Y end of the cross, not at the centre, where it would hold nothing. No "ratio" between the shafts: they do not turn evenly.
Moves: one full turn of the first shaft gives one full turn of the second, the same way round. In between the second runs up to 2 degrees ahead or behind at a bend of 20, 3 at 25 and 4 at 30, and the cross rocks in the first yoke by the bend to each side.`,
  },
  {
    name: 'Gyroscope, gimbal rings or joystick',
    words: [
      'gyroscope', 'gyro', 'gimbal ring', 'nested ring', 'concentric ring', 'rings inside each other', 'rings that turn inside each other', 'ring in a ring',
      ...['joy', 'thumb', 'analog', 'analogue'].flatMap((kind) => [`${kind}stick`, `${kind} stick`]), 'joystick gimbal',
    ],
    about: `Bodies: a gyroscope is a wheel fixed on an axle, an inner ring, an outer ring and a stand. A joystick is a stick with a dome fixed on it, one ring, and a housing with two posts and a cover. Make only the one they ask for.
Centre: all axes meet in one point, the middle of the wheel or of the joystick's ring. Measure everything from there. Each axis is square to the one before. Two axes in one line give two pieces the same turn, and one way to turn is lost.
Room: a ring must clear the corners of what turns inside it, not only its width. For a round wheel or ring the furthest corner is at sqrt(r^2 + (h/2)^2) from the centre, with r its outer radius and h its size along its own middle line; for a square frame it is half the diagonal through the whole frame. The next ring's inner radius is that plus 1 mm. Work outward from the wheel, one ring after the other, with params, so all follow when one changes. Nothing but bosses and pins stands in that gap.
Gyroscope: D is the wheel's width across. Wheel 0.15 to 0.2 * D thick, heavy at the rim. Each ring 0.1 * D from inside to outside, at least 4 mm, and 0.13 * D high. Axle and pins 0.05 * D across, at least 3 mm.
Places: model the axes along Z, X and Y. The axle stands along Z. The inner ring is upright in the XZ plane and holds the axle at its top and bottom. The outer ring lies flat in the XY plane and holds the inner ring by two pins along X. The stand has two posts on a base and holds the outer ring by two pins along Y. The posts' inner faces and the base are 1 mm beyond the outer ring's furthest corner too, so the centre is high enough for the ring to pass over the base.
Pins: two short pins, one on each side, never one long bar, which would run through what turns inside. A pin is fixed in the outer of its two pieces and turns in a hole of the inner one, 0.2 mm wider all round. It ends 0.5 mm short of that piece's inner face. The axle is fixed in the wheel and turns in two such holes of the inner ring, its ends level with the ring's outside.
Bosses: a round boss, twice the pin across, stands on the inside of the outer piece round each pin and ends 0.3 mm before the ring inside, so that ring stays in the middle. The wheel has a hub on both sides for this, which ends 0.3 mm before the inner ring, measured at the hub's rim as the ring curves toward it.
Put together: from the inside out. A closed ring does not go over pins that already stand out, so the holes go right through the outer piece: hold the smaller ring in the larger one, then push each pin in from outside until it is level, tight or glued in the outer piece. The axle is pushed through ring, wheel and ring in the same way.
Joystick ring: it lies flat round the stick, with its two pins along X in the posts, which stand on the floor. The stick's own pin is along Y, fixed right through the stick's hub, and its two ends turn in the ring. The ring's inner radius is at least s / cos(25) + h/2 * tan(25) + 1, with s the stick's radius and h the ring's height. The stick ends just below the ring.
Limits: 25 degrees each way on both axes. Both at once lean the stick acos(cos(25)^2) = 35 degrees, so all room is worked out for 35.
Dome: a hollow half sphere round the centre, fixed on the stick, that closes the opening from below at every lean. Its inner radius is (q + 1) / cos(35), with q the distance from the upright middle line to the furthest corner of a post; S is its outer radius, with a wall of 2 mm. It turns round its own centre, so its gap never changes. A flat plate fixed on the stick would dig into the cover on one side and gape on the other.
Cover: its underside is 0.7 * S above the centre and its top T. The round opening has radius T * tan(35) + s / cos(35) + 1, and its lower edge is at least 0.5 mm outside the dome: sqrt(opening^2 + underside^2) >= S + 0.5. Raise the cover a little when it is not. The floor is 0.65 * S below the centre and the walls are 1 mm outside S.
Knob: radius k, its underside K above the centre, with K * cos(35) - k * sin(35) at least T + 1, so its rim clears the cover. Put on last: first the ring between the posts, then the stick, the dome down over it, the cover, the knob.
Joints: a gyroscope has three hinges through the centre, each -360 to 360: the outer ring about "+Y", on the fixed stand; the inner ring about "+X", "on" the outer ring; the wheel about "+Z", "on" the inner ring. A joystick has two, each -25 to 25: the ring about "+X", on the fixed housing; the stick with dome, pin and knob about "+Y", "on" the ring. Each pin and boss is in the group of the piece it is fixed in. More rings go on in the same way, each axis square to the last.
Ties: none. Each ring turns by itself.
Moves: the outer ring takes the inner ring and the wheel along, the inner ring takes the wheel along, and the wheel spins alone. The joystick's ring tips one way and takes the stick along; the stick tips the other way in the ring.`,
  },
  {
    name: 'Ratchet',
    words: ['ratchet', 'ratchet wheel', 'ratchet gear', 'ratchet and pawl', 'pawl', 'pawl and ratchet'],
    about: `Bodies: a frame, a wheel with slanted teeth on its shaft, a pawl on its own pin, and a small spring.
Teeth: 12 to 24, all leaning the same way, as on a saw, 0.1 to 0.15 of the wheel's radius deep. Each has one steep face, nearly in line with the wheel's centre, and one long back that slopes down to the foot of the next steep face, at 15 to 25 degrees to the rim. The tip overhangs the foot of its own steep face by 1 to 1.5 degrees round the wheel, so that the pawl is drawn in. Never use a "gear" step: its teeth are the same on both sides.
Which way: the wheel turns freely with the long backs going under the pawl, each lifting it until it drops behind the next tip. The other way a steep face runs into the pawl's tip and stops.
Pawl: a short bar in the plane of the wheel, 0.6 to 1 of the wheel's radius from pin to tip, with a wedge-shaped tip that fills the bottom of a tooth and lies against its steep face. Its underside clears the tips of the teeth between.
Pin: fixed in the frame, parallel to the wheel's shaft and outside the wheel. The steep face pushes the pawl straight toward its pin, so the pin lies on the side that this face looks to. From the pawl's tip, go along the line square to the wheel's radius there, then 15 to 25 degrees outward from it. The load then passes between the pin and the wheel's centre and pushes the tip deeper in. With the pin on the wheel's side of that line the load throws the pawl out.
Spring: a small coil between the pawl's outer side and a post on the frame, or round the pin, that presses the tip into the wheel. It only has to move the pawl; the load goes through the pin.
Example: wheel axis "+Z" through the origin, seen from +Z, free way counterclockwise. The pawl's tip rests at the top of the wheel, at [0, r], r being the radius at the foot of the teeth, and its pin is to the right, at [L * cos(20), r + L * sin(20)] with L from pin to tip. The steep faces look clockwise: going clockwise from a tip the outline drops at once and then rises slowly to the next tip.
Joints: the app has no one-way joint, and nothing in the model blocks the wheel. So its hinge gets limits for the free way only, with the axis chosen so that the free way is positive: 0 to 360. Say so: it cannot go back past where it started, but what it has turned it can be turned back. The pawl has its own hinge about its pin, "on" nothing that turns, with the axis chosen so that lifting is positive, "-Z" in the example, and limits of -20 to 40.
Ties: one from wheel to pawl with "follows", one tooth long, which then repeats: [[0,0],["0.9*360/teeth",lift],["360/teeth",0]]. The lift is the angle that brings the pawl's tip from the foot of a tooth to the height of the tips, 6 to 15 degrees.
Moves: the wheel turns the free way, and the pawl rises and drops once for each tooth.`,
  },
  {
    name: 'Click stop',
    words: [
      'click stop', 'click position', 'detent', 'ball catch', 'ball plunger', 'spring plunger', 'index plunger', 'indexing plunger', 'index pin', 'indexing pin', 'index knob', 'indexing knob',
      'clicks into place', 'that clicks into place',
    ],
    yields: ['Ballpoint pen', 'Ratchet', 'Geneva drive', 'Box with a snap-on lid'],
    apart: / (?:detent|plunger|ball catch|click stop|index(?:ing)? (?:pin|knob))/,
    // The dimples and the table are tried against each other in test/mechanisms.test.js.
    about: `Bodies: a base, the moving piece (a knob, lever, arm or slide) with one dimple for each position, a ball that drops into them, a spring behind the ball and a set screw behind the spring.
Moving piece: it turns on a shaft or bolt in the base, or slides in a guide, with a flat face that passes the base with a gap of 0.2 to 0.4 mm and is held there by a head, washer or clip, or the ball pushes it away instead of clicking.
Ball: D across, 0.1 to 0.2 of the knob's width, a steel ball of 3, 4, 5 or 6 mm, and at least 4 mm where the dimples are printed. A pin with a round nose does the same.
Which piece carries it: the base as a rule, with the dimples in the moving piece, so that spring and screw stay in reach. On a long lever or arm over a fixed plate the arm carries ball, spring and screw, and the dimples are in the plate.
Dimples: h deep, 0.1 to 0.2 of D, 0.15 as a rule, and at least 0.6 mm when printed. Then their sides slant and the ball can be pushed out by hand: at R that takes about 0.75 times the force of the spring at 0.1, once at 0.15 and 1.3 times at 0.2. Beyond 0.25 it jams. Cut each with a "sphere" step, "op":"cut", around the middle of the ball as it lies in the dimple, D/2 - h outside the face, and 0.2 to 0.3 mm wider than D.
Places: the middles of the dimples lie on a circle of radius R round the axis, 0.3 to 0.42 of the knob's width. For n positions all the way round the step is s = 360/n degrees. For n positions over a sweep of W degrees, both ends counted, it is s = W/(n - 1): three over 90 degrees are 45 apart. On a slide s is in mm, along a straight row.
Room: the ball climbs out over a = 57.3 * sqrt(h * (D - h)) / R degrees, on a slide a = sqrt(h * (D - h)) mm. Keep a below 0.4 * s, with a larger R or a smaller ball, or the dimples run into each other.
Which way: the first dimple is at the ball with the joint at 0. Dimples in the moving piece follow each other against its positive way, at 0, -s, -2*s and so on from the ball, as each has to come to the ball. Dimples in the fixed piece go the positive way, at 0, s, 2*s.
Hole: straight behind the ball, square to the face, 0.2 to 0.3 mm wider than D and 3 to 4 times D deep, with at least 2 mm of wall around it. It is open to the dimples, and the set screw closes its other end, so that turning the screw sets how hard it clicks. 3.3 mm for a ball of 3 mm is also the tapping drill for M4, and 4.2 for one of 4 mm that for M5. Without a screw it is a blind hole with 1.5 to 2 mm of floor.
Spring: a "spring" step, 0.8 to 0.9 of D across, wire 0.1 of D, 1.5 to 2.5 times D long, from the screw to the ball. It can still be pressed together by more than h.
Printed instead of ball and spring: a tongue of the same piece, cut free on three sides, 1.2 to 2 mm thick, at least 12 times as long as thick, with a round nose at its free end for the ball. Behind it is room for it to bend by h + 0.5 mm. It is printed lying flat, so that the layers run along it.
Click or lock: slanted sides give a click that a harder push gets past. For a firm lock use a pin with straight sides, 5 to 10 mm across, in holes 0.2 mm wider and 0.5 to 1 times its width deep, with the spring behind a collar and a pull knob on its outer end. It comes out only when the knob is pulled.
Ends: with less than a full turn, a stop at each end, such as a pin on the base in a curved slot of the moving piece.
Joints: the moving piece has one hinge about its shaft, or one slide, modelled in its first position at 0, with limits from 0 to (n - 1) * s, or 0 to 360 when it goes all the way round. The app does not hold a joint at its clicks or behind a lock pin: say so. A lock pin is a group of its own with a slide away from the holes, from 0 to its depth in them + 1 mm, and no tie.
Ties: none are needed, and then ball and spring are in the group of the piece that carries them. When the ball is to be seen moving, it is a group of its own with a slide straight away from the dimples, from 0 to h, "on" the piece that carries it if that one moves, and one tie from the moving piece to the ball with "follows", one step long, which then repeats: [[0,0],["a/4","0.48*h"],["a/2","0.78*h"],["a","h"],["s-a","h"],["s-a/2","0.78*h"],["s-a/4","0.48*h"],["s",0]], with a, h and s written out as numbers or as expressions of the sizes. The spring stays as it is drawn. A tongue gets a hinge at its root in place of the slide, with 57.3 * h / its length in place of h.
Moves: the moving piece turns or slides from position to position. The ball lies in a dimple at each, is pushed back into its hole by h on the way, and drops into the next.`,
  },
  {
    name: 'Push button or switch',
    words: [
      'push button', 'pushbutton', 'arcade button', 'momentary button', 'latching button', 'push push button', 'sprung button', 'spring loaded button', 'button that stays down', 'push switch', 'latching switch',
      'toggle switch', 'flip switch', 'lever switch', 'light switch', 'wall switch', 'rocker switch', 'rocker button', 'keyboard switch', 'key switch', 'keyswitch',
    ],
    yields: ['Ballpoint pen'],
    apart: / (?:arcade button|(?:toggle|flip|lever|light|wall|rocker|keyboard|key) ?switch)/,
    // All three are built from these sizes and moved in test/mechanisms.test.js.
    about: `Bodies: a hollow housing and one moving piece, a button or a lever, with a coil spring between them. Never a solid cap on a box.
PUSH BUTTON, also an arcade button or a keyboard switch. D is the width of the cap, 12 to 18 mm on a keyboard and 24 to 60 in an arcade. T is how far it goes down, 0.12 to 0.25 of D. The top of the housing is at z = 0.
Button: cap, stem and collar are one group. The cap is D across and 0.3*D high, its underside T + 0.2 mm above the housing. The stem is S = 0.5*D wide, square so that it cannot turn, and runs from the cap down to the underside of the collar. The collar is a disc 0.8*D across and 0.1*D thick, its top 0.2 mm under the guide: it keeps the button from falling out.
Housing: 1.2*D wide. Its top is the guide, G = 0.4*D thick, with a square hole S + 0.4 mm wide for the stem. Under it is a round chamber 0.8*D + 1 mm across, from z = -G down to the floor, which is L below the underside of the collar and 0.1*D thick. The floor is a lid that is screwed or glued on, as button and spring go in from below; draw it as one with the housing.
Spring: between the floor and the underside of the collar, L = 0.4*D + T long with the button up, 0.5*D across, of 0.05*D wire with 5 turns. A peg on the floor inside it, 0.3*D across and 0.2*D high, keeps it in place. It is a "spring" step without "group" and with "to" the button, so that it gets shorter as the button goes down.
Stop: after T the cap's underside is 0.2 mm from the housing, which stops it before the turns of the spring touch.
Joint: the button has one slide along "-Z", from 0 to T, modelled up at 0.
BUTTON THAT STAYS DOWN until it is pressed again: the same with T at least 6 mm and D at least 4*T, and a pin that runs round a heart in the front of the stem. r = T/8 is the radius of the pin and s = 2.5*r + 0.2 mm how far it goes aside. Heights here are from the pin, which stays at z = -G/2.
Groove: a recess in the stem's front face, 0.2*S deep, 7*r + 0.8 mm wide, from r + 0.2 mm below the pin to 9*r + 0.2 mm above it with the button up. In it stands the heart, level with the face, a path through [-0.3*r,3*r], [1.5*r,4.5*r], [1.5*r,6.2*r], [-0.3*r,5.4*r], [-1.5*r,6.2*r], [-1.5*r,4.5*r]. The spring pushes its upper notch against the pin, which holds the button down by about 6.5*r. Its lower tip is off the middle, so that the pin goes up on the +X side.
Catch: a bar with the pin on it, a group of its own. The bar is 0.8*D long, 4*r high and 0.08*D thick, 0.3 mm in front of the stem, in a slot right across the guide along X that is 0.2 mm larger above, below and in front and open to the stem. The pin reaches into the groove and ends 0.3 mm before its floor.
Tooth: to print one that really locks, hang a tooth 1*r long from the groove's ceiling, 0.3*r to the +X side of the middle. It leads the pin into the notch when the button is let go, and past it, down the other side, after the next push.
Joints: the catch has a slide along "+X" from 0 to s, and one tie from the button to the catch with "follows" [[0,0],["3*r","s"],["T","s"]]. In the app the pin goes back the way it came and the button does not stay down by itself: say so, and set "now" to show it down.
TOGGLE SWITCH. W is the length of the housing along X, the way the lever flips, 25 to 60 mm. The pin is at z = 0. The lever tilts by A = 15 to 20 degrees to either side.
Lever: one group, 0.25*W deep along Y. A hub 0.3*W across round the pin, a handle 0.15*W thick up to z = 0.9*W, and an arm as thick down to z = -0.3*W. The hole for the pin is 0.1*W + 0.4 mm across.
Housing: walls and floor 0.1*W thick, hollow inside from z = -0.55*W up to 0.2*W, and 0.5 mm of room on both sides of the lever. The pin, 0.1*W across, runs along Y through the hub from wall to wall and is one with the housing. The top is at z = 0.3*W. Its slot is as deep as the hollow and reaches (0.3*W*sin(A) + 0.075*W)/cos(A) + 0.3 mm to either side of the middle: its ends stop the handle. One side wall is a lid, so that the lever can go in.
Spring: upright under the arm, from the floor to the arm's lower end, 0.25*W long with the lever in the middle, 0.14*W across, of 0.014*W wire with 8 turns, without "group" and with "to" the lever. It is shortest in the middle and 1.15 times as long at 20 degrees, so it pushes the lever on to whichever end is nearer. The real spring is 1.4 times as long when loose, so that it still presses at the ends.
Joint: one hinge on the pin along "+Y", from -A to A, modelled upright at 0 with "now" at -A or A, as it never rests in the middle. The app does not flip it by itself: say so.
ROCKER OR LIGHT SWITCH: the same with A = 12 to 15 degrees, and a paddle in place of hub and handle, 0.66*W long, from z = -0.12*W to 0.2*W, with the same hole and arm. The housing ends at z = 0.1*W and is open at the top over the whole hollow, 0.8*W long, so that the paddle's corners swing free. For a wide paddle make paddle and hollow deeper along Y.
Stop of a rocker: a ledge on each end wall, from 0.25*W off the middle to the wall and from the floor up to 0.12*W*cos(A) + 0.33*W*sin(A) + 0.2 mm below the pin. The end of the paddle comes down on it.
Current: these only move. To switch something, put a bought microswitch where the collar or the arm presses it, and use a bought switch for mains power.
Moves: the button slides straight down by T, squeezing the spring, and comes back up when let go. The lever turns about its pin from one end over the middle to the other.`,
  },
  {
    name: 'Geneva drive',
    words: ['geneva drive', 'geneva wheel', 'geneva mechanism', 'maltese cross', 'indexing table', 'indexing wheel', 'intermittent drive'],
    // Each table is the formula under "Ties", in quarters of the way that the pin is in its slot.
    about: `Bodies: a base, a crank with a pin and a round locking disc, and a wheel with n slots, 4 to 8, that moves on by one slot for each turn of the crank and rests in between. For an indexing table the table top is fixed on the wheel.
Sizes: C is the distance between the two parallel shafts. Work out all else from it and never draw the slots by eye. The crank radius, from the shaft to the middle of the pin, is C * sin(180/n). The wheel's radius is C * cos(180/n). The pin is 0.08 to 0.12 of C across.
Slots: n, evenly round the wheel, each with its middle line through the wheel's axis. They are open at the rim, as wide as the pin plus 0.2 to 0.3 mm on each side, at least 0.003 * C, and reach in to C - crank radius - pin/2 from the wheel's axis or a little further.
Locking disc: fixed on the crank, round its shaft and in the plane of the wheel, with a radius of L = crank radius - 1.5 * pin. Where the pin is it has a cut-out that lets the wheel's points through: a circle of radius wheel radius * L / crank radius, its middle C * L / crank radius from the crank's axis toward the pin.
Hollow arcs: n in the wheel's rim, one halfway between each two slots, each a circle of radius L plus 0.2 to 0.3 mm with its middle C from the wheel's axis. The disc lies in one of them and holds the wheel while the pin is out.
Layers: a flat crank plate lies below the wheel and the disc and joins the shaft, the disc and the pin, which stands up from it through the whole thickness of the wheel. The plate passes under the wheel with a small gap.
Held: both shafts stand in one base, a plate with a round boss for each, C apart. Each turns in a bore at least 1.5 times as deep as the shaft is wide, with a collar or head at both ends of it. The boss and shaft under the wheel are narrower than C - crank radius - pin/2 from their axis, so that the crank plate and pin clear them. A knob or motor for the crank sits where the wheel does not pass, such as below the base.
Model it at rest, with the pin on the far side of its shaft, pointing straight away from the wheel, and a hollow arc of the wheel facing the crank, so that the nearest two slots are 180/n to each side of the line between the shafts. In this pose, with every joint at 0, the pin is clear of the wheel. Never model the pin at the rim or in a slot: the table below would then run it into the wheel.
Joints: a hinge for each shaft, about its own axis. The crank, with its plate, pin and disc, goes from 0 to 360 * n, one full turn of the wheel. The wheel is not "on" the crank and gets wide limits.
Ties: one from crank to wheel with "follows", for one turn, which then repeats. The wheel rests until the crank is at 90 + 180/n, moves by 360/n while the crank turns through 180 - 360/n, and rests again from 270 - 180/n to 360. In between, with the crank at 180 + a, the wheel is at 180/n + atan(crank radius * sin(a) / (C - crank radius * cos(a))). Expressions have no atan, so copy the table for n, which holds for any C:
n = 4: [[0,0],[135,0],[146.3,1.4],[157.5,7],[168.8,20.8],[180,45],[191.3,69.2],[202.5,83],[213.8,88.6],[225,90],[360,90]]
n = 5: [[0,0],[126,0],[139.5,1.4],[153,6.7],[166.5,18.2],[180,36],[193.5,53.8],[207,65.3],[220.5,70.6],[234,72],[360,72]]
n = 6: [[0,0],[120,0],[135,1.3],[150,6.2],[165,15.9],[180,30],[195,44.1],[210,53.8],[225,58.7],[240,60],[360,60]]
n = 7: [[0,0],[115.7,0],[131.8,1.2],[147.9,5.7],[163.9,14.1],[180,25.7],[196.1,37.4],[212.1,45.8],[228.2,50.2],[244.3,"360/7"],[360,"360/7"]]
n = 8: [[0,0],[112.5,0],[129.4,1.2],[146.3,5.2],[163.1,12.6],[180,22.5],[196.9,32.4],[213.8,39.8],[230.6,43.8],[247.5,45],[360,45]]
Sign: crank and wheel turn in opposite directions. The tables are for axes that point in opposite directions, such as "+Z" for the crank and "-Z" for the wheel. When both axes point the same way, put a minus before every second number.
Moves: the crank goes round evenly. Once in each turn the pin enters a slot along its middle line, takes the wheel on by one slot, slowly at first, fastest halfway and slowly at the end, and leaves; then the disc holds the wheel until the pin comes round again.`,
  },
  {
    name: 'Iris that opens and closes',
    words: ['iris', 'mechanical iris', 'iris diaphragm', 'iris mechanism', 'iris box', 'iris door', 'iris lid', 'iris aperture', 'aperture blade', 'mechanical aperture', 'camera aperture'],
    about: `Bodies: a fixed ring with one pivot for each blade, N equal curved blades, 5 to 12 and usually 8, a turning ring with one slot for each blade, and a cover. On an iris box the fixed ring is the top of the box or sits on its rim.
Sizes: R is the radius of the opening when fully open, a param; work out all else from it. The proportions below are for R of 20 mm or more. All middles and angles are seen from +Z round the middle of the opening, for the first blade, whose pivot is at angle 0. Every other blade is the same, turned by 360/N more.
Blade: a flat strip, 1 to 1.5 mm thick, curved round the middle of the opening when open: from radius R to R + W and from angle 0 to 130. W follows from N, as few blades must be wider to close the middle. An ear at angle 0 joins it to its pivot, at radius P = R + W + 0.2 * R, and goes on from there to its drive pin. The ear is a bar 0.25 * R wide with round ends.
N = 5 to 7: W = 0.8 * R, P = 2 * R. Drive pin at radius 2.138 * R, angle 10.4. Slot direction -105.6, its middle at radius 2.01 * R, angle 1.4, travel 0.7 * R. Each blade swings 29.8.
N = 8 to 12: W = 0.55 * R, P = 1.75 * R. Drive pin at radius 1.906 * R, angle 11.6. Slot direction -109.3, its middle at radius 1.769 * R, angle 3, travel 0.616 * R. Each blade swings 34.2.
Layers: all blades cross in the middle when shut, so no two share a height. Blade k, from 0 to N - 1, lies k * (blade thickness + 0.3 mm) above the first, and the stack is N such layers high. Blades drawn at one height run through each other.
Pivots: posts on the fixed ring, 0.12 * R across, as high as the stack. Each blade has a hub round its post, 0.25 * R across and also as high as the stack, so that it cannot tip, with 0.2 mm of room round the post. Posts, hubs and drive pins all stand outside R + W, where no other blade comes.
Drive pin: 0.1 * R across, on the blade's ear, from its layer up through the turning ring.
Turning ring: a flat plate 2 to 3 mm thick, 0.3 mm above the stack, from radius R to 0.2 * R beyond the drive pins, with N slots right through it. Each is a "slot" shape as wide as the pin plus 0.4 mm, and as long as the travel plus that width, turned by "angle" to the slot direction. The slots slant: a slot straight to the middle would not swing the blades far enough. A tab on its rim, to push with a finger, reaches out through a gap in the wall that leaves it room for 20 degrees.
Housing: a round wall on the fixed ring, 0.3 mm outside the turning ring, carries the cover, a flat ring open to radius R. The cover lies 0.3 mm above the turning ring and the ends of the pins and keeps everything in. The fixed ring is open to radius R too. So the whole is 4.5 to 5 times R across; say so when they ask for a wide opening in a small box.
Model it fully open, all joints at 0. Give each blade steps of its own instead of a "copy" of the first, as the hubs are equally high but the blades are not: turn the first blade's outline by "rot" about "Z" with "about":[0,0,0].
Joints: the turning ring has a hinge about "+Z" through the middle, 0 when open to 20 when shut. Send it before the blades' joints, as the first joint of tied pieces is the one that drives the rest. Each blade is a group of its own, such as "blade_1", with its own hinge about "+Z" through its own post, limits -90 to 90, "on" nothing.
Ties: one pin for each blade, groups turning ring and blade in this order, "at" the middle of its drive pin, "along" its slot. For a blade at angle A, pin radius p, pin angle a and slot direction s: "at":["p*cos(A+a)","p*sin(A+a)",z] and "along":["cos(A+s)","sin(A+s)",0], with the numbers put in. Where ring and blades have gear teeth instead of slots, one tie of joints for each blade, from the ring's hinge to the blade's, with the same "ratio" in all.
Moves: turning the ring by 20 degrees swings all blades inward together by the same angle, until their inner edges pass the middle and the opening is shut. Turned by b, the blades leave an opening of radius R - 2 * P * sin(b/2).`,
  },
  {
    name: 'Clockwork with a pendulum',
    words: ['escapement', 'anchor escapement', 'pendulum escapement', 'escape wheel', 'pendulum clock', 'clockwork', 'clock movement', 'clock mechanism', 'clock gear', 'clock hand'],
    // The pallets, the tooth and the table are tried against each other in test/mechanisms.test.js.
    about: `Bodies: a front and a back plate with 4 pillars between them, a wheel train, an escape wheel with pointed teeth, an anchor with two pallets, a pendulum, a drum with a cord and weight or a spring barrel, and the hands with their own small gears. Asked for less, make only that: an escapement is plates, escape wheel, anchor and pendulum; a pair of hands is a plate, the center shaft and the hand gears.
Axes: seen from the front, at -Y, with +Z up, every hinge has the axis "+Y", so that a positive turn is clockwise. Every shaft is held in both plates.
Time: T, the seconds for one swing there and back, is 2 * sqrt(L / 994), with L in mm from the anchor's pivot to the middle of the bob: 994 mm gives 2 s, 559 mm 1.5 s, 248.5 mm 1 s. The escape wheel moves on by one tooth in T, half a tooth for each swing, so with N teeth it turns once in N * T seconds.
Train: the escape wheel turns 3600 / (N * T) times while the minute hand turns once. That is the product of wheel teeth / pinion teeth over all meshes. With N = 30: 60 for 2 s = 64/8 * 60/8, and the escape wheel can carry a second hand; 80 for 1.5 s = 80/8 * 64/8; 120 for 1 s = 96/8 * 80/8. For another length choose L so that whole teeth give just this product. Two meshes, center wheel to third pinion and third wheel to escape pinion, let the escape wheel turn clockwise like the hands. Wheels and pinions are "gear" steps, a pinion fixed on the shaft of the next wheel.
Hands, 12 to 1: the center shaft carries the minute hand and a pinion of 10 in front of the front plate. That drives a wheel of 30 on a stud beside it, on which a pinion of 8 is fixed, which drives a wheel of 32 on a pipe that turns loosely round the center shaft and carries the hour hand, behind the minute hand. 30/10 * 32/8 = 12, and with one module M both pairs lie 20 * M apart. Both hands turn the same way.
Power: a large wheel on the drum drives a pinion on the center shaft, such as 96 to 8 for one turn of the drum in 12 hours. The drum turns the other way. So the weight hangs at the drum's left, seen from the front, where it sinks as the clock runs.
Escape wheel: N pointed teeth, 30 as a rule, never a "gear" step. R is its radius to the tips. One tooth with its tip straight up, as [x, z] / R from the wheel's axis for 30 teeth: [0, 1], [-0.012, 1], [-0.1, 0.84], [-0.022, 0.84], on a disc of radius 0.85 * R, repeated N times. The steep side leads, clockwise. For another N multiply -0.012 and -0.1 by 30 / N.
Anchor: it spans a whole number of teeth and a half, about a quarter of the wheel: 7.5 of 30. Half of that is h = 7.5 * 180 / 30 = 45 degrees. Its pivot is straight above the wheel's axis, R / cos(h) from it, 1.414 * R.
Pallets for 30 teeth, 7.5 spanned, as [x, z] / R from the wheel's axis. Left: [-0.769, 0.710], [-0.660, 0.720], [-0.854, 0.914], [-0.914, 0.854]. Right: [0.710, 0.769], [0.720, 0.660], [0.914, 0.854], [0.854, 0.914]. The first two corners of each are its working end. An arch above them, nowhere nearer than 1.1 * R to the wheel's axis, joins both to a hub on the pivot. Keep 30 teeth and 7.5 unless they ask for others.
Model it with the pendulum hanging straight down and the wheel turned so that one tooth tip is 45 degrees left of the top, at the left pallet: give the first tooth "angle" or corners for that. No pallet then runs into a tooth.
Pendulum: a thin rod with a heavy flat bob, one group with the anchor and its shaft, with one hinge at the anchor's pivot. The rod hangs from that shaft behind the back plate, clear of all shafts and pillars.
Joints: a hinge for each shaft with all that is fixed on it. The escape wheel is the one that is moved, from 0 to 3600; for a pair of hands alone it is the minute hand, from 0 to 4320. All others get wide limits, the anchor -20 to 20. None is "on" another.
Ties, train: one for each mesh, starting at the escape wheel, ratio -teeth of the first / teeth of the second. For the 2 s train: escape to third -8/60, third to center -8/64, center to drum -8/96, center to the wheel on the stud -10/30, stud to hour hand -8/32. The weight is a slide along "-Z" tied to the drum with ratio -pi * drum diameter / 360.
Ties, escapement: from the escape wheel to the anchor with "follows", one tooth long, which then repeats, p being 360 / N: [[0,0],["0.2*p",2],["0.25*p",3],["0.3*p",2],["0.7*p",-2],["0.75*p",-3],["0.8*p",-2],["p",0]]. Write 360/N out in place of p, for 30 teeth 12: [[0,0],[2.4,2],[3,3],[3.6,2],[8.4,-2],[9,-3],[9.6,-2],[12,0]]. The wheel all but rests while the anchor swings from 2 out to 3 degrees and back. Never tie from the anchor to the wheel: the wheel would run backwards with each swing back.
Motion: one move of the escape wheel by 5 teeth, "to" 1800 / N, in "s" 5 * T, shows it at about its true speed. Both are plain numbers, and "s" is 10 at most.
Moves: the wheel pushes one pallet aside, drops half a tooth on to the other and is held there until the pendulum comes back. The hands creep on with it.`,
  },
  {
    name: 'Umbrella or other ribs that open together',
    words: [
      'umbrella', 'parasol', 'sunshade', 'sun shade', 'folding rib', 'ribs that open', 'ribs that fold',
      'rotary clothes dryer', 'rotary dryer', 'rotary airer', 'rotary clothes line', 'rotary clothesline', 'rotary washing line', 'folding clothes dryer', 'folding dryer',
      'folding antenna', 'umbrella antenna',
    ],
    // The lengths, the axes and the catch are tried in test/mechanisms.test.js.
    about: `Bodies: a pole, a crown fixed at its top, a runner that slides on the pole below it, 6 to 8 ribs hinged at the crown, a strut for each rib from the runner to a pin on the rib, and a catch. Each rib and each strut is a group of its own. Cloth and lines cannot fold in the model: leave them out and say so.
Sizes: L is the length of a rib. All hinges at the crown and all at the runner lie at the same distance a from the pole's middle. The pin lies b along the rib from its hinge, 0.35 to 0.5 of L, and the strut is s long from hinge to pin, 1.2 to 1.3 of b. With s below b the ribs stop on the way up and fold back again.
Runner and angle: D is the height from the runner's hinges up to the crown's, and A the angle between a rib and the pole, 0 when folded flat. cos(A) = (b^2 + D^2 - s^2) / (2 * b * D), and the other way round D = b * cos(A) + sqrt(s^2 - (b * sin(A))^2). The runner's way is D folded minus D open. At D = b + s rib and strut lie in one line and lock: the runner can no longer push the ribs out. So stop at 12 to 15 degrees folded, and at 75 to 85 degrees open.
Example: L = 100, b = 40, s = 50. Folded D = 88 gives 13.6 degrees, half open D = 70 gives 44.4, open D = 36 gives 82.1. The way is 52, and D = 90 would lock.
Model it half open, never flat or fully closed, with every joint at 0 there: D = 70 in the example. With H the height of the crown's hinges and q = cos(A), the rib toward +X runs from [a, 0, H] to [a + L * sqrt(1 - q^2), 0, H - L * q], its pin is at [a + b * sqrt(1 - q^2), 0, H - b * q], and the strut runs from [a, 0, H - D] to that pin. Make the other ribs and struts with "copy", each in its own group, with "rot" about "Z" by B = 360 / count, twice that and so on.
Room: the folded ribs and struts stand round the pole, so a is at least the pole's radius + 0.2 play + the runner's wall + half a strut's thickness + 0.5, and 2 * a * sin(180 / count) is at least a rib's width + 2. The crown is a disc with a slot for each rib, open outward and below, and the runner a sleeve with a slot for each strut, open outward and above, each slot 0.4 wider than what turns in it. The strut lies beside its rib, or forks round it, as the two lie along each other when folded. The pole goes on below the runner's lowest place and the tips of the folded ribs, at H - L * cos(A), for the handle or foot.
Joints: the runner is a slide along "+Z", the one that a person or motor moves, from -(D folded - D as modelled) to D as modelled - D open: -18 to 34 in the example. Each rib has a hinge at the crown and each strut a hinge at the runner, "on" the runner. For the rib and strut at B degrees round the pole from +X both have the axis ["sin(B)","-cos(B)",0], which is [0,-1,0] for the first, with "at" ["a*cos(B)","a*sin(B)",height]. A rib then opens with positive angles. All ribs and struts get -360 to 360.
Ties: one pin for each pair, groups strut and rib, "at" its pin, ["r*cos(B)","r*sin(B)",height] with r = a + b * sqrt(1 - q^2). No ties between the ribs: the one runner moves them all alike.
Catch: a small block in a slot of the pole, on a spring, that sticks out 2 mm under the open runner and holds it up; pressing it in lets the runner down. Its top is 1 mm below the open runner's lower end, and its lower side slants so that the runner pushes it in. It is a slide toward the pole's middle, "-X" on the +X side, 0 to 2, tied from runner to catch with "follows": [["-down",0],["c-2",0],["c",2],["up-1",2],["up",0]], where -down and up are the ends of the runner's slide and c = up - 1 - the runner's height - the catch's height. c is above 2, or else both are too tall. With a runner 10 and a catch 8 tall the example gives [[-18,0],[13,0],[15,2],[33,2],[34,0]].
Upside down: a rotary clothes dryer or an antenna often has the crown low, ribs that fold upward and a runner above it that is pushed down to open. Mirror all heights, slide the runner along "-Z" and turn each axis round, ["-sin(B)","cos(B)",0].
Moves: the runner goes toward the crown, the struts push all ribs out by the same angle, and the catch springs out under it.`,
  },
  {
    name: 'Scissor lift',
    words: ['scissor lift', 'scissors lift', 'scissor lift table', 'scissor table', 'lift table', 'lifting table'],
    about: `Bodies: a base, a table, two crossed bars on each side, a sliding foot, and pins. A screw or a cylinder often pushes the foot.
Bars: all equally long from pin to pin, 0.7 to 0.9, each pinned in its exact middle to the one it crosses. The two of a pair lie side by side, not in one plane. The bars on the left and right sides that move alike are one group, joined by cross rods.
Fixed end: at one end of the base a pin through two ears holds the lower end of the first bar. Straight above it, a pin in ears under the table holds the upper end of the second bar.
Sliding end: the lower end of the second bar is pinned to a foot, a block or roller that runs in a level rail on the base. The upper end of the first bar has a pin or roller in a level slot under the table.
Sizes: when the bars stand at an angle to the base, the pins at the two ends of a bar are its length times sin(angle) apart in height and its length times cos(angle) along the base. Use 10 to 60 degrees: flat bars lock, since pushing the foot cannot lift them, and near upright the table tips. Rail and slot are at least as long as the foot's way, the difference between the two cos lengths, plus the pin.
Model it lowered, with the bars at 10 to 15 degrees and not flat.
Joints: the foot slides along the rail toward the fixed end, from 0 to its way; this is the one that a person or motor moves. The first bar turns about its fixed pin on the base. The second bar turns about its pin on the foot, "on" the foot. The table slides straight up. All but the foot get wide limits.
Ties: three pins. Groups first bar and second bar, at the middle pin. Groups table and second bar, at the upper fixed pin. Groups table and first bar, at the upper sliding pin, with "along" the slot.
Moves: pulling the foot in turns the two bars by equal angles in opposite directions and lifts the table without tilting it. For more height a second pair stands on the first: each of its bars turns about the upper end of a lower bar, "on" that bar, a middle pin ties the two, and the table's two ties go to their upper ends instead.`,
  },
  {
    name: 'Robot arm',
    words: [
      'robot arm', 'robotic arm', 'robotics arm', 'robot manipulator', 'robotic manipulator', 'mechanical arm', 'robot', 'industrial robot', 'pick and place arm', 'pick and place robot',
      ...['four', 'five', 'six', '4', '5', '6'].flatMap((n) => [`${n} axis arm`, `${n} axis robot`]),
    ],
    yields: ['SCARA robot', 'Delta robot'],
    about: `Bodies: a fixed base, a turning shoulder, an upper arm, a forearm, a wrist of one to three short pieces, and a tool. Model it with the upper arm upright and the forearm level to the front.
Base: a round or square housing 0.2 to 0.3 across and 0.12 to 0.2 high, with bolt holes in its foot. The shoulder is a drum on top, nearly as wide, with one or two cheeks that carry the next joint, 0.25 to 0.3 high.
Links: closed or hollow housings with soft edges, never flat plates. Upper arm 0.35 to 0.45 from axis to axis and 0.1 to 0.14 thick, forearm 0.3 to 0.4 and slimmer, both narrowing toward the tool.
Hubs: a round drum at each joint, on the joint's axis, 0.12 to 0.18 across at the shoulder and smaller further out. Each link starts at the hub of the one before: its own hub lies on the same axis, against that hub or between its two cheeks, and a stub shaft reaches from one into a bore in the other. So they overlap along the axis and nothing hangs in the air.
Motors: in the base, in or beside the hubs of shoulder and elbow, where they show as round caps, and small ones in the forearm and wrist.
Room: two links on a hinge may not cross at any angle, so choose one way at each. Side by side: the links lie next to each other along the hinge's axis, 0.5 mm apart, and only a shaft joins them. What is wider further out, such as wrist and gripper, still meets the other link. Or between cheeks: the next link sits between two cheeks of the link before, 0.5 mm clear of each, and the cheeks are open on the side it folds to, with no wall or bar across. The solid end between the cheeks lies c from the axis, more than the next link's hub radius and more than half its thickness, h, plus 1 mm of play, p; twice h is good. Everything wider than the gap between the cheeks starts further from the axis than the cheeks reach.
Rounding: the end of each link is round about the hinge's axis, with nothing behind it. Servos, their ears and screw heads stay out of the swept area: on the outer face of a cheek or inside a link, never between links or on the side that folds in.
Largest angle: w is how far the solid part of the link before reaches past the axis toward the side it folds to, negative when the axis is set forward of it. The least angle between the two links is atan(w / c) + asin((h + p) / sqrt(w^2 + c^2)), where 180 is straight and 90 square. With c = h + p it is 90: the elbow cannot go below level at all. With w = -(h + p) it is 0 and the link folds flat. A part further out, s from the axis and k thick on that side, needs atan(k / s) + asin((w + p) / sqrt(s^2 + k^2)); side by side only this one counts, for what reaches across the gap. Work it out for the gripper, wrist and servos too, with w of whatever they pass, such as the shoulder's drum. The largest of all counts, plus 3 degrees.
Limits: set min and max of each joint to what the shape allows by this, never to a wished range. Do the same at the shoulder, where the upper arm tips over the drum to both sides, and at the wrist, which folds to both sides and needs its cheeks open on both.
Moves: each joint is "on" the group before it, and carries all beyond it. The angles for 2, 3 and the wrist's tilt are the most that is usual; Room often gives less. In order: 1 the shoulder turns about the upright axis, 170 degrees each way; 2 the upper arm tips about a level axis across the arm, 60 back to 90 forward; 3 the forearm about the elbow, parallel to 2, 60 up, and down from level by 90 less the least angle under Room. With 4 axes the last is the wrist's tilt, parallel to 2 and 3, 100 each way; with 5 the tool also rolls about its own long axis, 180 each way; with 6 the forearm's front part rolls about the forearm's length before the wrist tilts, and the tool rolls last.`,
  },
  {
    name: 'SCARA robot',
    words: ['scara', 'scara robot', 'scara arm', 'selective compliance arm', 'selective compliance assembly robot arm', 'selective compliance articulated robot arm'],
    about: `Bodies: a fixed base column, an inner arm, an outer arm, a sleeve in the end of the outer arm, and a quill, the upright shaft that slides in the sleeve and has the tool at its lower end. Both arms are always level: nothing tips.
Sizes: here they are shares of the reach, the distance from the column's axis to the quill's with the arm straight. Model it straight to the front with the quill up, all joints at 0.
Column: a round or square housing 0.2 to 0.24 across and 0.4 to 0.5 high, on a wider foot with bolt holes. Its flat top carries the inner arm.
Arms: closed or hollow housings with round ends and soft edges. Inner arm 0.5 to 0.55 from axis to axis, outer arm the rest. Both are 0.1 to 0.12 thick and 0.14 to 0.18 wide.
Layers: the inner arm lies on top of the column and the outer arm on top of the inner arm's far end, each 0.3 mm clear of what is below it. Nothing stands up from the inner arm, so that the outer arm can fold back over it.
Hubs: at each of the two hinges the round ends lie one above the other on the same upright axis. A shaft 0.04 to 0.05 across, one body with the upper piece, reaches down into a bore in the lower one, 0.2 mm wider all round and at least 1.5 times as deep as the shaft is wide. The bore ends in a floor at least 0.015 thick, 0.3 mm below the shaft. So nothing hangs in the air, and no arm runs into the one below.
Quill: 0.03 to 0.05 across. The sleeve is a tube round it with a flange on top of the outer arm, in an upright bore right through that arm's end. Quill in sleeve and sleeve in arm each have 0.2 mm of room all round. The stroke is 0.2 to 0.3. The quill is as long as the stroke, the sleeve and what hangs below the arm when it is up, tool included, at most 0.15, so that its top is still in the sleeve when it is down. The tool then ends at least 0.03 above the ground.
Motors: the first upright inside the column, its shaft up through the floor of the bore into the inner arm's shaft. The second upright on the outer arm above the elbow, its shaft down through a hole along the middle of that arm's shaft into the floor of the bore in the inner arm. Two small ones on the outer arm beside the quill turn the sleeve and move the quill. All on the outer arm are under one hollow cover, 0.05 to 0.1 higher than the stroke, which also leaves room for the raised quill.
Joints: three hinges about upright axes, "+Z", and one slide. In order: 1 the inner arm turns on the column, 130 degrees each way; 2 the outer arm turns at the elbow, "on" the inner arm, 145 each way; 3 the sleeve turns about the quill's axis, "on" the outer arm, 180 each way; 4 the quill with its tool slides along "-Z", "on" the sleeve, from 0 to the stroke. The motors and cover on the outer arm are "on" the outer arm.
Room: folded by E degrees, with arms of A and B, the quill's axis is sqrt(A^2 + B^2 + 2 * A * B * cos(E)) from the column's axis and B * sin(E) from the inner arm's middle line. Half the column and half the inner arm, each plus half the tool, must be less than that, or the limit of the elbow is smaller.
Ties: none. Each joint has its own motor.
Moves: the two arms swing level and take the quill to any place around the column. There it goes straight down, and turns to line up the tool.`,
  },
  {
    name: 'Delta robot',
    words: ['delta robot', 'delta arm', 'parallel robot', 'delta picker', 'delta pick and place robot'],
    // The start pose, the ties, the limits and the heights are tried in test/mechanisms.test.js.
    about: `Bodies: a fixed top plate, three motors under it, three upper arms, six thin rods in three pairs, and a small lower plate that carries the tool. It hangs: the arms are at the top and the tool points down. Each arm, each rod and the lower plate is a group of its own.
Sizes: here they are shares of R, the length of a rod from ball to ball. a is from the upright middle axis to an arm's hinge, 0.25 to 0.35. L is an arm from its hinge to the balls at its end, 0.35 to 0.45. b is from the middle of the lower plate to its balls, 0.1 to 0.15. w is half the distance between the two rods of a pair, 0.08.
Round the middle: the three arms stand at B = 0, 120 and 240 degrees from +X. A place that is r out from the middle and e to the side is ["r*cos(B)-e*sin(B)","r*sin(B)+e*cos(B)",z].
Model it with all arms level, pointing outward, and every joint at 0 there. The hinges are at z = 0, a out. The balls at the end of an arm are a + L out, w to each side, at z = 0. The balls on the lower plate are b out, w to each side, at z = -drop, with out = a + L - b and drop = sqrt(R*R - out*out). Never guess the drop: with any other the rods do not meet the plate. Example: R = 100, a = 30, L = 40, b = 12, w = 8 give out = 58 and drop = 81.46.
Top plate: a disc or rounded triangle above the hinges, 0.04 to 0.06 thick, its underside at least 0.1 above them. It has a slot open to the outside over each arm, or ends at the hinges, so that the arms can swing up past it. It is held by a frame from above, or stands on three posts 0.7 or more out at 60, 180 and 300 degrees, between the arms, each joined to the plate by a bar.
Motors: one beside each arm's hinge, its shaft level along the hinge's axis and in the hub of the arm, on a bracket under the top plate. Motor, bracket and hub reach at most 0.08 from the hinge's axis, or the rods hit them when the arms are up.
Arms: a round hub on the hinge and a light bar 0.05 to 0.07 wide. At its far end a round crossbar goes level through it, 2 * w long, with a ball at each end.
Rods: straight and round, 0.02 to 0.03 across, with a socket 0.05 across round the ball at each end. The two of a pair are always parallel and equally long, one on each side of the arm, which is what keeps the lower plate level.
Lower plate: a disc or rounded triangle 0.04 to 0.06 thick with a crossbar and two balls for each pair, and the tool, such as a suction cup, under its middle.
Joints: each arm has a hinge on the top plate, "at" ["a*cos(B)","a*sin(B)",0], with the axis ["-sin(B)","cos(B)",0], so that positive swings it down, -40 to 60. The lower plate has three slides, two on helper groups without steps: the first helper slides along "+X", the second along "+Y" "on" the first, and the lower plate along "+Z" "on" the second, each from "-2*R" to "2*R". Each rod has a ball joint at its arm's end, two hinges at the middle of that ball: a helper group "on" the arm with the axis ["-sin(B)","cos(B)",0], and the rod "on" that helper with the axis ["drop*cos(B)","drop*sin(B)","-out"], both -360 to 360.
Ties: six pins, one for each rod, groups rod and lower plate, "at" the middle of its lower ball. Then two with "ratio" 1, from the first arm's hinge to the second's and to the third's.
What the app can move: all three arms together, which takes the lower plate straight up and down. A real one also goes sideways, by turning each arm by itself. Without the two ratios the plate does go sideways here, but moving one arm pulls the other two some degrees along, so none stays where it was set. Keep the ratios, and say so.
Limits: with an arm A degrees down the lower plate is L*sin(A) + sqrt(R*R - (a + L*cos(A) - b)*(a + L*cos(A) - b)) below the hinges: in the example 61.7 at -40, 81.5 at 0 and 127.1 at 60. Stay well short of the angle where arm and rod lie in one line, 97 degrees in the example: past it the plate comes back up, and a real one jams or flips over.
Moves: the three arms swing down together by the same angle, the rods tilt on their balls, and the lower plate goes straight down, always level.`,
  },
  {
    name: 'Pan and tilt mount or turntable',
    words: [
      'pan tilt', 'pan and tilt', 'tilt and pan', 'pan tilt mount', 'pan and tilt mount', 'pan tilt head', 'pan and tilt head', 'tilt mount', 'tilting mount', 'swivel mount', 'gimbal', 'camera gimbal',
      'turntable', 'turn table', 'lazy susan', 'rotary table', ...['rotating', 'revolving', 'spinning'].flatMap((turning) => ['stand', 'base', 'platform', 'display stand', 'tray'].map((kind) => `${turning} ${kind}`)),
    ],
    yields: ['Robot arm', 'SCARA robot', 'Delta robot'],
    apart: / on(?:to)? (?:an?|the|this|that|my) (?:\w+ )?(?:turn ?table|lazy susan|rotary table|(?:rotating|revolving) platform) /,
    about: `Bodies: a fixed base, a bearing and a turning plate; that is a whole turntable or lazy susan. A pan and tilt mount also has a yoke on the plate and a cradle that tilts in it, and often two servos or two knobs. Make only the half they ask for.
Base: a round or square foot, for a turntable 0.6 to 0.9 across and 0.05 to 0.1 high. For a mount it is 0.7 to 0.9 across, so that it does not tip, and hollow and 0.25 to 0.4 high when it houses a servo or stepper, with screw holes in its foot.
Bearing: a wide flat ring on top of the base, centred on the upright axis, 0.6 to 0.9 of the plate across and 1 to 4 mm high, with balls or a slippery face. The plate rests on it, so a load near the edge does not tip it, and not on a motor's shaft. Or a bought ball bearing: its outer ring in a seat of the base, its inner ring round the hub under the plate.
Plate: a disc about 0.9 of the base across on a mount, up to 1.5 times the base on a lazy susan, and 0.04 to 0.06 thick. Leave 0.3 mm between it and the ring, and let nothing else of the base reach up to it.
Kept from lifting off: a round hub under the middle of the plate goes down through a hole in the top of the base, 0.2 mm wider all round. A collar, washer or nut on its lower end, at least 3 mm wider all round than the hole, sits 0.3 mm below that top. Hub and collar turn with the plate. Under a flat base the collar lies in a recess, clear of the ground.
Yoke: two upright cheeks, 0.04 to 0.06 thick, that stand on the plate left and right of the cradle and are one body with it. Each has a bore for a pivot, both on one level axis that crosses the upright axis. One cheek alone would bend.
Cradle: a tray or frame between the cheeks with an ear on each side, 1 mm clear of each cheek. A pin or shaft on each ear reaches right through the bore of its cheek, which is 0.2 mm wider all round.
Balance: the tilt axis goes through the middle of the weight of cradle and load together, at most 0.05 off. So the tray's floor lies half the load's height below the axis. Otherwise it drops when let go and strains the servo.
Room: R is the distance, seen along the tilt axis, from that axis to the furthest corner of cradle and load. The axis is at least R + 2 mm above the plate, and above anything on the plate between the cheeks. Then the cradle passes over the plate at every angle.
With servos: the pan servo is fixed inside the base, upright under the middle, its shaft in the hub from below. The tilt servo is fixed to the outside of one cheek, on the tilt axis, and is carried round by the plate; its shaft goes through that cheek into the cradle and is the pivot on that side. A plain pin is the other. A usual servo goes 90 degrees each way, a stepper 180, and the cable needs a slack loop. The ears or front face of each motor lie flat against the piece that holds it, which is wide enough for all its screws. The pan motor belongs to the base, the tilt motor is a group fixed "on" the plate's group, and nothing fixed stands in the circle it sweeps.
By hand: no servos and a low base. The tilt pivot on one side is a screw fixed in the cradle, and a knob on its end outside the cheek squeezes the cheek against the ear. A second knob on a screw goes level through the side of the base and presses on the hub. Each knob is 0.12 to 0.2 across, clear of the plate, with room for fingers. Loosened, the piece turns freely; tightened, friction holds it.
Joints: hub, plate and yoke are one group with a hinge about "+Z" through the middle, on the fixed base: 90 each way with a servo, 180 with a stepper, 170 with a cable, -360 to 360 when free. The cradle with its pins is a group with a hinge on the tilt axis, "on" the plate's group, about 45 down to 90 up; with the front at -Y and the axis along X it is "-X", so that positive looks up. A locking knob is a group with a hinge about its screw and a "rise" of the pitch, half a turn from tight, the tilt knob "on" the cradle.
Gimbal with three axes: add a roll ring. It takes the cradle's place in the yoke, held on both sides on the tilt axis, and is the group that tilts. The cradle is round and turns inside it about the line of sight, front to back, in a wide bearing that leaves the view free. The roll motor sits on a bridge behind the ring, with its shaft in the back of the cradle. The roll is a hinge "on" the tilt group, 45 degrees each way, and its motor is fixed "on" the tilt group. All three axes meet in the middle of the load, and R then goes to the furthest corner of ring, bridge and motor.
Ties: none. Pan and tilt move independently, and a knob only locks. A motor beside the plate drives it by a gear or belt with a tie.
Moves: the plate turns on the ring and takes yoke, cradle and tilt servo along. The cradle tips between the cheeks, and its axis goes round with the plate. A plain turntable has only the first joint.`,
  },
  {
    name: 'Arm moved by cylinders',
    words: [
      'excavator', 'excavator arm', 'digger', 'digger arm', 'backhoe', 'hydraulic arm', 'loader arm', 'loader bucket', 'front end loader', 'wheel loader', 'skid steer',
      'dump truck', 'dump truck bed', 'dump bed', 'dump trailer', 'dumper truck', 'tipper truck', 'tipping truck', 'tipping truck bed', 'tipping bed', 'tipping trailer',
      'hydraulic cylinder', 'hydraulic ram', 'pneumatic cylinder', 'air cylinder', 'linear actuator',
    ],
    about: `Bodies: a base, one or more arms, each on its own hinge pin, and for each arm a cylinder of two bodies: a tube and a rod. The tube has a pin on the piece before the arm, the rod's eye has a pin on the arm. The two pins and the hinge form a triangle whose third side changes its length. All pins are parallel.
Excavator: tracks 0.4 of the whole length, a house that turns on them about the upright axis, a boom 0.45 from pin to pin, bent upward in the middle, a stick 0.25 and a bucket 0.12. Three cylinders: from the house to the middle of the boom, one on each side or one below; from the boom's back to a lug on the stick's tail, which reaches past the hinge; along the stick to a lug on the bucket behind its hinge. Loader: two equal arms joined by a cross bar are one body, with a bucket at their front. Tipping bed: a long frame, the bed's hinge at its rear end, and one cylinder between the frame's rails that leans from the frame toward the hinge and pushes under the bed, 45 to 50 degrees up.
Model everything with all cylinders shut: boom low, stick reaching out, bucket open, bed flat.
Triangle: p is from the hinge to the tube's pin, q from the hinge to the rod's eye, f the angle between those two lines at the hinge. The cylinder is c = sqrt(p^2 + q^2 - 2 * p * q * cos(f)) long from pin to pin: "shut" at the first f and "open" at the last. The arm turns by the difference of the two f. Never 0 or 180, where the cylinder points at the hinge and cannot push.
Pairs that work: a boom or loader arm has p = 0.4 q, f from 40 to 100. A stick or bucket has q = 0.4 p, f from 70 to 120. A bed has q = 0.35 p, f from 8 to 58. With q less than p, all f lie on one side of the angle whose cosine is q / p, as the tube turns back there.
Cylinder: D is the tube's outside, 0.08 to 0.15 of shut; the rod is 0.55 D. Stroke = open - shut, and shut is at least stroke + 2.2 D: else the rod comes out of the tube. If it is not, turn the arm less or move the pins. The tube goes from its pin to shut - 0.7 D, closed at the pin's end; its bore starts 0.7 D from the pin, is open at the far end and 0.2 mm wider than the rod all round. The rod goes from 0.75 D to shut, so that it still sits 0.7 D deep at full stroke. Each end has an eye D across, with a bore for its pin.
Linear actuator: the same with a square or round tube, and a motor beside its pin end that is one body with the tube.
Fork: each eye sits between two cheeks or lugs, 0.5 to 1 mm clear on both sides, that carry its pin; the tube fits between them, too. The pin is a step in the group of those cheeks, long enough to join both, and not a group of its own.
Room: no bar crosses the triangle that the cylinder sweeps. As it opens, a stick or bucket cylinder dips toward the arm that it lies along: at the last f its middle line passes the hinge at only p * q * sin(f) / c. So that arm stays D / 2 + 2 mm away from the line from the tube's pin to there: it is slim near the hinge, or slotted wider than the tube, and the tube's pin stands on lugs clear of its edge.
Folding: a stick or bucket turns toward the underside of the piece that carries it by the whole difference of the two f, so turn its outline by that much about the hinge and see what comes there. Only a round hub, and ears on both sides of the carrying piece, may lie nearer to the hinge than that piece's tip reaches. A bucket hangs from two such ears, its shell all beyond the tip.
Tilted cylinder: with the machine's length along X, choose the angle a above +X at which the shut cylinder stands. The rod's eye is exactly at the tube's pin + shut * (cos(a), 0, sin(a)); put the arm's lug there. Draw tube, bore and rod along "+X" from the tube's pin and give each the "rot" {"axis":"Y","deg":-a,"about":the tube's pin}.
Joints: the arm has a hinge at its own pin, "on" the piece before it. The tube is a group with a hinge at its pin, "on" the piece that carries it. The rod is a group with a slide "on" the tube, axis ["cos(a)",0,"sin(a)"]. Two cylinders side by side move as one: both tubes are one group and both rods another, each joined into one piece by a cross bar or by its own long pin, with one tie.
Tie: one pin for each cylinder, groups rod and arm, at the rod's eye. It closes the triangle; no ratio.
Limits: the tube's hinge is the one that moves the others, so it alone gets the real ends, 0 and the angle that it turns. With t = acos((p^2 + c^2 - q^2) / (2 * p * c)) that is the difference of t shut and t open. It turns the same way as the arm when t gets smaller, and against it when t grows. Arm and rod get wide limits, -360 to 360.
Moves: the rod slides out and the arm swings about its hinge while the tube tips a little on its pin. A stick with its cylinder goes along with the boom, and so on outward.`,
  },
  {
    name: 'Gripper',
    words: [
      'gripper', 'robot gripper', 'robotic gripper', 'robot arm gripper', 'robotic arm gripper', 'parallel gripper', 'robot claw', 'robotic claw', 'gripper claw', 'claw gripper',
    ],
    about: `Bodies: a housing, two mirrored fingers, often soft pads, and a drive that moves both fingers; turning fingers also have pins and often links.
Housing: a closed box or drum, 0.4 to 0.6 long and 0.3 to 0.6 wide, holding the motor or air cylinder. A round flange with screw holes at the back fastens it to an arm.
Fingers: 0.4 to 0.5 long and 0.08 to 0.15 thick, facing each other across the middle line, with flat, grooved or notched pads on the inner faces. Each starts inside the housing or on its guide, never in the air.
Parallel kind: each finger stands on a block that slides in a T-shaped slot or on two rods across the front. Inside, a small gear on the middle line meshes with two racks, one on each block, on opposite sides of it; or one screw has a left-hand and a right-hand thread.
Turning kind: each finger turns on its own pin in the housing, the pins parallel, square to the plane of the fingers and 0.15 to 0.3 apart. Their inner ends are parts of two equal gears that mesh halfway between the pins; one is driven. With a second, equally long link beside each lever, the finger tips stay parallel.
Moves: each finger is a group with its own joint, "on" the housing's group when that moves too. Parallel: two slides in opposite directions, each 0.05 to 0.2, until the pads just meet. Turning: two hinges, each 30 to 60 degrees. One tie between the two joints closes both together: ratio 1 when their axes point in opposite directions, -1 when they are the same. A gear or screw that drives them gets a joint and a tie to one finger.`,
  },
  {
    name: 'Robot hand',
    words: [
      ...['robot', 'robotic', 'prosthetic', 'mechanical', 'bionic', 'animatronic', 'humanoid', 'articulated'].flatMap((kind) => [`${kind} hand`, `${kind} finger`]), 'hand prosthesis',
      ...['finger', 'fingers'].flatMap((one) => [`${one} that bend`, `${one} that can bend`, `${one} that curl`, `${one} that can curl`, `bending ${one}`, `hand with ${one}`]), 'finger that bends', 'finger that curls',
    ],
    about: `Bodies: a palm, fingers of three segments each, a thumb of two or three, and a pin for every knuckle. For a single finger a stand takes the place of the palm; make only what they ask for.
Pose: model it open, the fingers straight up along Z, their inner side, the one they close toward, to the front (-Y).
Palm: a block with soft edges, 0.5 to 0.55 high, 0.42 to 0.48 wide and 0.12 to 0.15 thick, a little narrower at the wrist. Four fingers stand side by side on its top edge, at least 1 mm apart. Their first axes lie 2 to 3 mm in front of the middle of its thickness, so that the curled tips stay clear of its face.
Fingers: F, from the first knuckle's axis to the tip, is 0.45 of the hand for the middle finger, 0.9 of that for index and ring finger and 0.75 for the little one. From axis to axis the first segment is 0.45 F and the second 0.3 F; the third is 0.25 F to its rounded tip. T, the thickness from back to inner side, is about 0.16 F of the middle finger, the width the same or a little more. The second segment is at least T + 3 mm long, so a small finger gets a smaller T.
Knuckle: the lower piece, palm or segment, ends in two cheeks, each a quarter to a third of the width, and the next one in a tongue between them, with 0.3 mm of room on each side. Tongue and cheeks are T from back to front and round about the axis, radius T / 2, the axis in the middle of T. The pin, 0.25 T across, sits tight in both cheeks and belongs to the lower piece; the hole in the tongue is 0.3 to 0.4 mm wider.
Room on the inner side: at every knuckle the full-width bodies of both pieces, also the floor between the cheeks, end T / 2 + 0.5 mm from the axis. Only cheeks and tongue bridge that. So a segment turns a full 90 degrees before its inner face lies along the one below. If the bodies come closer, slope both inner edges back.
Stop: a flat lug on the back of each segment reaches down past the axis behind the cheeks, to T / 2 beyond the axis, 0.2 mm clear of the back of the piece below. It meets that back when the finger is straight, so it cannot bend backwards, and swings away as the finger closes.
Cord: a channel 1.5 to 2 mm wide runs lengthwise through every segment, tongue and the palm to the wrist, 0.3 T in front of the axes, clear of the pins, with at least 1 mm of wall in front. It ends short of the tip, where the cord is knotted. Pulling it closes the finger; a second channel for elastic, as far behind the axes, opens it. Leave out the cord itself, or say that it is only shown straight.
Thumb: on a block at the side of the palm, 0.25 to 0.35 up from the wrist, on +X for a right hand and -X for a left one. Its first axis is about T in front of the palm's face and beside its edge. Build it upright like a finger, 0.7 to 0.8 F long, but with its inner side toward the middle of the palm, then lean all its steps 40 to 50 degrees forward about its first axis' point, with the same "rot" about X. It then closes across the front of the palm, against the fingers. Its axes lean along: for a right hand the hinge axis is [0,-cos(lean),-sin(lean)], for a left one the opposite. The block reaches down to meet it, and stays T / 2 + 0.5 mm from the axis like any other body.
Stand for one finger: a foot at least 0.6 F across under a short post, with the cheeks of the first knuckle on top. The cord comes out at the side of the post.
Joints: each segment is a group with one hinge, "on" the segment before it, the first "on" the palm's group if that moves. With the inner side to the front the axis is "+X", 0 when straight, to 90 at the first knuckle.
Ties: two for each finger, joints first and second knuckle with ratio 1, and first and third with ratio 0.7; for a thumb of two segments one. The followers get limits a little wider than they need, such as 0 to 95. So each finger has one control, and closes in a curl.
Moves: moving a first knuckle curls that whole finger down in front of the palm, the tip toward it. The thumb closes to about 60 degrees; when all close, the fingers go first and the thumb lies over them.`,
  },
  {
    name: 'Steering and suspension',
    words: [
      'steering linkage', 'steering knuckle', 'steering mechanism', 'steering system', 'steering rack', 'car steering', 'ackermann steering', 'ackermann', 'car with steering', 'car that steers',
      'wheel suspension', 'car suspension', 'double wishbone', 'wishbone suspension', 'rc car chassis', 'rover',
    ],
    about: `Bodies: a frame, two steering knuckles with their steering arms, a tie rod, a servo with its arm or a rack, and four wheels. With suspension also, for each wheel, a lower arm, an upper arm, a wheel carrier and a spring. Make only the half they ask for: a rover that turns by running its left and right wheels at different speeds has no steering.
Frame: a flat plate or shallow tub, 0.8 to 0.9 long and 0.2 to 0.3 wide. Front and rear axle are 0.6 to 0.7 apart, the wheels 0.2 to 0.25 across. The frame clears the front wheels when they are turned.
Knuckles: one for each front wheel, a block on an upright pin, held above and below by the frame or the wheel carrier. The pins are level with the front axle and at most 0.6 of the distance between the axles apart. A stub axle points outward from it and the wheel turns on that, close to the pin.
Steering arms: each is one body with its knuckle, 0.08 to 0.12 long, and points back from the upright pin straight at the middle of the rear axle, so the two lean toward each other. That makes the inner wheel turn further than the outer one. Parallel arms turn both alike.
Tie rod: a thin bar across the car behind the front axle, from the pin at the end of one steering arm to the same pin on the other.
Servo: its shaft is upright, on the middle line, one arm's length in front of the tie rod. The servo arm, as long as a steering arm, points back, and its pin stands in a short slot in the middle of the tie rod that runs along the car.
Rack, instead of the servo arm and the one tie rod: a bar that slides across the car, with a rod from each of its ends to the steering arm on that side. The rack's two pins are 0.3 to 0.4 of the distance between the upright pins apart and, straight ahead, in one line with the pins of the steering arms, so that the rods lie straight across the car.
Suspension: seen from the front, the upper and the lower arm lie one above the other, nearly level, each hinged to the frame at its inner end and pinned to the wheel carrier at its outer end. All four pins run along the car. The upper arm is a little shorter. Each arm is a flat A shape, wide at the frame. The spring stands between the lower arm, past its middle, and a post of the frame above, leaning inward and clear of the upper arm.
Model it with the wheels straight ahead and the car standing level.
Joints of the steering: the servo arm turns about its shaft, 25 degrees each way, or the rack slides 0.4 of an arm's length each way; this is the one that a person or motor moves. Each knuckle turns about its upright pin. The tie rod turns about its pin on the left steering arm, "on" the left knuckle; with a rack each rod turns about its pin on the rack, "on" the rack. All of these axes are "+Z". Each wheel is a group with a hinge about its stub axle, "on" its knuckle.
Ties of the steering: groups tie rod and right knuckle, at the pin of the right steering arm; groups tie rod and servo arm, at the servo arm's pin, with "along" the length of the car. With a rack instead: one for each side, groups rod and knuckle, at the pin of that steering arm.
Joints of the suspension: each lower arm turns about its pin on the frame, 15 to 20 degrees each way. The upper arm turns about its own pin on the frame. The carrier turns about its pin on the lower arm, "on" the lower arm. The spring is a "spring" step in the group of the lower arm with "to" the frame.
Ties of the suspension: one for each wheel, groups carrier and upper arm, at the pin that joins them.
Both together: use the rack. Each knuckle is "on" its carrier. The two rods have ball ends, as they also tip when a wheel goes up: put a hinge along the car at the rack's pin on a group without a body, "on" the rack, and the rod's own hinge at the same point "on" that group. The rack's pins lie in line with the arms' pins on the frame, or the wheels steer as they go up.
Limits: only the servo arm or rack and the lower arms get their real ends. Everything that a tie moves gets wide limits.
Moves: the servo arm or rack takes the rod sideways and both knuckles turn the same way, the inner one further. Each lower arm swings up on its own, the upper arm with it, and the carrier goes up and down staying nearly upright, while the spring gets shorter.`,
  },
  {
    name: 'Linear slide with a screw or belt',
    words: [
      'linear slide', 'linear stage', 'linear motion stage', 'linear axis', 'linear guide', 'linear rail', 'translation stage', 'motorized slide', 'motorised slide',
      'screw driven slide', 'belt driven slide', 'lead screw', 'leadscrew', 'ball screw', 'ballscrew', 'screw lift', 'z stage', 'lift stage',
    ],
    yields: ['Two-axis table or gantry'],
    about: `Bodies: a base, two end blocks, two guide rods or rails, a carriage, a lead screw with its coupling, and a motor on its plate.
Base: a flat plate or channel under everything, 0.25 to 0.35 wide and 0.02 to 0.04 thick. The end blocks, 0.03 to 0.05 thick, and the motor plate stand on it.
Rods: parallel, 0.02 to 0.04 across, 0.15 to 0.25 apart, both ends held in the end blocks. Rails are screwed to the base all along instead: for a precise slide two "bought" linear rails, each with its "bought" carriage, and the moving plate screwed on top of the carriages.
Carriage: a block 0.2 to 0.25 long that clears the base, with a long bearing, or two short ones, on each rod: bores on the rods' own axes, 0.2 mm wider all round. Its top is higher than the end blocks.
Screw: midway between the rods and parallel to them, 0.02 to 0.03 across, in a bearing in each end block; the one near the motor also keeps it from sliding. It runs through the nut, which is fixed in the carriage.
Motor: in line with the screw, on a plate 0.08 to 0.1 outside the end block. In that gap the coupling, a short sleeve, joins its shaft to the screw.
Travel: the free length of the rods between the end blocks minus the carriage's length, less 1 mm at each end. So free length = travel wanted + carriage + 2 mm.
Model it with the carriage 1 mm from the end block near the motor.
Joints: screw, coupling and shaft are one group with a hinge about the screw's axis, from 0 to travel * 360 / pitch. The carriage has a slide along the rods, away from the motor, with wide limits.
Tie: from screw to carriage, ratio pitch / 360 in mm per degree, with the screw's axis pointing against the slide's for a right-handed thread. With several starts, pitch is the way per full turn.
Belt kind: a belt runs round a pulley on the motor's shaft and an idler at the other end. One side is clamped to the carriage, the other passes it freely. Ratio pi * pulley diameter / 360; the pulley turns from 0 to travel divided by that.
Moves: the screw turns in place and the carriage slides without turning. Upright, as a lift, a fine screw holds the load, while a belt lets it drop when the motor is off.`,
  },
  {
    name: 'Gear pump',
    words: ['gear pump', 'water pump', 'oil pump', 'fuel pump'],
    about: `Bodies: a housing, its cover, two equal gears each on its own shaft, a seal, and screws.
Gears: two "gear" steps with the same teeth N, 10 to 14, the same module M and the same "h", 1 to 2 times M * N. Their axes are parallel and M * N apart. Each is one piece with its shaft, so "bore" is 0.
Housing: a block with one flat-bottomed chamber for both gears, two round pockets that run into each other like an 8, each on the axis of its gear and M * (N + 2) + 2 * C across. C, the room at the tips, is 0.1 to 0.2 mm when printed and far less in a real one: the liquid leaks back through it. The chamber is 0.1 to 0.2 mm deeper than the gears are thick. The walls round it are at least 2 * M and 3 mm thick.
Inlet and outlet: two round channels in one line, square to both axes and to the line between them, from opposite outer faces into the chamber where the gears mesh. Each is at most 0.4 * M * N wide and narrower than the gears are thick, so that the wall still closes round several teeth of each gear. Outside, each ends in a short pipe for a hose.
Cover: a flat plate over the open side, in a group of its own without a joint, with 4 to 8 "bought" screws round the chamber and clear of it.
Shafts: each turns in the back wall and in the cover, in holes 0.1 to 0.2 mm wider. The driving one goes on through one of them, with a seal ring round it there, to a crank or motor. The other one ends inside both.
Joints: one hinge for each gear with its shaft, both axes the same way. The driving one goes from 0 to 360, the other gets wide limits. One tie, ratio -1.
Moves: the gears turn against each other. The liquid goes round the outside, in the gaps between teeth and wall, and not between the gears. The inlet is on the side to which the teeth move where they mesh, as they part there, and the outlet on the other. One turn moves about 2 * pi * M^2 * N * h.`,
  },
  {
    name: 'Peristaltic pump',
    words: ['peristaltic pump', 'hose pump', 'tube pump', 'tubing pump', 'roller pump', 'dosing pump'],
    about: `Bodies: a housing with a round track, a cover, a rotor, 2 to 4 equal rollers, a soft tube, and a motor or crank.
Sizes: the tube is D across outside with a wall W. The rollers are 2 to 3 times D across, R their radius, on pins at the distance P from the rotor's axis, at least 1.5 * R for 3 rollers and 1.8 * R for 4, so that they clear each other and the hub.
Track: a wall round the rotor's axis with the radius P + R + G. G, the gap that squeezes the tube shut, is 1.6 to 1.8 * W: 10 to 20 percent less than its two walls. The track goes round over at least half a turn, and with 2 rollers a little more, so that one of them always presses. Then it runs on straight at both ends, so that each roller meets and leaves the tube gradually. With half a turn it is a U, with both tube ends on one side.
Tube: in a group of its own without a joint. A model cannot be squeezed, so draw the part along the track as it is under a roller: one flat strip that follows the track, lies against it, is G - 0.2 mm thick and pi * (D - 2 * W) / 2 + 2 * W high along the rotor's axis. Make it one extrude of a "path" shape. Beyond the rollers' reach it goes on as a round "tube" step, D across. A clamp or a tight notch in the housing holds both ends, or the rollers drag the tube along.
Rotor: two round discs with a hub and the pins between them, at most P + R - 0.5 mm in radius, so that they stay inside the tube. The rollers are longer than the flat tube is high, with 0.3 mm to each disc. The hub sits on the shaft of the "bought" motor, on the axis of the track.
Rollers: each a group of its own with a bore 0.2 to 0.3 mm wider than its pin. Model one and make the others with "copy", turned about the rotor's axis.
Housing: floor and track are one piece. The rotor clears the floor by 0.5 mm, and on the open side the housing clears the rollers all the way round. The cover comes off to put in the tube.
Joints: the rotor has a hinge about its axis, 0 to 360. Each roller has a hinge about its own pin, "on" the rotor, with wide limits. All axes point the same way. One tie from the rotor to each roller, ratio -(P + R) / R, as it rolls along the tube.
Moves: the rotor carries the rollers round, and each pushes the liquid ahead of it through the tube, the way the rotor turns. One turn moves less than 2 * pi * (P + R) times the area inside the tube.`,
  },
  {
    name: 'Syringe pump',
    words: ['syringe pump', 'syringe driver', 'infusion pump'],
    about: `Bodies: a base with two end blocks, a motor, a coupling, a lead screw, two guide rods, a carriage that pushes, a cradle with a strap, and the syringe, which is a barrel and a plunger.
Order along the length: motor, first end block, carriage, plunger, cradle with the barrel, with the needle end pointing away from the motor.
Syringe: B is the barrel's width inside, F the way the plunger goes. The volume is pi / 4 * B^2 * F, so F = 4 * volume / (pi * B^2), with 1 ml = 1000 mm^3. Take B and the lengths from their syringe, or keep them as sizes to be measured.
Barrel: a tube, closed but for its tip, with a thin flange at the open end, in a group of its own without a joint. The plunger is a rod with a disc 0.2 mm smaller in radius than the inside, and a flat thumb plate at its outer end.
Cradle: a block on the base with a round or V-shaped trough along the barrel's axis, open at the top, under at least half the barrel. A slot across it, 0.3 mm wider than the flange is thick, holds the flange, so that the barrel moves neither way. A strap or clip over the barrel is held by screws.
Carriage: a block on both rods, with bores 0.2 mm wider all round, and with the nut of the screw fixed in it. An upright part reaches the plunger's axis, and a slot in it holds the thumb plate, 0.3 mm wider than that is thick, so that it can pull as well as push. It clears the base and the cradle.
Screw and rods: all parallel to the plunger, the rods one on each side of the screw, with their ends in the end blocks. The syringe lies straight above the screw and as close to it as the pieces allow, or the push tilts the carriage and it jams. The screw turns in both end blocks, passes under the cradle with room round it, and the coupling joins it to the "bought" motor behind the first block. A fine pitch, 1 to 2 mm, gives small steps and a strong push; the "bought" T8 nut needs a T8 screw.
Travel: F, and the rods are free over at least F + the carriage's length + 2 mm, before the cradle begins. The plunger's rod is longer than F by the thumb plate's distance from the flange when it is empty.
Model it with the syringe full: the plunger drawn out by F and the carriage near the motor. At the end the disc stops 0.5 mm before the barrel's closed end.
Joints: screw, coupling and motor shaft turn as one, a hinge about the screw's axis, 0 to F * 360 / pitch. The carriage has a slide along the rods, away from the motor, with wide limits. The plunger is a group of its own with a joint of type "fixed", "on" the carriage.
Tie: from screw to carriage, ratio pitch / 360 in mm per degree, with the screw's axis pointing against the slide's for a right-handed thread. With several starts, pitch is the way per full turn.
Moves: the screw turns in place, and the carriage slides without turning and pushes the plunger into the barrel. One turn gives pi / 4 * B^2 * pitch.`,
  },
  {
    name: 'Valve or tap',
    words: [
      'ball valve', 'butterfly valve', 'needle valve', 'screw valve', 'globe valve', 'stop valve', 'shut off valve', 'shutoff valve', 'isolation valve', 'isolating valve', 'quarter turn valve',
      'water valve', 'hose valve', 'pipe valve', 'water tap', 'garden tap', 'kitchen tap', 'bathroom tap', 'outdoor tap', 'stop tap', 'faucet', 'stopcock', 'stop cock', 'water spigot', 'garden spigot',
    ],
    about: `Bodies: for a ball valve a body, a screwed end piece, a ball with its bore, two ring seats, a stem, its seal rings, a handle and its screw. The other kinds are further down.
Kinds: a ball valve for quick on and off, also when they only say shut-off valve; a butterfly valve for a wide pipe or air; a screw valve for a water tap, faucet or stopcock, and with a pointed tip as a needle valve for fine control.
Sizes: B is the bore, the way through, a param; work out all else from it. Below, the pipe runs along X, the stem stands along +Z, and the middle of the ball is the origin. Printed, B is 12 mm or more.
Ball: D = 1.6 * B across, with a bore B wide right through along X. In its top a slot for the stem, 0.25 * B wide, runs right across along Y, square to the bore. Its floor is at z = 0.6 * B, so that it does not break into the bore.
Body: a round chamber along X, D + 1 mm across, open at the end where the ball goes in, and with a flat end wall at x = -0.55 * B at the other, from which a hole B wide goes on out through the pipe end. The wall round the chamber is 0.25 * B thick and at least 3 mm.
End piece: a plug that screws into the open end of the chamber, with a hole B wide, its inner face at x = 0.55 * B, 0.5 * B of thread, and outside it a flange as wide as the body with a seal ring under it. Without it the ball cannot go in. Or make the body in two halves that meet square to the pipe, with 4 screws and a seal ring. Both pipe ends get a thread or a ridged pipe for a hose, about B long.
Seats: two equal rings of soft plastic, B wide inside, 1.4 * B outside and 0.2 * B thick, each in a recess of that size in the end wall and in the end piece, from 0.55 * B to 0.75 * B from the middle. The ball presses into their inner edge: cut it with a "pocket" for the ball, "gap" 0.1. Nothing else touches the ball.
Stem: 0.6 * B across. Below, a tongue 0.2 mm narrower than the slot and 0.2 mm above its floor. Over it a collar 0.8 * B across and 0.15 * B high, 0.3 mm above the ball, under a shoulder in the body, so that the pressure cannot push the stem out. It goes in from inside, before the ball, so it is no longer than 1.6 * B and ends at z = 2.2 * B. The ball then slides on, turned shut, with its slot along the tongue.
Neck: a round post on the body up to z = 1.7 * B, 1.1 * B across, with a hole for the stem 0.3 mm wider, and at its lower end a pocket for the collar, 0.4 mm wider and up to 0.3 mm above it.
Seal rings: two on the stem, between collar and neck top, each in a groove round the stem. For a ring with a cord c thick, 1.5 to 2 mm, the groove is 0.8 * c deep and 1.3 * c wide, with 1 mm or more between the grooves. Draw each ring squeezed, as a "revolve" that fills its groove out to the hole.
Handle: a hub 1.1 * B across from 0.3 mm above the neck to z = 2.2 * B, with a square hole for the square top of the stem, 0.42 * B wide, held by a "bought" screw from above. One lever, 4 to 6 * B long, lies along the pipe, +X, when the valve is open and across it when shut. It passes over body and pipe ends.
Stops: a tab on top of the neck, opposite the lever, at 225 degrees seen from above, w = 20 degrees wide, from radius 0.4 * B to 0.55 * B and 0.2 * B high. The hub has a cut in its underside round it, from radius 0.37 * B outward and 0.5 mm higher than the tab, from 124 to 236 degrees: 90 + w and a degree to spare at each end.
Joints of a ball valve: model it open. The stem has a hinge about "+Z" through the origin, 0 when open to 90 when shut. Ball, handle, seal rings and screw are groups with a joint of type "fixed", "on" the stem. Body, end piece and seats have none.
Butterfly valve: a short pipe piece B wide inside, with a round disc in it on a shaft across the pipe, through the middle. The disc is t = 0.1 * B thick, at least 3 mm, and sqrt(B^2 - t^2) - 0.4 mm across, or its edges jam as it turns. The shaft, 0.2 * B across, runs along Z through both walls, in bosses, with a seal ring at each end. The disc has a slot or flat for it and two screws, as it goes in through the pipe and the shaft from outside. Handle and stops are as above. Model it open, the disc and the lever along the pipe. One hinge about the shaft, 0 when open to 90 when shut, with disc, shaft and handle fastened together. Open, disc and shaft still stand in the stream.
Screw valve: a body with a wall inside between inlet and outlet, and in that wall a hole B wide with a raised rim, the seat, 0.1 * B wide. The water comes from below through the hole into a chamber and leaves at the side above the seat; a tap has a spout there, bent down. Over the seat and in line with it stands the spindle, 0.6 * B across. On its lower end a screw holds a soft washer, 1.4 * B across and 0.2 * B thick, that is pressed onto the seat. The chamber is at least 2 * B across and 0.6 * B high. A cap, the bonnet, screws into the body from above, over a hole wider than the washer. The spindle's thread runs in it, and above the thread a smooth part goes through a seal ring to the handle, a cross or a knob.
Joint of a screw valve: model it shut. Spindle, washer and handle are fastened together with one hinge about "+Z", up out of the body, with "rise" the pitch P, 1.5 to 3 mm, 0 when shut to 360 * 0.3 * B / P when open. The washer then stands 0.3 * B above the seat, enough for the full stream. Handle and thread have at least that much way free. Seen from above it opens anticlockwise, with a right-handed thread.
Threads of a screw valve: the ridge of the spindle is 0.3 * P deep, and the groove in the bonnet has "gap" 0.3. A deeper ridge leaves no wall between the turns of the groove, and it cannot be built. The thread that holds the bonnet has a pitch of 2 to 3 mm and the same shares.
Needle valve: the same with a cone of 10 to 20 degrees at the spindle's end instead of the washer, in a hole of 1 to 3 mm, and P 0.5 to 1 mm with "gap" 0.2 * P.
Moves: in a ball or butterfly valve a quarter turn of the handle turns ball or disc from along the pipe to across it, which shuts the way. In a screw valve several turns lift the washer off its seat.`,
  },
  {
    name: 'Telescoping pole or nested slide',
    words: [
      ...['pole', 'tube', 'arm', 'rod', 'leg', 'mast', 'boom', 'handle'].flatMap((piece) => [
        ...['telescoping', 'telescopic', 'extending', 'extendable'].map((kind) => `${kind} ${piece}`),
        ...['extends', 'telescopes'].map((does) => `${piece} that ${does}`), ...['extend', 'telescope'].map((does) => `${piece}s that ${does}`),
      ]),
      'extension pole', 'telescoping slide', 'telescopic slide', 'nested slide', 'nested tube', 'drawer runner',
    ],
    about: `Bodies: N stages, usually 2 to 5, each inside the one before it, and a clamp for each stage but the last. The first and widest is the fixed body.
Lengths: A is the length fully out, L the length of each stage, V the overlap that stays and E how far each stage stands out of the one before it when pushed in, 5 to 15 mm, to take hold of. Longest A = N * L - (N - 1) * V. Shortest = L + (N - 1) * E. So for a wanted A, L = (A + (N - 1) * V) / N.
Overlap: V is at least 1.5 times the outside width of the widest stage that slides, or the pole bends and jams when fully out.
Widths: the first stage is 0.02 to 0.1 across, its wall T 1.5 to 3 mm. The gap G between a stage and what it slides in is 0.2 to 0.4 mm on each side, and the stop's step H at least 3 * G. Each stage is 2 * (T + H + G) narrower outside than the one before it. If the last gets too thin, take fewer stages or a wider first one.
Hollow: each stage but the last is a tube with a bore 2 * T narrower than its outside, all on one axis. The last may be solid. Cut the bore from the foot up to the collar, and never leave solid material where the next stage goes.
Collar: at the mouth of each stage but the last the bore is 2 * H narrower. The next stage slides in it with G all round.
Stop: a ring round the foot of each stage but the first, 2 * H wider than the stage, slides in the wide bore with G all round. It cannot pass the collar, so the stage cannot come out. Collar and ring together are V - 0.5 mm long, so that they meet just after the slide's end. The stages go in from the foot, and a cap thinner than E may close the first one there.
Clamp: a thumb screw through the collar, a split collar with a screw across the slit, or a lever, on the mouth of the stage that holds the next one and part of its group. As modelled it is open, with G to the next stage. On a stage that slides it is no longer than E, or it runs into the mouth before it when pushed in.
Round or square: round tubes are easy to make and seal but turn in each other, so an arm that must keep its direction needs a flat or a key along each stage, with a groove for it in the collar. Square tubes cannot turn. Round their edges outside, and keep G at the corners too.
Drawer runner: the stages are C-shaped channels, nested sideways, whose lips hold the next one with G all round. The first is fixed to the cabinet, the last to the drawer and in its group. E may be 0. Of a left and a right runner, equal stages are one group.
Model it pushed in, all joints at 0: the foot of each stage is E further along than that of the one before it.
Joints: each stage but the first is a group with one slide along the axis, out of the mouth, "on" the stage before it, from 0 to L - E - V: its free length, which is the L - E inside the stage before it, minus the overlap. Write the max as that expression.
Ties: when all stages move together, as with a cord, a belt or a motor, one from the first slide to each other slide, ratio its travel / the first one's travel, so 1 for equal stages, as each slide counts from the stage that carries it. The tied slides then get wide limits. When each stage is pulled out by hand, tie nothing.
Moves: each stage slides straight out and takes all the thinner ones along. Fully out, every stage is still V deep in the one before it.`,
  },
  {
    name: 'Two-axis table or gantry',
    words: [
      ...['xy', 'x y', 'x and y', 'xyz', 'x y z', 'two axis', '2 axis', 'dual axis', 'three axis', '3 axis'].flatMap((axes) => ['table', 'stage', 'slide', 'gantry', 'plotter'].map((kind) => `${axes} ${kind}`)),
      'gantry', 'gantries', 'plotter', 'pen plotter', 'cross slide table',
    ],
    about: `Bodies: a first slide and a second one square to it, carried whole by the first one's carriage. Each has two parallel rods or rails, two end blocks, a carriage, a motor on a plate, and a lead screw with a coupling or a belt.
Table kind: the base of the second slide is fixed flat on top of the first carriage, crosswise, its middle over the carriage's middle. The second carriage is the table top.
Gantry kind, as in a plotter: two equal first slides at the left and right edges of a wide base. A foot runs on each, and a stiff beam joins the feet across the work, all one group. The second slide lies along the beam, and its carriage holds the pen or tool. Both feet are driven, by two screws tied at ratio 1 or by belts from one cross shaft.
Held: rods and screw of each slide by both of its own end blocks, each screw's nut in its own carriage, the second motor on the second slide's base and never on the fixed base.
Rods: each carriage has bores on the axes of its rods, 0.2 mm wider all round, and its screw midway between them. On "bought" linear rails, for a precise one, it is a plate screwed on top of their "bought" carriages instead.
Travel: for each slide the free length between its end blocks minus its carriage's length, less 1 mm at each end.
Room: the second slide sweeps its whole length along the whole first travel. So the first carriage's top is higher than the first end blocks, rods and motor, or the second slide is no wider than that carriage. Nothing fixed stands where its overhanging ends and motor pass.
Model it with each carriage 1 mm from the end block near its motor.
Joints: the first carriage has a slide, its screw a hinge. The second carriage has a slide and the second screw a hinge, both "on" the first carriage's group. Each screw goes from 0 to its travel * 360 / pitch, the slides get wide limits.
Ties: one for each slide, from its screw to its carriage, ratio pitch / 360 in mm per degree, with the screw's axis pointing against the slide's for a right-handed thread; for a belt pi * pulley diameter / 360.
Moves: the first carriage takes the whole second slide along, and the second carriage moves across it. A third, upright slide is built the same way "on" the second carriage.`,
  },
  {
    name: 'Windmill, fan, propeller or water wheel',
    words: [
      'windmill', 'wind mill', 'wind turbine', 'wind generator', 'pinwheel', 'fan', ...['desk', 'table', 'ceiling', 'floor', 'pedestal', 'standing'].map((kind) => `${kind} fan`),
      'propeller', 'propellor', 'impeller', 'water wheel', 'waterwheel', 'paddle wheel', 'watermill', 'water mill',
    ],
    about: `Bodies: a rotor, which is a hub with its blades and shaft, two bearings and a housing or tower that holds them. A fan also has a motor, a guard and a foot, a windmill a turning head and a tail. A bought computer fan is not built like this: give it only its square frame, its screw holes and a round opening.
Below, R is the rotor's radius to the blade tips, and a blade's angle is counted from the plane in which the rotor turns: 0 lies flat in it, 90 stands along the shaft.
Blades: 3 for a wind turbine, 4 for an old windmill, 3 to 5 for a desk fan, 2 to 4 for a propeller. Each is wide, thick and steep at the hub and narrow, thin and nearly flat at the tip, as the tip moves much faster. A flat board is no blade.
Width: 0.25 to 0.35 of R at the hub of a turbine or propeller and half that at the tip. A fan's blades are wider, 0.5 to 0.8 of R, and stay wide outward. Thickness 3 to 5 mm at the hub, 1.5 to 2 mm at the tip.
Angles at 0.2, 0.35, 0.6 and 1 of R: fan or propeller about 50, 35, 22 and 14 degrees, wind turbine 25, 15, 7 and 3.
Twisted blade: one "loft" along the blade with "ruled":false and four sections at those places, the first at the blade's start in the hub. Each is a "rect" with "w" the width, "h" the thickness, "r" 0.4 of the thickness and "angle" the angle there.
Directions: with the front at -Y the shaft lies along Y, and the first blade stands up from it, "axis":"+Z", so that "angle" is the blade's angle as it is. For a rotor that lies flat the shaft is along Z and the first blade has "axis":"+X".
All blades: model one, and give the same step "repeat":{"circle":{"count":blades,"axis":"Y","center":a point on the shaft's axis}}, with "Z" for a rotor that lies flat. Never model the others by hand.
Joined to the hub: H is the hub's radius, 0.12 to 0.25 of R, W and A the blade's width and angle at the hub. The blade starts sqrt(H^2 - (W * cos(A) / 2)^2) - 1.5 mm from the axis, so that its corners also go into the round hub, and outside the bore for the shaft. If that is too deep, make the hub wider or the blade narrower there. The hub is at least W * sin(A) + 4 mm long, with the blades at the middle of its length.
Shaft: 5 to 10 mm across, fixed in the hub, by a flat or as one piece with it. It runs in two bearings, at least three of its diameters apart, in the housing behind the rotor, 0.2 mm of room round a plain one. A collar behind the rear bearing keeps it in. When a motor drives the hub directly, its shaft carries the rotor and there are no other bearings.
Room: the blades reach W * sin(A) / 2 in front of and behind their middle. Leave 1 to 2 mm between hub and housing, at least 5 mm between the blades and anything behind them, such as the tower, and more for long ones, as they bend. The shaft's axis is at least R + 10 mm above the base. From the tips to a guard 5 to 10 mm, to a close duct 1 to 2 mm. Count it from the corners of a wide tip, which reach sqrt(R^2 + (tip width / 2)^2).
Guard, for a fan: a cage in two halves round the whole rotor, 5 to 10 mm clear of it at the front, back and tips. Each half has rings and bars that cross and run into each other, with openings of at most 12 mm, better 8, so that no finger gets in. The back half is fixed to the motor housing and has a hole there for the shaft; the front half comes off, with clips or screws at the rim. The halves meet at the largest ring.
Desk fan: a heavy foot 0.8 to 1.2 of R across, a stem, and a fork that holds the motor housing on a level pin, so that the head tips.
Windmill: the rotor is in front of the tower, on the side the wind comes from. The head holds the bearings and turns on the tower: a pin under it, 10 mm or thicker and 20 mm or longer, in a bore with 0.3 mm of room. A flat upright tail behind it, on an arm about R long, turns it into the wind. The tower narrows upward and stands on a base about R across or more.
Water wheel: no twist. Two equal rims or discs on one axle, with 8 to 16 flat paddles between them, "rect" boards that point to the axle and go 1 mm into both rims, one modelled and repeated in a circle. For water from above they are slanted buckets with a closed drum inside. A bearing post stands on each side, 2 mm clear, and the wheel is 3 to 5 mm clear of its trough.
Impeller: a disc with a hub and 5 to 8 upright vanes on it, 1.5 to 3 mm thick, each a curved strip from the inlet to the rim that leans back against the turning, one modelled and repeated in a circle. The vanes go 0.5 mm into the disc. The housing is 0.5 to 1 mm clear of their upper edges, open in the middle for the inlet, with a channel round the rim that widens towards the outlet.
Joints: hub, blades, shaft and collar are one group with one hinge along the shaft, -360 to 360 degrees; the blades get none of their own. A windmill's head with its tail is a group with a hinge about "+Z" on the tower, -360 to 360, and the rotor is "on" it. A desk fan's head, with housing and guard, is a group with a hinge on the level pin, about "-X" so that positive looks up, -15 to 30, and the rotor is "on" it. A motor or bought bearing is "fixed", "on" the group that holds it.
Which way: blades as above, turned about "+Y", blow to the front, -Y, as a fan does. Wind from the front turns them about "-Y". A flat rotor turned about "+Z" blows down and lifts.
Ties: none when the motor or a hand turns the shaft. Gears or a belt to a crank or generator get theirs.
Moves: the rotor turns freely all the way round, and no blade touches guard, tower or housing, also when the head turns or tips.`,
  },
  {
    name: 'Winch, hoist or crane',
    words: ['winch', 'hoist', 'crane', 'cable drum', 'rope drum', 'windlass', 'block and tackle', 'pulley hoist'],
    about: `Bodies: a frame, a drum on its shaft with a crank or motor, a ratchet or worm that holds the load, a rope and a hook. A crane also has a base, a tower that slews on it, and a boom with a pulley at its end.
Drum: a round core, 0.08 to 0.12 across and as long as it is wide, between two flanges 1.5 to 1.8 times as wide, all one body with the shaft. The turns of rope on it are part of the core's width.
Held: the shaft in round holes in two side plates, one on each side of the drum, 0.2 mm wider all round, with a collar outside one plate. The plates clear the flanges by 0.5 to 1 mm.
Drive: a crank outside one plate, its arm 1.5 to 2 times the drum's width long, fixed on the shaft, or a motor on that plate with its shaft in the drum.
Hold: a ratchet wheel fixed on the shaft between plate and crank, its pawl on a pin in the plate, with winding up as the free way; or a worm on the crank's or motor's shaft and its wheel on the drum's, with 1 start. Without one of them the load turns the drum back.
Boom: two parallel bars 1 long, joined by crosspieces below the rope. Its hinge pin sits in two cheeks of the tower, about 0.2 from the rear end. The drum is between the bars behind that pin and so balances the boom, high enough that drum and crank clear the tower when the boom is up.
Pulley: a disc 0.08 to 0.12 across between the ends of the bars, on a pin fixed in both, with a groove 1 mm wider than the rope and at least twice as deep as it is thick. Hubs or spacers keep it in the middle, in line with the drum.
Tower: a round plate on the base with a pin down its middle into a hole in the base, and the two cheeks. A crane that need not slew has the cheeks on the base.
Hook: a block with the hook under it, below the front of the pulley, where the rope comes down. At its highest it stays 3 to 5 mm below the pulley.
Rope: a solid "tube" about 1 mm thick, in groups of its own, never in that of the drum or hook. It stays 0.2 to 0.5 mm clear of drum, groove and all else: that is no collision, and near enough to count as held. One piece, group "rope", goes straight from the top of the drum to the top of the pulley, with a "fixed" joint "on" the boom. The other, group "drop", starts 0.5 mm further, bends over the front of the pulley and hangs down into the hook block at its lowest.
Rope and hook: a step cannot get shorter, so the block has a hole for the rope right through, 0.5 mm wider all round, and the hook's shank stands beside that hole. The block then runs up along the rope, whose end shows below it.
Model it with the boom level or at its lowest and the hook at its lowest, all joints at 0.
Joints: the drum with its shaft, crank and ratchet wheel is one group with one hinge, "on" the boom, from 0 to travel divided by the tie's ratio. The pulley has a hinge "on" the boom. The tower has a hinge about "+Z", the boom one about its pin, 0 to 45, "on" the tower. "drop" has a hinge about the pulley's axis, "on" the boom, and the hook a slide along "+Z", "on" "drop". With the boom toward +X the axes of boom, drum and pulley are "-Y", so that lifting is positive, and that of "drop" is "+Y". All that are taken along get wide limits.
Ties: from drum to hook, ratio pi * drum diameter / 360 in mm per degree. From drum to pulley, drum diameter over pulley diameter. From boom to "drop", ratio 1, which keeps rope and hook upright while the boom tilts.
Loose pulley at the hook: the rope goes down, round a second pulley in the hook block and up again to an eye on the boom. The hook then goes half as far and lifts twice as much: ratio pi * drum diameter / 720. Draw both straight runs, one on each side of that pulley, and leave out the bend under it.
Winch alone: base, two side plates, drum, crank and ratchet. The rope leaves the drum straight to the hook, whose slide points along it to the drum. No boom, pulley or tower. A hoist hangs such a frame from a bracket, with the rope going straight down.
Gantry or tower crane: the beam does not tilt. A trolley with the winch, or with the pulley, has a slide along it, and the hook's slide is "on" the trolley.
Moves: turning the drum winds the rope up and lifts the hook while the pulley turns along. Slewing takes tower, boom, drum and hook round together, and raising the boom takes the drum, pulley and hook along.`,
  },
  {
    name: 'Clutch or brake',
    words: [
      'clutch', 'dog clutch', 'jaw clutch', 'friction clutch', 'plate clutch', 'disc brake', 'disk brake', 'drum brake', 'shoe brake', 'band brake', 'brake caliper', 'brake calliper',
    ],
    about: `Bodies: for a dog clutch two shafts, a fixed hub, a sliding hub, a lever with a fork and a frame; for a disc brake a disc on its shaft, a caliper, two pads, a lever and a frame. The other kinds are further down.
Kinds: a dog clutch joins two shafts without slip, but only at rest or slowly; a friction clutch also joins them while one turns. A disc brake is the usual brake, also when they only say brake caliper; a drum brake is closed all round; a band brake suits a winch drum.
Sizes: g is the gap between pad and disc, shoe and drum or the tips of the jaws, a param; work out every way from it. It is 0.5 to 1 mm in a brake and 1 to 2 mm in a clutch. All shafts below run along X, and heights and radii are from the shaft's axis. Model everything apart, with g open and all joints at 0.
Held: each shaft in round holes in the frame, 0.2 mm wider all round, with a collar so that it cannot slide. In a clutch the two shafts are in line, each in two walls of its own, and their ends never touch.
Dog clutch: two equal hubs, 0.3 across and 0.2 long, on shafts 0.1 across. On the faces that look at each other stand N = 3 or 4 jaws each, h = 0.06 high, from 1 mm outside the shaft to the hub's rim. Each jaw is 180 / N - 3 degrees wide and stands opposite a space of the other hub, half a pitch, 180 / N, round from its jaws. The tips are g apart.
Fixed hub: on the -X side, one body with the first shaft, which ends level with the floor between its jaws.
Sliding hub: a group of its own with a hole 0.2 mm wider all round than the second shaft, which ends level with the floor between its jaws as modelled. A key 0.25 of the shaft wide, in the group of that shaft, runs along it and stands out by 0.12 of the shaft. Its slot in the hub is 0.2 mm wider all round and goes right through. The hub goes h + g - 0.5 mm towards the fixed one, and more than half its length stays on the shaft.
Fork: round the end of the sliding hub away from the jaws runs a groove, 0.06 wide and 0.05 deep. The lever hangs over it on a pin across the frame, along Y, q = 0.35 to 0.5 above the shaft. Below the pin it parts into two arms, 1 mm clear of the hub on both sides, each with a round peg into the groove at the shaft's height, 0.2 mm thinner than the groove is wide and 1 mm off its floor. The hub cannot get between pegs that are part of the arms, so each peg is a pin pushed in from outside through a hole in its arm, a group of its own with a joint of type "fixed", "on" the lever. The handle goes up from the pin.
Joints of a dog clutch: each shaft has a hinge about "+X". The sliding hub has a slide along "-X", "on" the second shaft, with wide limits. The lever has a hinge about "+Y" through its pin, 0 to 180 * (h + g - 0.5) / (pi * q).
Tie: from lever to sliding hub, ratio pi * q / 180 in mm per degree. None between the shafts, as they turn together only when the jaws are in; turned alone then, one runs into the other. Show it with a "motion", always in this order: the first shaft turns alone to 360, the second alone to 360, the lever slides the hub in, then both shafts turn "together" to 720 in the same time. A shaft that first turns after the lever is taken to turn alone with the jaws in, and hits. Both shafts get -720 to 720, and each "to" is a plain number, also the lever's: work it out.
Friction clutch: a flywheel plate, 0.5 across, fixed on the first shaft, and a pressure plate as wide on a key of the second, with a ring of lining 0.02 thick, at least 2 mm, on one of them. A coil spring round the second shaft, between the plate and a collar on that shaft, presses the plates together, with "to" the plate's group. A lever with a fork in a groove of the plate's hub, as above, pulls them g apart. Here 0 is pressed, with 0.05 mm between the faces: the plate slides along "+X", "on" the second shaft, and the lever turns about "-Y" from 0 to 180 * g / (pi * q). With more plates, every other one is keyed to the drum round them and the rest to the shaft.
Disc brake: the disc is 0.75 across and 0.03 thick, at least 3 mm, with a hub 0.2 across, one body with its shaft. It turns between the walls of the frame, 2 mm clear all round.
Caliper: a U upside down over the rim of the disc, 0.3 wide, screwed to the frame and never to the disc. Its two cheeks reach from 0.18 to the bridge, each c = 2 * g + 1 mm off the disc, and the bridge that joins them runs from 2 mm outside the rim to 0.1 above it. So it straddles the rim and touches it nowhere.
Pads: two blocks, one on each side of the disc, 0.2 wide, from 0.21 to 0.35 high up, inside the rim, and 0.06 thick, at least 2 * c. Each sits in a pocket of its cheek, 0.2 mm wider all round, with its back on the floor of the pocket and its face g off the disc. A round pin on its back, 0.05 across, goes out through a hole in the 0.04 thick floor and ends in a head with a domed end. A coil spring round the pin, between cheek and head, pulls the pad back.
Lever: a round bar along X through a hole in the bridge, with an arm at each end that hangs down outside the cheek, over the head of the pin. The inner face of each arm has a ramp, 0.2 mm off the head, that gets g thicker over 30 degrees round the bar, so that both pads are pressed at once. One arm goes on up as the handle and the other is screwed on.
Joints of a disc brake: disc and shaft have one hinge about "+X", -360 to 360, tied to nothing. The pad on the -X side slides along "+X" and the other along "-X", both towards the disc, with wide limits. The lever has a hinge about its bar, 0 to 30. Without a lever, one pad has the limits 0 to g - 0.05.
Ties: from lever to each pad, ratio (g - 0.05) / 30, so that they stop just short of running into the disc. Without a lever, from one pad to the other, ratio 1.
Drum brake: the drum is a cup, one body with its shaft, open towards a fixed back plate that is 1 across and 1 mm off its rim. R = 0.45 is its inner radius and the wall 0.04 thick; g is at most 0.02 * R. Shoes, pins, cam and spring all sit on the back plate, and nothing but the shaft touches the drum.
Shoes: two mirrored half rings, 0.35 * R wide along the shaft, from radius 0.6 * R to R - g, each cut off flat 0.08 * R + 0.2 mm from the middle plane between them. The outer 0.06 * R is lining. Each turns on its own pin in the back plate, 0.1 * R thick, 0.18 * R to the side and 0.68 * R below the shaft.
Cam: a flat bar between the upper ends of the shoes, 0.75 * R above the shaft, 0.16 * R thick and 0.3 * R high, standing upright at 0. Its round shaft goes out through the back plate to the lever, all one group. A coil spring along Y, 0.45 * R above the shaft and 0.12 * R across, pulls the shoes together, in the group of one shoe and with "to" the other.
Joints of a drum brake: the drum has a hinge about "+X", -360 to 360, tied to nothing. The shoe on the +Y side has a hinge about "-X" through its pin and the other about "+X", so that both spread as the angle grows, with wide limits. The cam has a hinge about "+X", 0 to 725 * g / R degrees.
Ties: from cam to each shoe, ratio 0.11. The shoes then all but reach the drum.
Band brake: a steel band lined inside, g off a drum nearly all round, one end on a pin in the frame and the other on a short lever that pulls it tight. A band cannot bend here, so make it two stiff half rings on one pin beside the drum, p from its axis, parted by 4 * g on the far side. Each has a hinge about that pin, 0 to 57 * g / p degrees, towards the drum, and the lever a tie to each.
Moves: the disc, the drum and each shaft turn freely when the lever is at 0. The lever moves the pads, the shoes or the sliding hub only as far as the gap, plus the height of the jaws in a dog clutch, and springs bring pads and shoes back.`,
  },
  {
    name: 'Wheels on axles',
    words: ['toy car', 'toy truck', 'model car', 'cart', 'wagon', 'trolley', 'wheels on an axle', 'wheel and axle', 'wheels and axles'],
    about: `Bodies: a body, two axles and four wheels, two fixed to the ends of each axle; with steering also two uprights and a tie rod.
Body: a car's shell, or a cart's open box or flat bed with a handle. Its underside is above the ground by 0.2 to 0.4 of a wheel's width across, or higher than the axles when they run in blocks under the floor.
Axles: straight round rods, parallel, level and square to the direction of travel, 0.5 to 0.7 apart and 3 to 6 mm across. Each runs right across the body and out on both sides.
Held: each axle in round holes through both side walls, or in two bearing blocks under the floor, on the axle's own axis and with 0.2 to 0.4 mm of room all round. Cut the holes through everything the axle passes.
Wheels: discs 0.15 to 0.3 across and 0.06 to 0.12 thick, centred on the axle's axis. The axle's end reaches at least half the wheel's thickness into it with no gap, so that wheel and axle overlap and nothing hangs loose.
Side gap: 0.5 to 1 mm between wheel and body, or a collar on the axle there, wider than the hole, so that the wheel does not rub and the axle cannot slide out.
Ground: all wheels reach below the body and touch one plane. So each axis is half its own wheels' width above that plane, also when front and rear wheels differ in size.
Arches: where the body reaches over a wheel, cut a round space about the axle's axis, at least 2 mm larger than the wheel all round and 1 mm deeper than its inner face. No part of the body is left inside the wheel.
Steering: the front wheels then share no axle. Each turns on its own short stub axle, fixed in an upright that turns about a vertical pin in the body, close to the wheel's inner face. An equally long arm points back from each upright, and the tie rod joins the ends of the two arms, as long as the pins are apart. The front arches also clear the wheels when they are turned.
Joints: each axle with its two wheels is one group with one hinge along the axle's axis, -360 to 360 degrees, both axes pointing the same way. The wheels get no joints of their own. With steering, each upright has a hinge about its vertical pin, -30 to 30, and carries its front wheel, which has its own hinge along the stub axle, "on" the upright. The tie rod has a hinge about the end of the left arm, "on" the left upright, with wide limits.
Ties: none without steering. With it one pin, groups tie rod and right upright, at the end of the right arm.
Moves: an axle and its two wheels turn together while the body stands still. Turning one upright takes the other along by the same angle through the tie rod, which stays square to the direction of travel.`,
  },
  {
    name: 'Vehicle on tracks',
    words: [
      ...['robot', 'vehicle', 'tank', 'digger', 'excavator', 'chassis'].flatMap((thing) => [
        `tracked ${thing}`,
        ...[thing, `${thing}s`].flatMap((one) => ['on', 'with', 'with two', 'that runs on', 'that drives on', 'that moves on'].map((how) => `${one} ${how} tracks`)),
      ]),
      'tracked rover', 'tracked crawler', 'tracked undercarriage', 'crawler undercarriage', 'digger undercarriage', 'digger s undercarriage', 'excavator undercarriage', 'excavator s undercarriage',
      'tank track', 'tank tread', 'crawler track', 'crawler robot', 'caterpillar track', 'caterpillar tread', 'caterpillar drive', 'rubber track', 'track drive', 'bulldozer',
    ],
    about: `Bodies: a hull and, on each side of it, one track, a driving sprocket at one end, an idler at the other and 3 to 6 road wheels in between, each on an axle of its own. A motor for each side sits in the hull. Fractions are of the length over the tracks.
Hull: a closed box or tub between the tracks, 0.35 to 0.45 wide, its underside 0.06 to 0.1 above the ground. On top is what the vehicle is for: a flat deck, a cabin, a digger's arm or a sensor.
Wheels: sprocket and idler 0.16 across where the track lies, road wheels 0.12, all alike. Each has a seat for the track, 1.05 to 1.15 of the track's width, between two rims at least 1 mm thick. The rims keep the track from running off sideways. They stand out past the seat by half the track's thickness, so that they never touch the ground.
Places: all wheels of a side lie in one plane. Sprocket and idler are 0.8 apart. The road wheels stand evenly between them, 0.16 from one to the next with four of them, so that the rims clear each other. Their seats all touch one level line, the track's thickness above the ground. The seats of sprocket and idler end 0.05 higher, so that the track rises at both ends and climbs over things. Where the upper run is long and would sag, one or two small rollers carry it from inside.
Track: 0.1 to 0.15 wide and 0.02 thick, at least 1.5 mm. One extrude of one "belt" shape round all the wheels of its side, in the order sprocket, road wheels from that end to the other, idler, then the rollers above on the way back. Each has the middle and the seat diameter of the real wheel. It is as deep as the track is wide and has a group of its own without a joint: it stays where it is while the wheels turn.
Sprocket: make it smooth, as a tight rubber track grips it. When they ask for teeth, they stand out from the middle of its seat by half the track's thickness. Then cut a channel for them in the track: a "cut" in its group with the same "belt" shape but "t" 0.6 of the track's, a little wider than the teeth.
Held: the sprocket is fixed on a shaft that turns in the hull's side wall, in two bearings or a boss at least twice as long as the shaft is wide, with the motor behind it. Idler and road wheels turn with 0.2 mm of room all round on axles that stand fixed in the side wall, 0.03 to 0.05 across, with a screw head or clip at the outer end that keeps the wheel on. The wall is thick there or has a boss, as each axle is held at one end only.
Tightening: the idler's axle sits in a level slot in the side wall, 0.04 to 0.06 long, and is clamped by a nut. A screw along the slot pushes it away from the sprocket. Model it in the middle of the slot and give it no joint of its own: it is only set once.
Room: 0.02, at least 2 mm, between the hull's side and the nearest edge of track and rims. A deck or mudguard that reaches over the track stays 0.03, at least 3 mm, above it. Nothing of the hull is inside the loop but the axles and their bosses.
Steering: there is none but the two sides. The part of the track on the ground, from the first road wheel to the last, is at most 1.5 times as long as the middles of the two tracks are apart, or the vehicle hardly turns.
Joints: one hinge for each wheel and roller about its own axle, with the wheel as its group. All axes point the same way, on both sides. Each sprocket goes from -360 to 360, every other wheel from -360 to 360 times its ratio.
Ties: on each side one from the sprocket to each other wheel of that side, ratio sprocket diameter over wheel diameter, both where the track lies. No tie between left and right.
Moves: each sprocket takes the track and all wheels of its side round, the smaller ones faster, while the other side stands still. Both sides alike go straight on, one faster than the other makes a bend, and one forward with the other backward turns it on the spot.`,
  },
  {
    name: 'Stand that folds flat',
    words: ['phone stand', 'tablet stand', 'laptop stand', 'folding stand', 'foldable stand', 'stand that folds', 'book stand', 'easel'],
    about: `Bodies: a base plate with a lip, a back rest, a strut and two hinge pins, when it has to fold.
Not folding: a stand that need not fold is one fixed piece without joints: a base, a leaning back and a lip. Do not give it hinges, a strut or notches that nobody asked for.
Sizes: R is the back rest from its hinge to its top, 0.75 to 0.85, T the thickness of rest and strut, 0.04 to 0.06 of R, and G the gap around what moves, 0.3 to 0.5 mm. The rest is 0.5 to 0.8 of R wide.
Base: a plate as long as the shelf, the rest and a border together, about 2 * T thick. The recess in its top is T + G deep and G larger all round than the folded rest, with a dent at the edge for a finger.
Lip: across the front of the base, as high as the device is thick or a little more, with a gap in the middle, 12 to 20 mm wide, for a cable. The shelf between lip and rest is as deep as the device is thick, plus 2 mm. Only the lip stands above the base when folded.
Back rest: a plate that fills the recess, hinged at its front end, just behind the shelf. A window through its middle takes the strut.
Hinge: 3 or 5 knuckles, T across, that alternate between base and rest with G between them, and one pin through all of them, held in the base. Its axis is halfway up the folded rest. The rest is cut back by T / 2 + G around the base's knuckles, and the recess leaves G around its own.
Strut: a bar in the window, T thick, with round ends, hinged on a pin across the window at P = 0.42 * R from the rest's hinge. From that pin to the middle of its foot it is S = 0.47 * R long and points to the top of the rest when folded. The window ends G past the foot, and starts 2 * T before the pin, or the opened strut runs into its edge.
Notches: 3 to 5 grooves across the floor of the recess, T / 2 deep, for a lean of 55 to 75 degrees from the base, which is the usable range. For a lean A the middle of the foot is D = T / 2 + G below the rest's hinge and sqrt(S^2 - (P * sin(A) + D)^2) + P * cos(A) behind it. Each notch reaches T / 2 + G behind that point, with a steep back wall that stops the foot, and 0.7 * T + G in front of it. Leave at least 1 mm of floor below.
Joints: all hinge axes are parallel, across the width. Model it folded, all joints at 0. Rest and strut are each a group with its own hinge. With the front at -Y, the rest turns about "+X", 0 to 90. The strut is "on" the back rest and turns the other way, about "-X", by A plus the angle whose sine is (P * sin(A) + D) / S: about 109, 127 and 145 degrees for a lean of 55, 65 and 75. Its max is the one for the steepest notch.
Ties: none, as the foot is free until it drops into a notch. Send a {"motion"} instead: the rest to 90, then the strut to its angle, then the rest back to the lean, which lowers the foot into its notch. The other way round the strut runs into the base.
Moves: the rest swings up and carries the strut, the strut swings out behind it, and its foot stands in a notch. Folded flat, rest and strut lie within the thickness of the base and nothing may run through anything else.`,
  },
  {
    name: 'Tripod or stand with adjustable height',
    words: [
      'telescoping', 'telescopic', 'that telescopes', 'telescope tube', 'telescope pole', 'tubes that slide into each other',
      ...['extendable', 'extendible', 'extending', 'extensible'].flatMap((kind) => ['stand', 'stick'].map((thing) => `${kind} ${thing}`)),
      'adjustable height', 'height adjustable', 'adjustable in height', 'tripod', 'monopod', 'selfie stick', 'trekking pole', 'mic stand', 'microphone stand', 'music stand',
    ],
    yields: ['Telescoping pole or nested slide', 'Scissor lift', 'Scissor jack', 'Desk lamp with parallel arms'],
    about: `Bodies: two or more tubes, each inside the next larger one, a collar at the open end of every tube but the smallest, and a lock in each collar. A stand also has a foot and something on top, a tripod a hub and three such legs.
Sizes: V is the overlap that stays at full length, at least 1.5 times the outside of the smaller tube of the two, H the height of a collar, 8 to 15 mm, G the gap all round, 0.2 to 0.4 mm, and E the reach of the stop, 1 to 1.5 mm.
Tubes: the largest is 0.15 to 0.35 of the pole's shortest length across, walls 2 to 3 mm. Each smaller one is 2 * (E + 2 * G) less across than the bore around it. All share one axis. Square tubes, or a flat along round ones, keep them from turning.
Hollow: the bore of each larger tube is really cut out, from its open end down to where the smaller one ends when it is pushed in, with G to spare. A solid tube, or a bore that is too short, blocks the slide.
Collar: the last H of the larger tube, one piece with it, 4 to 6 mm thicker outside. Inside it narrows to a lip, G wider all round than the smaller tube. It is the upper guide, and in a real one it is screwed or glued on after the smaller tube is in.
Foot: the lower end of the smaller tube, V - H - 0.5 mm long, is thicker: G smaller all round than the bore it runs in. It is the lower guide and the stop: at full length it comes up under the lip, so the tubes cannot come apart.
Pushed in: each smaller tube stands out by its own collar, 0.5 mm above the collar below it. The smallest has a cap or top plate there instead.
Lock, one for each pair of tubes, in the collar of the larger one, as the foot never gets there:
- Clamp screw: a screw of 4 to 6 mm through the side of the collar, square to the tubes, with a knob outside, 10 to 25 mm across, its tip 1 mm off the smaller tube when loose. A knob wider than H stands further out than the collar of the next larger tube, or it cuts into that. Knobs of neighbouring collars point to opposite sides.
- Spring button: a round button of 5 to 8 mm on a bent leaf spring in the foot of the smaller tube, that snaps into a row of holes along the larger one, G wider all round and 15 to 30 mm apart, all below the collar. The travel is a whole number of these steps, and the tubes must not turn. Model the button pressed in, inside the bore, or it runs into the wall between the holes.
- Split collar: a slot of 1 to 2 mm through one side of the collar and its lip, with an ear on each side of it, and a screw with a knob or a lever across the ears that squeezes the collar onto the smaller tube.
Held: the largest tube stands in the base or hangs in the hub. Each smaller one is held by the one around it, by its foot and by the lip. Foot, collar and cap are in the group of their tube.
Joints: model it pushed in, all joints at 0. Each smaller tube is a group with one slide along the axis, out of the open end, "on" the group of the next larger tube; for the first that is the fixed body. From 0 to an expression of the sizes, never a number worked out by hand: "max" is length of the larger tube with its collar - V - distance between the closed-side ends of the two tubes when pushed in. A clamp screw is a group with a hinge about its own axis and "rise" its pitch, "on" the tube whose collar it is in.
Ties: none, as each tube is pulled out and locked by itself.
Stand: the largest tube below, upright on a base 0.4 to 0.6 of the full height across, the top plate on the smallest.
Tripod: a hub with three pairs of ears, 120 degrees apart. The largest tube of each leg is above, on a pin in its ears, with its open end down, and the smallest ends in a rubber foot. Model the legs hanging straight down side by side, with room between their collars and knobs. Each leg has a hinge about its pin, from 0 to between 20 and 30 degrees outward, and its tubes slide along "-Z", the first "on" that leg. A stop on the hub holds the leg there. A centre column is one more tube that slides in the hub, with its own lock.
Moves: each tube slides straight out of the one around it and takes all smaller ones along, until its foot meets the lip. The full length is the shortest one plus the travel of every slide.`,
  },
  {
    name: 'Box with a hinged lid',
    words: ['hinged lid', 'hinged box', 'lid with a hinge', 'pill box', 'jewelry box', 'jewellery box'],
    about: `Bodies: a hollow box, a hollow lid and a hinge pin.
Box: open at the top, walls and floor 1.6 to 2.5 mm thick. Its rim is the parting line, where the lid rests on it.
Lid: the same outline and walls, open at the bottom, 0.2 to 0.5 of the whole height.
Axis: along the back edge, level with the parting line and behind the back wall by the knuckles' radius plus 0.3 mm. There the lid turns past 90 degrees without running into the box. An axis inside the wall or below the rim jams it.
Knuckles: tubes round the axis, 5 to 8 mm across, 3 or 5 in all, alternating between box and lid with 0.2 to 0.4 mm of room between their ends. The box has both outer ones. A short web as long as its knuckle joins each to its own back wall: the box's stay below the parting line, the lid's above it.
Pin: a rod through all the knuckles, 2 to 3 mm across, one piece with the box or tight in its knuckles. The holes in the lid's knuckles are 0.2 to 0.4 mm wider than the pin all round.
Lip: a thin wall, 1 to 1.5 mm thick and 1.5 to 3 mm high, that stands up from the box just inside its rim and reaches into the lid, with 0.2 to 0.4 mm of room to the lid's walls all round. The lid's front edge swings back a little as it rises, so the room is more than lip height * lip height / (2 * distance from the axis to the lip's front).
Catch: a low ridge, 5 to 10 mm long, on the outside of the lip at the middle of the front, reaching 0.2 to 0.3 mm further than the room, and a groove for it in the lid's front wall, a little larger all round. The wall bends as the ridge passes. A shallow notch under the lid's front edge takes a fingertip.
Joints: box and pin are the fixed body. The lid with its knuckles is one group with one hinge on the axis, 0 when closed to about 110; with the hinge at the back (+Y) its axis is "-X".
Moves: the lid swings up and back about the pin, and leans open by itself past 90 degrees.`,
  },
  {
    name: 'Box with a snap-on lid',
    words: ['snap on lid', 'snap lid', 'snap fit lid', 'press fit lid', 'lid that snaps'],
    about: `Bodies: a hollow box and a lid.
Box: open at the top, walls 1.6 to 2.5 mm thick, with a flat rim.
Lid: a plate of the same outline, 1.5 to 2.5 mm thick, or a shallow hollow cap, that rests on the rim.
Lip: a thin wall, 1 to 1.5 mm thick and 3 to 6 mm high, that goes all round under the lid and down inside the box wall, with 0.1 to 0.3 mm of room to it. It is one piece with the lid, and thin enough to bend.
Ridge: a low, rounded or sloped bead round the outside of the lip, about halfway down, 0.8 to 1.2 mm high and reaching 0.2 to 0.3 mm further than the room. On a box with corners it runs along the straight sides only, since corners do not bend.
Groove: in the inner face of the box wall, level with the ridge when the lid is shut, with the same 0.1 to 0.3 mm of room round the ridge. At least 1 mm of wall stays behind it. For a press fit without a click, leave out ridge and groove and give the lip 0.1 mm of room or less.
Notch: a shallow cut in the box's rim at the middle of the front, 10 to 15 mm wide and 1 to 2 mm deep, outside the lip, so that a fingernail gets under the lid.
Joints: the box is the fixed body. The lid with its lip and ridge is one group with one slide along "+Z", from 0 when shut to the lip's height plus 10 to 20 mm. No hinge.
Moves: the lid comes straight up and off without turning. The lip bends in as the ridge leaves the groove.`,
  },
];

// "Clicks into three positions" and the like all become "clicks into place": one pattern, as a word for each would make every lookup slow.
// With "that" in the name it stays whole in "add a lever that clicks into place".
const CLICKS = new RegExp(` (that |which )?click(?:s|ing)? (?:into|in|at|between) (?:places?|(?:(?:set|fixed|different|several|each|its|two|seven|nine|${MORE.join('|')}|\\d+) )?positions?)(?= )`, 'g');
const plain = (text) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `.replace(CLICKS, (_, that) => ` ${that ? 'that ' : ''}clicks into place`);

const byWord = new Map(MECHANISMS.flatMap((mechanism) => mechanism.words.map((word) => [word, mechanism])));

// Whole words, singular or plural, also "gearboxes". Longer names go first, so that "ballpoint pen"
// is one mention and not two, and "scissors jack" is no mention of scissors.
// "Robot" has to be all there is: a robot vacuum or a mowing robot has no arm. A gantry crane is no table.
// A paper crane is a bird, and to crane a neck or hoist the sails takes no machine.
// The hand of a humanoid robot is a robot hand, and a stand for a robot dog has no legs that walk.
// A gimbal joint is a universal joint.
// A gyro sensor is a chip, and a stand for a joystick is no joystick.
// Car steering is not a car steering wheel, and a Land Rover is only the name of a car.
// A robot with differential drive has a motor for each wheel and no such gears.
// A post hole digger is a hand tool.
// A toy car that steers is a car that steers.
// The iris of an eye and the flower are no mechanism.
// A clockwork toy is wound up and has no pendulum, and a quartz movement is bought whole.
// A holder for a pump is no pump.
// A lid or battery that clicks into place is a snap fit, and who clicks stop uses a computer.
// The pantograph on the roof of a train takes current from a wire and copies nothing.
// A water pump with a piston is a piston pump, not a gear pump.
// A head for a tripod is no tripod, nor is a tripod mount. A telescopic sight is an optic.
// A stand for an umbrella has no ribs.
// To make the dial lock in place is to stop it, and takes no combination.
// A nutcracker is also a wooden soldier and a ballet, and a holder for a garlic press presses nothing.
const STEERS = '(?! (?:with steering|that steers|steering|suspension)(?! wheel))';
const TRIPOD = '(?<! (?:(?:for|on|onto|to) (?:an?|the|any)(?: \\w+)?|my|your) )tripod(?! (?:head|mount|adapter|plate|screw|thread|socket))';
// Most fans that are talked about are bought ones, to be held or covered, and "the fan" is often one that is running
// in the room. A paper fan has no blades that turn. Blades for a fan are part of one.
const HELD = '(?<!(?<! (?:blades?|rotor|motor)) (?:for|on|onto|to|hold|holds|holding|fit|fits) (?:an?|the|any|this|that|my|your)(?: \\w+){0,2} )';
const NOT_ROTOR = '(?!s? (?:mounts?|mounting|covers?|brackets?|holders?|holes?|openings?|vents?|gril(?:l|le)s?|guards?|shrouds?|ducts?|housings?|cases?|box|boxes|frames?|filters?|adapters?|plates?|clips?|screws?|controllers?|belts?|shafts?|of|out|them|it out) )';
const BOUGHT = '(?<! (?:the|my|your|not an?|\\d*mm|pc|computer|laptop|case|cpu|gpu|cooling|paper|folding|hand|hand held|handheld) )';
const IN_COMPUTER = '(?!s? (?:in|inside|on|from) (?:an?|the|my|your|this) (?:pc|computer|laptop|printer) )';
const SNAPS = '(?<! (?:lid|cover|cap|case|box|battery|batteries|panel|half|halves|part|parts|piece|pieces|lids|covers|caps|panels) (?:that )?)';
const HOLDS = '(?:stand|holder|base|foot|rack|hook|handle|grip|clip|clamp|mount|bracket|hanger|weight|cover|sleeve)s?';
const shade = (word) => `(?<! ${HOLDS} (?:for|of|on|to) (?:(?:an?|the|my|your|our)(?: \\w+)? )?)${word}(?!s? ${HOLDS} )`;
// The word comes first here, as looking back before each of so many words is slow.
const legged = (word) => `${word}(?<! ${HOLDS} (?:for|of|on|to) (?:(?:an?|the|my|your|our) (?:\\w+ )?)?${word})(?!s? (?:${HOLDS}|(?:hand|finger|arm|gripper|claw)s?) )`;
const ONLY = {
  'clicks into place': `${SNAPS}clicks into place`, 'that clicks into place': `${SNAPS}that clicks into place`,
  'click stop': '(?<! (?:i|you|we|they|to|and|then|just|please) )click stop(?! (?:button|recording|sharing) )',
  'ball catch': 'ball catch(?! (?:game|toy)s? )',
  'dial lock': 'dial lock(?!s? (?:(?:in|into) (?:place|position|each|its|any|one)|at|when|once|against) )',
  ...Object.fromEntries(['umbrella', 'parasol', 'sunshade', 'sun shade'].map((word) => [word, shade(word)])),
  'lock and key': '(?<! under )lock and key',
  robot: '(?<=^ )robot(?=s? $)',
  ...Object.fromEntries(LEGGED.map((word) => [word, legged(word)])),
  gimbal: 'gimbal(?! joint)',
  ...Object.fromEntries(MECHANISMS.find((mechanism) => mechanism.name === 'Gyroscope, gimbal rings or joystick').words.map((word) => [word, `${shade(word)}(?!s? (?:sensor|chip|module|board|port|button)s? )`])),
  gantry: 'gantry(?! cranes? )',
  crane: '(?<! (?:paper|origami) )crane(?! (?:my|your|his|her|their|the|fly|flies) )',
  hoist: 'hoist(?! (?:it|them|the|this|that|my|your) )',
  rover: '(?<! (?:land|range) )rover',
  'toy car': `toy car${STEERS}`,
  'model car': `model car${STEERS}`,
  digger: '(?<! hole )digger',
  differential: 'differential(?! (?:drives?|equations?|pressures?) )',
  fan: `${BOUGHT}${HELD}fan${NOT_ROTOR}${IN_COMPUTER}`,
  pantograph: '(?<! (?:train|tram|railway|locomotive|trolley|bus) )pantograph(?!s? (?:of|on|for|from) (?:an?|the|my) (?:\\w+ )?(?:train|tram|locomotive|trolley|bus)s? )',
  iris: '(?<! (?:eye|eyes|his|her) )iris(?! (?:flowers?|scanners?|recognition|of (?:an?|the|my|your) eyes?) )',
  clockwork: '(?<! like )clockwork(?! (?:toy|car|train|mouse|robot|motor)s? )', 'clock movement': '(?<! (?:quartz|battery) )clock movement',
  ...Object.fromEntries(['can crusher', 'garlic press', 'juice press'].map((word) => [word, shade(word)])),
  nutcracker: `${shade('nutcracker')}(?!s? (?:dolls?|soldiers?|figures?|ballet|suite|king|prince) )`,
  tripod: TRIPOD, telescopic: 'telescopic(?! (?:sight|lens))',
};
// An engine cover or a mount for a car engine is no engine. "Inline four" alone is one, "inline 4 pin header" is not.
const BESIDE = '(?:cover|mount|mounting|bracket|stand|hoist|crane|holder|guard|hood|bay)';
const engine = (word) => `${word}(?<! ${BESIDE}s? (?:for|on|to|of) (?:\\w+ ){0,3}${word})`
  + (INLINE.includes(word) ? '(?=(?:e?s)? (?:$|with |for |that ))' : word === 'v twin' ? '(?! engine)' : word.endsWith('engine') ? `(?! ${BESIDE}s? )` : '');
const pattern = (word) => ONLY[word] ?? (/ fan$|^propell/.test(word) ? `${HELD}${word}${NOT_ROTOR}` : VALVES.has(word) ? valve(word) : BRAKES.has(word) ? brake(word) : SWITCHES.has(word) ? pressed(word) : /\bengine\b|^inline |^v twin$/.test(word) ? engine(word) : word.replace(/steering$/, '$&(?! wheel)').replace(/ pump$/, '$&(?! (?:holder|mount|bracket|stand|hanger)s? )').replace(/^(?:water|oil|fuel) pump/, '$&(?! with (?:a )?piston)'));
// A bracket for a valve or an adapter for a tap is neither.
const FITTING = '(?:holder|mount|bracket|stand|hanger|cover|adapter|adaptor|connector|aerator|extender|handle|knob|key)';
const valve = (word) => `${word}(?<! ${FITTING}s? (?:for|on|onto|to|of) (?:\\w+ ){0,3}${word})(?!s? ${FITTING}s? )`;
const VALVES = new Set(MECHANISMS.find((mechanism) => mechanism.name === 'Valve or tap').words);
// A clutch bag is no machine, nor does one who clutches the bag want one. A pad or a lever for a brake is only that piece.
const SPARE = '(?:holder|mount|bracket|stand|cover|adapter|adaptor|handle|lever|pedal|cable|hose|pad|shoe|lining|tool)';
const brake = (word) => `${word}(?<! ${SPARE}s? (?:for|on|onto|to|of) (?:\\w+ ){0,3}${word})(?<! (?:evening|leather|bridal|wedding|purse) clutch)(?!(?:e?s)? (?:${SPARE}s?|bags?|purses?|pencils?|it|them|the|this|that (?:bag|purse)|my|your|his|her|their) )`;
const BRAKES = new Set(MECHANISMS.find((mechanism) => mechanism.name === 'Clutch or brake').words);
// A cover plate for a light switch or a box with holes for arcade buttons has none of its own.
const ROUND = '(?:cover|plate|holder|mount|bracket|guard|hole|cutout|opening|puller|tester|label|sticker)';
const pressed = (word) => `${word}(?<! ${ROUND}s? (?:for|on|onto|to|of|over|around) (?:\\w+ ){0,3}${word})(?!(?:e?s)? ${ROUND}s? )`;
const SWITCHES = new Set(MECHANISMS.find((mechanism) => mechanism.name === 'Push button or switch').words);
const MENTION = new RegExp(` (${[...byWord.keys()].sort((a, b) => b.length - a.length).map(pattern).join('|')})(?:e?s)?(?= )`, 'g');

// Said of many mechanisms, or a piece of many, so it adds nothing to the count: any more exact name wins.
const VAGUE = new Set(['linkage', 'lead screw', 'leadscrew', 'ball screw', 'ballscrew', 'linear guide', 'linear rail', 'hydraulic cylinder', 'hydraulic ram', 'pneumatic cylinder', 'air cylinder', 'linear actuator']);

// A Map keeps the order of first mention, and so does the sort when counts are equal.
function mentions(text) {
  const counts = new Map();
  for (const [, word] of text.matchAll(MENTION)) {
    const mechanism = byWord.get(word);
    counts.set(mechanism, (counts.get(mechanism) ?? 0) + (VAGUE.has(word) ? 0 : 1));
  }
  return counts;
}

// The most often named first, without those that give way to another one here or in `known`.
function mostNamed(counts, text, known = []) {
  const all = [...known, ...counts.keys()];
  const named = all.map((mechanism) => mechanism.name);
  const exact = known.length > 0 || [...counts.values()].some((count) => count > 0);
  return [...counts]
    .filter(([mechanism, count]) => !known.includes(mechanism) && (count > 0 || !exact) && (mechanism.apart?.test(text) || !mechanism.yields?.some((name) => named.includes(name))))
    .sort((a, b) => b[1] - a[1])
    .map(([mechanism]) => mechanism);
}

// Asking for something to be added or used. All but "add" and "use" need an "a" or a number after them:
// "I want a latch" asks for one, "I want the latch longer" does not.
const SOME = '(?= (?:an?|another|some|one|two|three|four|[1-9]) )';
const ASK = new RegExp(` (?:${[
  '(?:add|adding|include|including)(?: in| on)?(?: the)?(?= )',
  '(?:use|using)(?= )',
  `(?:attach|install|fit|mount|put|want|need|needs|like|make|build|create|design|give)(?: in| on| it| me| us| them| (?:the|this|that)(?: \\w+){1,2}?)?${SOME}`,
  `(?:can|could|should|must|to)(?: it| we| i)? have${SOME}`,
  `(?:replace|swap|change|switch|turn) .*?(?:with|for|to|into)${SOME}`,
].join('|')})`, 'g');
// "Don't add a latch", but not "why don't we add a latch".
const REFUSED = /(?<! why) (?:t|not|never|cannot|without)(?! we| you)(?: (?:you|we|to|want|need|have|like|really|ever))*$/;
// "You use a latch to shut it" tells how it works, "can you use a latch" asks.
const TOLD = /(?<! (?:can|could|would|will|should|if|want|t)) (?:you|they|people)(?: (?:just|also|then|only|usually|always))?$/;
// What is asked for ends here: in "add a hole for the latch" it is the hole.
const ENDS = / (?:the|this|that|these|those|my|your|its|to|in|on|onto|at|by|for|from|near|of|off|under|over|above|below|behind|beside|between|through|inside|outside|around|against|next|where|when|which|while|because|so|but|if|then|is|are|was|here|there|like|as|not|no|without|instead|rather|than) /;

function askedFor(said) {
  const asked = new Set();
  for (const sentence of said.split(/[.!?;:]+(?=\s|$)|\n/).map(plain)) {
    for (const match of sentence.matchAll(ASK)) {
      const before = sentence.slice(0, match.index);
      if (REFUSED.test(before) || TOLD.test(before)) continue;
      // A name stays whole, also one with such a word in it: "add a snap on lid".
      const whole = sentence.slice(match.index + match[0].length).replace(MENTION, (name) => ` ${name.trim().replaceAll(' ', '_')}`);
      const [thing] = whole.split(ENDS);
      for (const mechanism of mentions(`${thing.replaceAll('_', ' ')} `).keys()) asked.add(mechanism);
    }
  }
  return asked;
}

const MOST = 3;

// A part that is just called "Robot" is an arm only until they say what kind of robot it is.
const ROBOTS = ['SCARA robot', 'Walking leg', 'Vehicle on tracks'];
const kindOfRobot = (name, counts, text) => (/^ robots? $/.test(name) ? mostNamed(counts, text).filter((mechanism) => ROBOTS.includes(mechanism.name)).slice(0, 1) : []);

// Once the part has a name, the name comes first and the words add only what they ask for: someone
// showing a drill may well point out its latch. Until then it is whatever they mentioned, most often first.
export function findMechanisms(name = '', said = '') {
  const text = plain(said);
  const counts = mentions(text);
  if (!name || name === emptyPart().name) return mostNamed(counts, text).slice(0, MOST);
  const kind = kindOfRobot(plain(name), counts, text);
  const own = kind.length ? kind : mostNamed(mentions(plain(name)), plain(name));
  const asked = askedFor(said);
  return [...own, ...mostNamed(new Map([...counts].filter(([mechanism]) => asked.has(mechanism))), text, own)].slice(0, MOST);
}

export const findMechanism = (name, said) => findMechanisms(name, said)[0] ?? null;
