// How common hand-held mechanisms are usually built, so the inside of one can be
// worked out from what it is. Fractions are of the longest outside length.

export const MECHANISMS = [
  {
    name: 'Desk stapler',
    words: ['stapler'],
    about: `Bodies: a long flat base; a hollow top arm; a metal staple channel between them; a pusher and its spring inside the channel; a rear pivot pin; a return spring; a rubber foot.
Base: a shallow tray or bar, the full length, 0.2 wide and 0.05 to 0.08 thick, with two upright ears at the rear for the pin. A small metal forming plate, about 0.08 by 0.07 with two short curved grooves, is set in its top near the front, right under the slot the staples leave by. The rubber foot covers most of the underside, or is a pad at each end.
Top arm: an inverted U shell, hollow and open underneath, walls about 0.01, rounded along the top and at the nose, 0.9 to 1 long and 0.15 to 0.2 wide. A thin driver blade hangs down inside the nose.
Staple channel: a straight sheet metal U, open at the top, 0.75 to 0.85 long and 0.07 to 0.09 wide, partly inside the arm, with a narrow slot at its front end. The pusher is a small block sliding along it, pressed forward by a long thin coil spring that lies lengthwise in the channel behind it.
Pivot: one pin across the width, 0.05 to 0.12 from the rear end, through the ears, the channel and the arm. The return spring, a leaf or a short coil, stands between the base and the channel just ahead of the pin and holds the front open.
Moves: arm and channel swing up about the pin, together to clear the base, and the arm alone to load staples. Overall height at rest 0.25 to 0.35.`,
  },
  {
    name: 'Hinge',
    words: ['hinge'],
    about: `Bodies: two flat leaves and one pin.
Leaves: equal thin plates, 0.3 to 0.5 wide each and 0.02 to 0.04 thick, with 2 to 4 countersunk screw holes in each. Along the inner edge each leaf curls into knuckles, tubes that alternate with those of the other leaf, usually 3 or 5 in all, with a small gap between them.
Pin: a solid rod through every knuckle, the full length, 0.05 to 0.08 across; the knuckles are about twice that outside. It may have a head or ball at the ends. A sprung hinge has a coil around the pin.
Moves: one leaf turns about the pin's own axis, from flat open to closed face to face.`,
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
    words: ['scissors', 'pliers'],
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
    name: 'Hole punch',
    words: ['hole punch', 'hole puncher', 'paper punch'],
    about: `Bodies: a base, a lever, two round punch pins (one in a single-hole punch), a return spring on each pin, a pivot pin, and a tray for the waste paper.
Base: a sheet metal or cast body, the full length and 0.4 to 0.6 deep, with a narrow paper slot along the front, about 0.02 high, and a round die hole under each pin. The hollow space below is closed by a thin plastic tray that snaps on and covers the underside.
Lever: a wide hollow cover, open underneath, 0.8 to 1 long, hinged at the back between two upright ears.
Punch pins: solid, 0.05 to 0.06 across, upright in guides above the paper slot, evenly spaced about the middle and roughly 0.6 to 0.7 apart, each with a short coil spring around it.
Moves: the lever swings down about the pivot, which runs along the length at the back; the pins slide straight down and the springs lift them again. A single-hole punch is built like pliers, with one pin at the jaw and a spring between the handles.`,
  },
];

const plain = (text) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

// Where each whole-word mention starts, singular or plural. Longer names go
// first, so that "ballpoint pen" is one mention and not two.
function mentions(text, words) {
  const longest = words.toSorted((a, b) => b.length - a.length).join('|');
  return [...text.matchAll(new RegExp(` (?:${longest})s?(?= )`, 'g'))].map((m) => m.index);
}

function mostNamed(text) {
  const found = MECHANISMS.map((mechanism) => ({ mechanism, at: mentions(text, mechanism.words) })).filter((f) => f.at.length);
  found.sort((a, b) => b.at.length - a.at.length || a.at[0] - b.at[0]);
  return found[0]?.mechanism ?? null;
}

// The part's name decides. Failing that, whatever they mentioned most, then
// first: someone showing a stapler may well point out its hinge.
export function findMechanism(name = '', said = '') {
  return mostNamed(plain(name)) ?? mostNamed(plain(said));
}
