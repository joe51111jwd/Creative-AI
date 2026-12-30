import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, machineCheck } from '../scripts/machine-check.mjs';
import { beltOutline } from '../src/belt.js';
import { beltProblems } from '../src/belt-check.js';
import { drive, linkageProblems, mechanismOf, pointAt } from '../src/linkage.js';
import { MECHANISMS, findMechanism, findMechanisms } from '../src/mechanisms.js';
import { gearAcross } from '../src/gear.js';
import { applyLine, emptyPart, evaluate, tableOf } from '../src/model.js';
import { driversOf, orderOf, poseBefore } from '../src/motion.js';
import { buildPrompt } from '../src/prompt.js';
import { test as engineTest } from './part.js';

const HEADING = /HOW SUCH THINGS ARE USUALLY MADE/;
const named = (name) => ({ ...emptyPart(), name });
const find = (name, said) => findMechanism(name, said)?.name;
const findAll = (name, said) => findMechanisms(name, said).map((m) => m.name);

test('a mechanism is found by the name of the part or by what was said', () => {
  assert.equal(find('Hole punch'), 'Hole punch');
  assert.equal(find('Untitled part', "we're gonna make a hole punch"), 'Hole punch');
  assert.equal(find('Red C-Clamp'), 'C-clamp');
  assert.equal(find('', 'these are two door hinges.'), 'Hinge');
  for (const m of MECHANISMS) for (const w of m.words) for (const said of [w, `${w}s`]) assert.equal(find(said), m.name, said);
});

test('things with linked pieces are found by the names people say', () => {
  const said = {
    'Box with a sliding lid': [
      'A box, 80 by 50 by 30 mm, with a lid that slides on', 'a box with a sliding lid', 'a slide-on lid', 'a slide in lid', 'the lid slides out to the front',
      'two boxes with lids that slide', 'a case with a sliding cover', 'a pencil box', 'pencil boxes',
    ],
    'Winch, hoist or crane': [
      'a crane with a winch', 'a pulley hoist', 'a cable drum winch', 'a toy crane', 'two winches', 'a block and tackle', 'a tower crane', 'a gantry crane', 'gantry cranes', 'a chain hoist',
    ],
    'Lock with a key': [
      'lock with a key', 'a lock with a key', 'locks with keys', 'a box that locks with a key', 'a lock and key', 'a key lock', 'two keyed locks', 'a cylinder lock', 'a lock cylinder', 'a pin tumbler', 'a pin-tumbler lock', 'a tumbler lock',
    ],
    Padlock: ['a padlock', 'a pad lock', 'a padlock with a key', 'a pin tumbler padlock', 'a padlock with a lock cylinder'],
    'Door latch': ['a door latch', 'a latch bolt'],
    'Desk lamp with parallel arms': ['desk lamp', "an architect's lamp", 'this is the lamp arm'],
    'Bench vise': ['vise', 'Green bench vise', 'a bench vice'],
    'Winged corkscrew': ['corkscrew', 'a wing corkscrew', 'two wine openers'],
    'Toggle clamp': ['toggle clamp', 'a hold-down clamp'],
    'Scissor jack': ['scissor jack', 'a scissors jack', 'the car jack'],
    'Hand crank with gears': ['hand crank', 'a crank and gears', 'a hand crank with gears'],
    'Gearbox or gear train': ['a gear train', 'a gearbox', 'two gearboxes', 'a reduction gear'],
    'Planetary gears': ['a planetary gearbox', 'planetary gears', 'an epicyclic gear train', 'a planetary reduction gearbox'],
    'Cycloidal drive': [
      'a cycloidal drive', 'a cycloidal gearbox', 'two cycloidal gearboxes', 'a cycloidal reducer', 'a cycloid drive', 'a cyclo drive', 'a cyclo-drive', 'a cycloidal speed reducer', 'a gearbox with a cycloidal disc',
      'a cycloidal drive\nthe gearbox is round\nclose the gearbox', 'a cycloidal drive with a hand crank',
    ],
    Differential: ['a differential for a toy car', 'a differential', 'two differential gears', 'a diff gear', 'the car differential', 'a differential gearbox'],
    'Worm drive': ['a worm gear', 'a worm drive', 'a worm gearbox'],
    'Rack and pinion': ['a rack and pinion', 'a rack-and-pinion'],
    'Belt or chain drive': [
      'a motor that drives a wheel with a timing belt', 'a chain drive with two sprockets', 'a belt drive', 'a belt-drive', 'a toothed belt', 'a pulley drive', 'a belt and pulleys', 'a roller chain',
    ],
    Conveyor: ['a conveyor belt', 'a roller conveyor', 'a conveyor', 'two conveyor belts', 'a belt conveyor with a motor', 'a transport belt', 'a conveyor belt with a hand crank', 'a hand crank conveyor', 'a conveyor with a belt and two pulleys'],
    'Crank and piston': ['a piston engine', 'a crank slider', 'a slider-crank', 'the crankshaft', 'a small piston engine', 'a model steam engine',
      'make me a V8 engine', 'a V-6 engine', 'a V twelve engine', 'a V twin', 'a V-twin engine', 'an inline four', 'an inline-4 engine', 'an in-line six engine', 'a straight six engine',
      'a four cylinder engine', 'a 4-cylinder engine', 'a single-cylinder engine', 'make me an engine with four cylinders', 'an engine with 6 cylinders', 'an engine that has two pistons',
      'a car engine', 'a model car engine', 'a motorcycle engine', 'a petrol engine', 'a gas engine', 'two diesel engines', 'a two-stroke engine', 'a car engine standing on a table',
      'a piston pump', 'make me a water pump with a piston',
    ],
    'Scotch yoke or quick return': ['a scotch yoke', 'a Scotch-yoke engine', 'a slotted yoke', 'a quick return mechanism', 'a quick-return with a slotted lever', 'a crank and slotted lever', 'a shaper mechanism'],
    'Four-bar linkage': ['a four bar linkage', 'a 4-bar linkage', 'a rocker linkage', 'some kind of linkage'],
    Pantograph: [
      'a pantograph that copies drawings', 'two pantographs', 'a pantograph linkage', 'a drawing copier', 'a copying linkage', 'a copying arm with a pen', 'a pen on a pantograph', 'a tracing arm',
    ],
    'Stewart platform': [
      'a stewart platform', 'two Stewart platforms', 'a Stuart platform', 'a Gough-Stewart platform', 'a hexapod platform', 'a hexapod motion platform with six legs', 'a motion platform', 'a motion platform for a flight simulator',
      'a six-axis platform', 'a 6 axis platform', 'a 6-DOF platform', 'a platform on six legs', 'a platform with 6 legs', 'a hexapod, I mean a stewart platform',
    ],
    'Walking leg': ['a walking robot with four legs', 'a hexapod', 'a walking mechanism', 'one robot leg', 'a Strandbeest', 'the Klann linkage', "Jansen's linkage", 'a Jansen linkage', 'a quadruped robot', 'two walking robots',
      'make a four legged robot', 'a 6 legged robot', 'a two-legged robot', 'an 8-legged robot', 'a six leg robot', 'a robot with four legs', 'robots with 8 legs', 'a robot on two legs', 'a robot with legs',
      'a robot dog', 'a robotic dog', 'two robot dogs', 'a spider robot', 'a robot spider', 'a crawler robot with legs', 'a crawler robot with six legs', 'a humanoid robot', 'the legs of a humanoid robot', 'biped robot legs', 'a bipedal robot'],
    'Cam and follower': ['a cam and follower', 'a cam follower', 'the camshaft'],
    'Scissor lift': ['a scissor lift', 'a scissors lift', 'a lift table', 'a small scissor table'],
    'Umbrella or other ribs that open together': [
      'an umbrella', 'two umbrellas', 'a beach umbrella', 'a parasol', 'a parasol with a base', 'a frame for an umbrella', 'a sunshade', 'a sun shade', 'folding ribs', 'a pole with ribs that open together',
      'a rotary clothes dryer', 'a rotary washing line', 'a folding clothes dryer', 'a folding antenna',
    ],
    'Universal joint': ['a universal joint', 'a U-joint', 'two u joints', 'a cardan joint', 'the cardan shaft'],
    Ratchet: ['a ratchet', 'the pawl', 'a ratchet wheel', 'a ratchet and pawl', 'a pawl and a ratchet wheel'],
    'Click stop': [
      'a lever that clicks into positions', 'a lever that clicks into three positions', 'a knob that clicks into place', 'an arm which clicks into position', 'a slide that clicks in 7 positions', 'a dial clicking between 12 positions',
      'a click stop', 'a knob with click stops', 'a detent', 'a ball detent', 'a knob with eight detents', 'an indexing knob', 'an index plunger', 'two indexing pins', 'a ball catch', 'ball catches', 'a spring plunger',
    ],
    'Geneva drive': ['make a geneva drive with six slots', 'a Geneva wheel', 'the Geneva mechanism', 'a Maltese cross', 'two Maltese crosses', 'an indexing table', 'an indexing wheel', 'an intermittent drive'],
    'Clockwork with a pendulum': ['escapement', 'an anchor escapement', 'a pendulum clock', 'two pendulum clocks', 'clockwork', 'clockwork with a pendulum', 'a clock movement', 'a clock mechanism', 'the clock gears', 'an escape wheel with 30 teeth', 'a pair of clock hands at 12 to 1'],
    'Scissors or pliers': ['scissors'],
    'Robot arm': ['can we make a robotic arm', 'a robot manipulator', 'a 5-axis arm', 'a six axis robot', 'a pick-and-place arm', 'a robot arm with a gripper'],
    'Delta robot': ['Make a delta robot', 'two delta robots', 'a delta arm', 'a parallel robot', 'a delta picker', 'a delta robot arm', 'a delta pick-and-place robot'],
    'SCARA robot': ['make me a SCARA robot', 'a scara', 'two SCARA arms', 'a selective-compliance arm', 'a Selective Compliance Assembly Robot Arm', 'a 4-axis SCARA robot', 'a SCARA pick and place robot'],
    'Pan and tilt mount or turntable': [
      'a pan tilt mount for a camera', 'a pan-tilt head', 'a pan and tilt mount', 'a tilt mount', 'a camera gimbal', 'a swivel mount for a camera', 'a turntable', 'two turntables', 'a turn table for a cake',
      'a lazy susan', 'a Lazy Susan with a worm gear', 'a rotating stand', 'a rotating display stand', 'a revolving platform',
      'a pan and tilt mount for two servos', 'a pan-tilt head', 'a pan/tilt bracket', 'a camera gimbal', 'a three axis gimbal', 'a turntable on a bearing', 'a lazy Susan', 'a rotating platform',
    ],
    'Arm moved by cylinders': [
      'make a excavator arm', 'a toy excavator', 'a digger arm', 'a digger', 'a hydraulic arm', 'a loader bucket', 'a dump truck bed', 'a tipping truck bed', 'a toy dump truck', 'two hydraulic cylinders', 'a flap with a linear actuator',
    ],
    Gripper: ['a gripper with two fingers that close together', 'a robot claw', 'a robotic arm gripper', 'a gripper for a robot arm'],
    'Robot hand': [
      'make a robot hand with fingers', 'a robotic hand', 'two robot hands', 'a prosthetic hand', 'a mechanical hand', 'a bionic hand', 'a finger that bends', 'fingers that can bend', 'one robot finger on a stand', 'a hand with bending fingers',
    ],
    'Steering and suspension': [
      'a steering linkage', 'the car steering', 'a car with steering', 'an RC car that steers', 'a toy car with steering', 'a model car that steers', 'the toy car steering', 'two steering knuckles', 'wheel suspension', 'a double wishbone', 'a double-wishbone suspension', 'an RC car chassis', 'a Mars rover',
    ],
    'Linear slide with a screw or belt': ['a linear stage', 'a linear slide', 'a linear slide with a motor', 'a lead screw', 'a belt-driven slide', 'a screw lift', 'a linear slide with a hand crank'],
    'Gear pump': ['gear pump', 'a gear pump with a hand crank', 'a small water pump', 'an oil pump', 'two water pumps'],
    'Peristaltic pump': ['peristaltic pump', 'a peristaltic pump with three rollers', 'a hose pump', 'a hose pump with a hand crank', 'a dosing pump'],
    'Syringe pump': ['syringe pump', 'a syringe pump with a lead screw', 'two syringe pumps', 'a syringe driver', 'an infusion pump'],
    'Valve or tap': [
      'a ball valve', 'two ball valves', 'a water tap', 'a faucet', 'a stopcock', 'a shut-off valve for a hose', 'a shutoff valve', 'a butterfly valve', 'a needle valve', 'a quarter-turn valve', 'a garden tap with a long handle',
    ],
    'Clutch or brake': [
      'a clutch', 'two clutches', 'a dog clutch', 'a dog clutch with a lever', 'a friction clutch', 'a disc brake', 'a disk brake', 'two disc brakes', 'a drum brake', 'a band brake', 'a brake caliper', 'a disc brake caliper', 'a clutch that slides on a spline',
    ],
    'Automaton or moving figure': [
      'an automaton', 'two automatons', 'a wooden automata', 'a crank toy', 'a hand crank toy', 'a hand-cranked toy', 'an automaton with a hand crank', 'a moving figure', 'a flapping bird with wings', 'a bird with flapping wings',
      'a bird that flaps its wings', 'a dragon with wings that flap', 'make the wings flap', 'an automaton with a waving figure', 'a waving figure on a crank', 'a man that waves his arm',
    ],
    'Telescoping pole or nested slide': [
      'a telescoping pole', 'a telescopic tube', 'a telescoping arm', 'a telescopic slide', 'an extending arm', 'two drawer runners', 'a pole that extends', 'arms that extend', 'a tripod with telescoping legs', 'nested tubes',
    ],
    'Two-axis table or gantry': ['an XY table', 'an X-Y stage', 'a two-axis table', 'a gantry', 'two gantries', 'a pen plotter', 'an XY table out of two linear stages, each linear stage with a lead screw'],
    'Wheels on axles': ['a toy car with four wheels', 'a small cart', 'two carts', 'a wheel on an axle, like a toy car', 'a toy truck', 'a model car', 'a wagon', 'a trolley', 'wheels on an axle', 'a wheel and axle', 'wheels and axles', 'a toy car', 'a toy car with a steering wheel'],
    'Windmill, fan, propeller or water wheel': [
      'a windmill', 'two windmills', 'a small wind turbine', 'a fan', 'Make me a fan with three blades', 'a desk fan', 'a desk fan with a guard', 'a fan for my desk', 'a ceiling fan', 'this fan', 'the desk fan',
      'fan blades', 'blades for a fan', 'new blades for my desk fan', 'a propeller', 'a boat propellor', 'an impeller for a pump', 'a water wheel', 'a waterwheel', 'a paddle wheel',
    ],
    'Vehicle on tracks': [
      'make a robot on tracks', 'a tank with tracks', 'a tracked robot', 'two tracked vehicles', 'robots with tracks', 'a robot that runs on tracks', 'tank tracks', 'crawler tracks', 'caterpillar tracks', 'a track drive',
      'a robot with rubber tracks', "a small digger's undercarriage", 'a tracked rover', 'a toy bulldozer',
    ],
    'Stand that folds flat': ['A phone stand that folds flat', 'a folding laptop stand', 'an easel', 'a stand that folds', 'two book stands'],
    'Tripod or stand with adjustable height': [
      'a telescope tube that telescopes', 'a tripod', 'two tripods', 'a camera tripod', 'I want to make a small tripod', 'a telescoping stand', 'an extendable stand',
      'a stand with adjustable height', 'a height-adjustable stand', 'a table that is adjustable in height', 'a monopod', 'a selfie stick', 'a mic stand', 'tubes that slide into each other',
    ],
    'Iris that opens and closes': ['an iris', 'a mechanical iris', 'an iris diaphragm', 'an iris box', 'two irises', 'aperture blades', 'a box with an iris that opens and closes'],
    'Box with a hinged lid': ['a pill box with a hinged lid', 'a hinged box', 'a lid with a hinge', 'two jewelry boxes', 'a jewellery box', 'a pill box\nthe hinge goes here\nmake the hinge stronger'],
    'Box with a snap-on lid': ['a small box with a snap on lid', 'a snap-on lid', 'a snap-fit lid', 'a press fit lid', 'a box with a lid that snaps shut'],
    'Combination lock': [
      'make me a combination lock', 'a combo lock', 'a 4-digit number lock', 'two dial locks', 'a puzzle box lock', 'a code lock for my drawer', 'a cryptex', 'a lock with number dials', 'a combination padlock',
    ],
    Hinge: ['two door hinges', 'a door hinge'],
  };
  for (const [name, all] of Object.entries(said)) for (const text of all) assert.equal(find('', text), name, text);
  for (const name of ['Combination lock', 'Padlock', 'Door latch']) for (const text of said[name]) assert.deepEqual(findAll('', text), [name], text);
});

test('an everyday word that is only part of a name sets nothing off', () => {
  for (const text of [
    'the light from the lamp is bad', 'a headphone jack', 'put it in high gear', 'crank it up', 'vice versa',
    'toggle that off', 'clamp it to the bench', 'my arm is in the way', 'a cork and a screw',
    'a rack for spices', 'a box of worms', 'the planet Mars', 'a train',
    'a table with four legs', 'this leg is too short', 'a walking stick', 'legs for the robot vacuum',
    'lift the table', 'the engine is loud', 'a web cam', 'link the two', 'four bars of soap',
    'a key chain', 'a belt', 'a chain', 'a key', 'a lock', 'lock it', 'keep it under lock and key',
    'a toy train on tracks', 'a race track', 'a curtain track', 'keep track of it', 'a water tank', 'a robot that tracks my face',
    'snap a picture', 'it snaps',
    'a steering wheel', 'a car steering wheel', 'a car with steering wheels', 'a car', 'a key fob for my Land Rover', 'a suspension bridge',
    'a robot vacuum', 'a vacuum robot', 'a robot lawn mower', 'a wheel for my robot vacuum', 'a stand for my robot dog', 'a robot dog stand', 'a chair with four legs', 'a four legged table', 'a 4-legged stand', 'a stool on three legs', 'a better grip', 'crane your neck', 'an origami crane', 'hoist it up',
    'a wrist joint', 'a joint', 'a universal remote', 'a yoke', 'a cross', 'a slotted screw', 'return it quickly',
    'a clock', 'a clock stand', 'a wall clock case', 'a stand for an alarm clock', 'turn it clockwise', 'my hands', 'it runs like clockwork', 'a clockwork toy', 'a case for a quartz clock movement',
    'a lid that clicks into place', 'the battery clicks into place', 'the two halves click into place', 'when I click stop', 'click stop recording', 'click on it', 'a ball', 'catch the ball', 'a position',
    'a trip to Geneva', 'a Maltese dog', 'my index finger', 'hold it in your hand', 'a notch for your finger', 'bend it with your fingers', 'on the other hand',
    'a post hole digger', 'an engine cylinder',
    'a box', 'a lid', 'a box with a lid', 'a jar with a screw lid', 'a pencil', 'cover the slide',
    'a drawer slide', 'a playground slide', 'a slide for the kids', 'slide it to the left', 'the stage is set', 'a table', 'along the x and y axis', 'a lead weight', 'a belt buckle', 'pick it up and place it there',
    'a car phone holder', 'a steering wheel', 'a cartridge', 'a wheel', 'a car',
    'a folding head for a camera tripod', 'a phone holder that goes on a tripod', 'a tripod mount', 'a plate for my tripod', 'a telescopic sight', 'adjust the height of the box',
    'turn the table', 'tilt it up', 'pan to the left', 'a frying pan', 'a camera mount', 'a gimbal joint',
    'a pole', 'a tube', 'a telescope', 'an extension cord', 'extend the arm',
    'a lamp stand', "I can't stand it", 'stand it up', 'fold it flat',
    'a frying pan', 'tilt it a little', 'pan to the left', 'turn the table',
    'a fan mount', 'fan mounts', 'a fan cover', 'a 120 mm fan cover', 'a fan bracket', 'a fan grill', 'a desk fan mount', 'a 40 mm fan', 'a 120mm fan', 'a computer fan', 'a hole for a fan', 'a box with a hole for a 40 mm fan',
    'a stand for a desk fan', 'something that holds a fan', 'a cover for the fan', 'the fan is loud', 'turn off the fan', "I'm a big fan of this", "I'm not a fan", 'fan them out', 'it fans out', 'a paper fan', 'a fan in my computer', 'a propeller shaft', 'a wind chime', 'a mill',
    'the iris of an eye', 'an iris flower', 'an iris scanner', 'a vase for iris flowers', 'the aperture of the camera',
    'a search engine', 'a jet engine', 'a rocket engine', 'an engine cover', 'an engine mount', 'a toy fire engine', 'an engine',
    'a V8 engine cover', 'a V twin engine mount', 'an inline four engine cover', 'car engine mounts', 'a cover for my car engine', 'a mount for an old four cylinder engine', 'a cover for an engine with four cylinders',
    'an inline 4 pin header', 'a straight 4 mm rod', 'four cylinders', 'version V8',
    'bicycle pump holder', 'a holder for a bicycle pump', 'a bike pump', 'a water pump bracket', 'pump it up', 'a soap pump', 'a heat pump', 'a syringe', 'a garden hose',
    'tap a hole', 'a tap', 'tap it for M6', 'an M6 tap', 'tap the screen', 'tap water', 'the valves of an engine', 'a valve cover', 'a heart valve',
    'a faucet adapter', 'an adapter for my garden tap', 'a bracket for a ball valve', 'a water tap handle',
    'a brake', 'brake the wheel', 'a clutch bag', 'a leather clutch', 'she clutches the bag', 'a clutch pencil', 'a clutch lever', 'disc brake pads', 'a bracket for a disc brake', 'a caliper',
    'a bird house', 'a bird feeder', 'an action figure', 'a stand for an action figure', 'a figure', 'a wing nut', 'a box with a flap', 'a toy',
    'an umbrella stand', 'umbrella holders', 'a stand for my umbrella', 'a base for a big parasol', 'a parasol base', 'a hook for umbrellas', 'an antenna', 'a clothes dryer', 'ribs under the shelf',
    'a train pantograph', 'the pantograph of a model train', 'a copy of this', 'copy the arm', 'trace the drawing',
    'make the dial lock in place', 'the dial locks at each number', 'a lock', 'a dial', 'a combination of both',
    'a platform', 'a platform with four legs', 'a table on six legs', 'platform shoes', 'a train platform', 'the motion of the platform', 'a hexagon platform',
    'a different gear', 'different gears', 'a robot with differential drive', 'a differential equation',
  ]) assert.equal(find('', text), undefined, text);
});

test('an engine is also found when it is asked for on a part with a name', () => {
  assert.deepEqual(findAll('Go-kart', 'add an engine with four cylinders'), ['Crank and piston']);
  assert.deepEqual(findAll('', 'a toy car with a V8 engine'), ['Wheels on axles', 'Crank and piston']);
});

test('the notes on engines tell where the crank pins of several cylinders stand', () => {
  says('Crank and piston', '180 degrees apart for 2 cylinders, 120 for 3', '0, 180, 180 and 0 for 4', '0, 120, 240, 240, 120 and 0 for 6', 'In a V two rods', 'one shared pin');
});

test('the stated room for a connecting rod is what the rod needs over the whole turn', () => {
  says('Crank and piston', 'b = asin(r * sin(a) / L)', 'y = r * cos(a) + L * cos(b)', '(y - h) * tan(b)', 'W / (2 * cos(b)) further', 'a = 60, 70 and 80', 's * tan(b) + W / (2 * cos(b)), largest at a = 90', 'h = L - r - s');
  const rad = Math.PI / 180;
  const whole = Array.from({ length: 361 }, (_, a) => a);
  for (const [r, L, W, s] of [[20, 60, 8, 8], [20, 70, 10, 10], [5, 25, 3, 4], [50, 160, 20, 0]]) {
    const lean = (a) => Math.asin((r * Math.sin(a * rad)) / L);
    const wrist = (a) => r * Math.cos(a * rad) + L * Math.cos(lean(a));
    const stated = (a, h) => (wrist(a) - h) * Math.tan(lean(a)) + W / (2 * Math.cos(lean(a)));
    // The same from the rod's two pins: where its outer edge, a line beside the one through them, crosses the height.
    const edge = (a, h) => {
      const [x, y] = [r * Math.sin(a * rad), r * Math.cos(a * rad)];
      const [ux, uy] = [-x / L, (wrist(a) - y) / L];
      const [ex, ey] = [x + (uy * W) / 2, y - (ux * W) / 2];
      return ex + ((h - ey) * ux) / uy;
    };
    const h = L - r - s;
    near(Math.min(...whole.map(wrist)) - s, h);
    for (const low of [h, (h + r) / 2]) {
      whole.forEach((a) => near(stated(a, low), edge(a, low)));
      const most = Math.max(...whole.map((a) => edge(a, low)));
      assert.ok(most - Math.max(...[60, 70, 80].map((a) => stated(a, low))) < 0.01 * most, `${r}, ${L}, ${low}`);
    }
    near(Math.max(...whole.map((a) => edge(a, wrist(a) - s))), s * Math.tan(Math.asin(r / L)) + W / (2 * Math.cos(Math.asin(r / L))));
  }
});

test('a longer name is not also a mention of the shorter one inside it', () => {
  assert.equal(find('Scissors jack'), 'Scissor jack');
  assert.equal(find('Scissor lift'), 'Scissor lift');
  assert.equal(find('Scissors'), 'Scissors or pliers');
  assert.equal(find('Vise grips'), 'Scissors or pliers');
  assert.equal(find('', 'a hinge joint'), 'Hinge');
  assert.equal(find('', 'a scissors jack\nand these scissors, my scissors'), 'Scissors or pliers');
});

test('a kind of gears that is named wins over the general word for it', () => {
  assert.equal(find('', 'a planetary gearbox\nthe gearbox is round\nclose the gearbox'), 'Planetary gears');
  assert.equal(find('', 'a hand crank\nthe hand crank turns a worm gear'), 'Worm drive');
  assert.equal(find('Hand crank gearbox'), 'Gearbox or gear train');
  assert.equal(find('', 'a hand crank with gears\nthe small gear and the large gear'), 'Hand crank with gears');
});

// How near the disc of a cycloidal drive comes to its ring pins over a turn of the input, with the outline as the entry gives it.
function leastGap({ N, R, D, E, G }, second = false) {
  const { about } = MECHANISMS.find((m) => m.name === 'Cycloidal drive');
  const [W, x, y] = [/with W = (.*):$/m, /^x = (.*)$/m, /^y = (.*)$/m].map((line) => about.match(line)[1]);
  const outline = Array.from({ length: 150 * N }, (_, i) => {
    const sizes = { N, R, D, E, G, t: (360 * i) / (150 * N) };
    const scope = { ...sizes, W: evaluate(W, sizes) };
    return [evaluate(x, scope), evaluate(y, scope)];
  });
  const rad = Math.PI / 180;
  const pins = Array.from({ length: N + 1 }, (_, i) => [R * Math.cos((360 * rad * i) / (N + 1)), R * Math.sin((360 * rad * i) / (N + 1))]);
  let least = Infinity;
  for (let input = 0; input < 360; input += 24) {
    const turned = (-input / N + (second ? 180 / N : 0)) * rad;
    const [cos, sin, out] = [Math.cos(turned), Math.sin(turned), second ? -E : E];
    for (const [u, v] of outline) {
      const at = [u * cos - v * sin + out * Math.cos(input * rad), u * sin + v * cos + out * Math.sin(input * rad)];
      for (const pin of pins) least = Math.min(least, Math.hypot(at[0] - pin[0], at[1] - pin[1]) - D / 2);
    }
  }
  return least;
}

test('the disc of a cycloidal drive keeps its gap to all ring pins, up to the stated eccentricity', () => {
  const G = 0.2;
  for (const sizes of [{ N: 10, R: 40, D: 6, E: 2, G }, { N: 15, R: 40, D: 5, E: 1.6, G }, { N: 6, R: 30, D: 8, E: 2.5, G }]) {
    for (const second of [false, true]) near(leastGap(sizes, second), G, 0.01);
  }
  const limit = MECHANISMS.find((m) => m.name === 'Cycloidal drive').about.match(/E stays below (.*), or the lobes/)[1];
  const thick = { N: 10, R: 40, D: 20, G };
  const most = evaluate(limit, thick);
  near(leastGap({ ...thick, E: most * 0.98 }), G, 0.01);
  assert.ok(leastGap({ ...thick, E: most * 1.1 }) < G - 0.05, 'lobes that cut into themselves');
});

// The stated ties, tried on gears of the stated sizes. Where two gears touch, both must go the same way equally fast.
const M = 2;
const turns = (group, dir, at, more) => ({ id: group, group, type: 'hinge', dir, at, min: -3600, max: 3600, ...more });
const says = (name, ...texts) => texts.forEach((text) => assert.ok(MECHANISMS.find((m) => m.name === name).about.includes(text), text));
const near = (a, b, off = 1e-3) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
const ride = (joints, ties, id, to) => drive({ joints, ties }, Object.fromEntries(joints.map((j) => [j.id, 0])), id, to).values;
function meshes(joints, ties, id, a, b, touch, along) {
  const values = ride(joints, ties, id, 0.1);
  const [p, q] = [a, b].map((group) => pointAt(joints, values, group, touch)[along] - touch[along]);
  near(p, q);
  return p;
}

test('planetary gears turn by the stated ratio and roll without slipping', () => {
  says('Planetary gears', '1 + ring / sun', 'ratio sun / (sun + ring)', 'ratio -ring / planet', 'M * (sun + planet) / 2', 'ring = sun + 2 * planet', '"on" the carrier');
  for (const [sun, planet] of [[12, 18], [24, 12]]) {
    const ring = sun + 2 * planet;
    const up = [0, 0, 1];
    const joints = [turns('sun', up, [0, 0, 0]), turns('carrier', up, [0, 0, 0]), turns('planet', up, [(M * (sun + planet)) / 2, 0, 0], { on: 'carrier' })];
    const ties = [{ id: 'out', joints: ['sun', 'carrier'], ratio: sun / (sun + ring) }, { id: 'roll', joints: ['carrier', 'planet'], ratio: -ring / planet }];
    near(ride(joints, ties, 'sun', 360 * (1 + ring / sun)).carrier, 360);
    assert.ok(meshes(joints, ties, 'sun', 'sun', 'planet', [(M * sun) / 2, 0, 0], 1) > 0.01);
    near(meshes(joints, ties, 'sun', 'ring', 'planet', [(M * ring) / 2, 0, 0], 1), 0);
  }
});

test('the stated ties of a gear train and a rack move the teeth that touch together', () => {
  says('Gearbox or gear train', 'M * (teeth_a + teeth_b) / 2', 'ratio -driving / driven');
  const shafts = [turns('small', [0, 0, 1], [0, 0, 0]), turns('large', [0, 0, 1], [(M * (12 + 36)) / 2, 0, 0])];
  assert.ok(meshes(shafts, [{ id: 'mesh', joints: ['small', 'large'], ratio: -12 / 36 }], 'small', 'small', 'large', [M * 6, 0, 0], 1) > 0.01);

  says('Rack and pinion', 'ratio pi * M * teeth / 360: minus', '"+Y"', '"+X"', '(-Z)');
  const rack = [turns('pinion', [0, 1, 0], [0, 0, 0]), { id: 'rack', group: 'rack', type: 'slide', dir: [1, 0, 0], min: -500, max: 500 }];
  assert.ok(meshes(rack, [{ id: 'mesh', joints: ['pinion', 'rack'], ratio: (-Math.PI * M * 20) / 360 }], 'pinion', 'pinion', 'rack', [0, 0, -M * 10], 0) < -0.01);
});

test('the stated gears of a pump fit their chamber, and the liquid goes from the stated inlet to the outlet', () => {
  says('Gear pump', 'M * N apart', 'M * (N + 2) + 2 * C across', 'ratio -1', 'at most 0.4 * M * N wide', 'on the side to which the teeth move where they mesh');
  const [N, C] = [12, 0.15];
  const [apart, chamber] = [M * N, M * (N + 2) + 2 * C];
  near(evaluate(gearAcross({ teeth: N, module: M }), {}) / 2 + C, chamber / 2);
  const joints = [turns('driving', [0, 0, 1], [0, 0, 0]), turns('driven', [0, 0, 1], [apart, 0, 0])];
  const ties = [{ id: 'mesh', joints: ['driving', 'driven'], ratio: -1 }];
  const toInlet = Math.sign(meshes(joints, ties, 'driving', 'driving', 'driven', [apart / 2, 0, 0], 1));
  const values = ride(joints, ties, 'driving', 0.1);
  // Along the outer walls the gaps carry the liquid away from the inlet.
  for (const [gear, x] of [['driving', -chamber / 2], ['driven', apart + chamber / 2]]) assert.equal(Math.sign(pointAt(joints, values, gear, [x, 0, 0])[1]), -toInlet);
});

test('the stated rollers of a peristaltic pump roll along the tube, clear each other and always press', () => {
  says('Peristaltic pump', 'the radius P + R + G', '1.6 to 1.8 * W', 'at least 1.5 * R for 3 rollers and 1.8 * R for 4', 'at least half a turn', 'ratio -(P + R) / R', '"on" the rotor', 'is G - 0.2 mm thick');
  const R = 8;
  for (const [count, far] of [[3, 1.5], [4, 1.8]]) {
    const P = far * R;
    assert.ok(2 * P * Math.sin(Math.PI / count) > 2 * R, `${count} rollers clear each other`);
    assert.ok(360 / count < 180, 'the next roller presses before the last one leaves');
    const joints = [turns('rotor', [0, 0, 1], [0, 0, 0]), turns('roller', [0, 0, 1], [P, 0, 0], { on: 'rotor' })];
    const values = ride(joints, [{ id: 'roll', joints: ['rotor', 'roller'], ratio: -(P + R) / R }], 'rotor', 0.1);
    near(pointAt(joints, values, 'roller', [P + R, 0, 0])[1], 0);
  }
});

test('the stated screw of a syringe pump pushes the plunger by the stated way', () => {
  says('Syringe pump', 'F = 4 * volume / (pi * B^2)', '0 to F * 360 / pitch', 'ratio pitch / 360', "pointing against the slide's", 'type "fixed", "on" the carriage', 'holds the flange', 'holds the thumb plate');
  const [volume, B, pitch] = [10000, 15, 2];
  const F = (4 * volume) / (Math.PI * B ** 2);
  const joints = [turns('screw', [-1, 0, 0], [0, 0, 0], { max: 36000 }), { id: 'carriage', group: 'carriage', type: 'slide', dir: [1, 0, 0], min: -500, max: 500 }];
  near(ride(joints, [{ id: 'nut', joints: ['screw', 'carriage'], ratio: pitch / 360 }], 'screw', (F * 360) / pitch).carriage, F);
});

test('a ball valve by the notes is free when open, shut after a quarter turn, and hits nothing on the way', () => {
  const name = 'Valve or tap';
  says(name, 'D = 1.6 * B across', '0.25 * B wide, runs right across along Y', 'Its floor is at z = 0.6 * B', 'D + 1 mm across', 'x = -0.55 * B', 'x = 0.55 * B', 'B wide inside, 1.4 * B outside and 0.2 * B thick', '"gap" 0.1',
    'a tongue 0.2 mm narrower than the slot and 0.2 mm above its floor', 'a collar 0.8 * B across and 0.15 * B high, 0.3 mm above the ball', 'at 225 degrees seen from above, w = 20 degrees wide', 'from 124 to 236 degrees',
    '0 when open to 90 when shut', '"on" the stem');
  for (const B of [12, 40]) {
    const R = 0.8 * B;
    const joints = [turns('stem', UP, [0, 0, 0], { min: 0, max: 90 })];
    const inBall = ([x, y, z]) => Math.hypot(x, y, z) < R && Math.hypot(y, z) > B / 2 && !(z > 0.6 * B && Math.abs(x) < 0.125 * B);
    const inTongue = ([x, y, z]) => z > 0.6 * B + 0.2 && z < R + 0.3 && Math.hypot(x, y) < 0.3 * B && Math.abs(x) < 0.125 * B - 0.1;
    const inCollar = ([x, y, z]) => z > R + 0.3 && z < R + 0.3 + 0.15 * B && Math.hypot(x, y) < 0.4 * B;
    const inSeat = ([x, y, z]) => Math.abs(x) > 0.55 * B && Math.abs(x) < 0.75 * B && Math.hypot(y, z) > B / 2 && Math.hypot(y, z) < 0.7 * B && Math.hypot(x, y, z) > R + 0.1;
    // All that is left round the chamber, the seats' recesses, the way through and the collar's pocket.
    const inBody = ([x, y, z]) => {
      const far = Math.hypot(y, z);
      const chamber = Math.abs(x) < 0.55 * B && far < R + 0.5;
      const recess = Math.abs(x) < 0.75 * B && far < 0.7 * B;
      const pocket = z > 0 && z < R + 0.6 + 0.15 * B && Math.hypot(x, y) < 0.4 * B + 0.2;
      return !chamber && !recess && far > B / 2 && !pocket;
    };
    const step = B / 24;
    const grid = Array.from({ length: 49 }, (_, i) => (i - 24) * step + step / 7);
    const all = grid.flatMap((x) => grid.flatMap((y) => grid.map((z) => [x, y, z])));
    const ball = all.filter(inBall);
    const stem = all.filter((p) => inTongue(p) || inCollar(p));
    assert.ok(ball.length > 1000 && stem.length > 100 && all.some(inSeat));
    assert.ok(!stem.some(inBall), 'the tongue fits the slot');
    const ballAt = (angle) => (p) => inBall(pointAt(joints, { stem: -angle }, 'stem', p));
    for (let angle = 0; angle <= 90; angle += 5) for (const p of [...ball, ...stem]) {
      const at = pointAt(joints, { stem: angle }, 'stem', p);
      assert.ok(!inBody(at) && !inSeat(at), `bore ${B}, ${angle} degrees: ${p}`);
    }
    const lines = grid.flatMap((y) => grid.map((z) => [y, z])).filter(([y, z]) => Math.hypot(y, z) < B / 2);
    const blocked = (angle) => lines.filter(([y, z]) => grid.some((x) => [ballAt(angle), inSeat, inBody].some((solid) => solid([x, y, z])))).length;
    assert.equal(blocked(0), 0);
    assert.equal(blocked(90), lines.length);
    // Shut, the ball lies unbroken against the whole band of each seat.
    for (let round = 0; round < 360; round += 5) for (const far of [0.5, 0.58]) for (const side of [-1, 1]) {
      const [y, z] = [Math.cos, Math.sin].map((f) => far * B * f((round * Math.PI) / 180));
      const x = side * Math.sqrt((R - 0.01) ** 2 - y ** 2 - z ** 2);
      assert.ok(ballAt(90)([x, y, z]), `bore ${B}, seat at ${round} degrees`);
    }
  }
  // The tab stays inside the cut of the hub from open to shut, and stops it a degree beyond.
  const free = (turned) => 124 + turned <= 215 && 236 + turned >= 235;
  assert.deepEqual([-2, 0, 45, 90, 92].map(free), [false, true, true, true, false]);
});

test('the stated disc of a butterfly valve turns in its pipe, and the spindle of a screw valve lifts the washer', () => {
  says('Valve or tap', 'sqrt(B^2 - t^2) - 0.4 mm across', 'with "rise" the pitch P', '360 * 0.3 * B / P', '0.3 * B above the seat');
  const [B, t, P] = [40, 4, 2];
  const wide = Math.sqrt(B ** 2 - t ** 2) - 0.4;
  const disc = [turns('disc', UP, [0, 0, 0])];
  for (let angle = 0; angle <= 90; angle += 5) for (let round = 0; round < 360; round += 5) for (const y of [-t / 2, t / 2]) {
    const [x, z] = [Math.cos, Math.sin].map((f) => (wide / 2) * f((round * Math.PI) / 180));
    const at = pointAt(disc, { disc: angle }, 'disc', [x, y, z]);
    assert.ok(Math.hypot(at[1], at[2]) < B / 2 - 0.1, `${angle} degrees`);
  }
  const spindle = [turns('spindle', UP, [0, 0, 0], { rise: P })];
  near(pointAt(spindle, { spindle: (360 * 0.3 * B) / P }, 'spindle', [0, 0, 0])[2], 0.3 * B);
  assert.ok(Math.PI * B * 0.3 * B > (Math.PI / 4) * B ** 2, 'the gap round the seat is wider than the hole');
});

const CLUTCH = 'Clutch or brake';

test('a hexapod that walks keeps its own notes, also with a motion platform on it', () => {
  for (const said of ['a hexapod', 'a hexapod robot', 'a hexapod that walks', 'a hexapod with six legs']) assert.deepEqual(findAll('', said), ['Walking leg'], said);
  assert.deepEqual(findAll('', 'a hexapod motion platform with six legs'), ['Stewart platform']);
  assert.deepEqual(findAll('', 'a hexapod that walks with a motion platform on its back'), ['Walking leg', 'Stewart platform']);
  assert.deepEqual(findAll('', 'a rotating platform'), ['Pan and tilt mount or turntable']);
});

// The telescoping kind is built and moved in test/machine-check.test.js.
test('the stated horns and rods of a servo platform lift, turn and tilt it, and each rod stays on both its ends', () => {
  says('Stewart platform', '12 to 48, 108 to 72, 132 to 168, 228 to 192, 252 to 288 and 348 to 312', '0.7 * B', '1.1 * B', 'h = 0.25 * B', 'on the side away from the other leg of the pair', 'lift 0.1 * B, turn 15 degrees and tilts 12 degrees, each way', 'from -0.17 * c to 0.17 * c', '-60 to 60', 'groups rod_1 and horn_1, or tube_1 and base');
  const [B, h] = [100, 25];
  const on = (r, deg, z) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180), z];
  const top = [0, 0, 1.1 * B];
  const ways = [['lift', UP, 10], ['turn', UP, 15, top], ['tilt_x', AHEAD, 12, top], ['tilt_y', [0, 1, 0], 12, top]];
  const joints = ways.map(([id, dir, far, at], i) => ({ id, group: id, on: ways[i - 1]?.[0], type: at ? 'hinge' : 'slide', dir, at, min: -far, max: far }));
  const ties = [[12, 48], [108, 72], [132, 168], [228, 192], [252, 288], [348, 312]].map(([a, b], i) => {
    const [low, high, out] = [on(B, a, 0), on(0.7 * B, b, top[2]), on(1, a, 0)];
    const away = i % 2 ? -1 : 1;
    const shaft = [low[0] - away * h * out[1], low[1] + away * h * out[0], 0];
    joints.push(turns(`horn_${i}`, out, shaft, { min: -60, max: 60 }), turns(`swing_${i}`, AHEAD, high, { on: 'tilt_y' }), turns(`rod_${i}`, [0, 1, 0], high, { on: `swing_${i}` }));
    return { id: `pin_${i}`, groups: [`rod_${i}`, `horn_${i}`], at: low };
  });
  for (const [id, , far] of ways) for (const to of [-far, far]) {
    const { values, stuck } = drive({ joints, ties }, Object.fromEntries(joints.map((j) => [j.id, 0])), id, to);
    assert.equal(stuck, null, `${id} to ${to}`);
    near(values[id], to);
    for (const { groups, at } of ties) near(Math.hypot(...pointAt(joints, values, groups[0], at).map((v, k) => v - pointAt(joints, values, groups[1], at)[k])), 0);
  }
});

test('a brake or clutch on a thing with its own entry leaves that entry first', () => {
  assert.deepEqual(findAll('', 'a winch with a brake'), ['Winch, hoist or crane']);
  assert.deepEqual(findAll('', 'a cart with a brake'), ['Wheels on axles']);
  assert.deepEqual(findAll('', 'a winch with a band brake'), ['Winch, hoist or crane', CLUTCH]);
  assert.deepEqual(findAll('Cart', 'add a disc brake'), ['Wheels on axles', CLUTCH]);
});

test('the stated lever of a dog clutch slides the jaws in without a hit, and the hub stays on its shaft', () => {
  says(CLUTCH, '0.3 across and 0.2 long', 'h = 0.06 high', '180 / N - 3 degrees wide', 'The hub goes h + g - 0.5 mm', 'a slide along "-X", "on" the second shaft', 'a hinge about "+Y" through its pin, 0 to 180 * (h + g - 0.5) / (pi * q)', 'ratio pi * q / 180', '0.2 mm thinner than the groove');
  for (const long of [80, 200]) for (const g of [1, 2]) for (const far of [0.35, 0.5]) {
    const [h, q] = [0.06 * long, far * long];
    const way = h + g - 0.5;
    const joints = [turns('shaft', AHEAD, [0, 0, 0]), { id: 'hub', group: 'hub', on: 'shaft', type: 'slide', dir: [-1, 0, 0], min: -500, max: 500 }, turns('lever', [0, 1, 0], [0, 0, q])];
    const values = ride(joints, [{ id: 'fork', joints: ['lever', 'hub'], ratio: (Math.PI * q) / 180 }], 'lever', (180 * way) / (Math.PI * q));
    near(values.hub, way);
    const peg = pointAt(joints, values, 'lever', [0, 0, 0]);
    assert.ok(Math.abs(peg[0] + way) < 0.1, `the peg stays in the groove: ${peg}`);
    assert.ok(way > g && way < h + g, 'the jaws go in and stop short of the floor');
    assert.ok(0.2 * long - way > 0.1 * long, 'more than half the hub stays on the shaft');
  }
  for (const N of [3, 4]) assert.ok(2 * (180 / N - 3) < 360 / N, 'a jaw of each hub fits in one pitch');
});

test('in the stated motion of a dog clutch each shaft is first turned with the jaws apart', () => {
  says(CLUTCH, 'the first shaft turns alone to 360, the second alone to 360, the lever slides the hub in, then both shafts turn "together" to 720', 'Both shafts get -720 to 720', 'each "to" is a plain number', 'each peg is a pin pushed in from outside');
  const joints = [
    ...['first', 'second'].map((id) => turns(id, AHEAD, [0, 0, 0], { min: -720, max: 720 })),
    { id: 'hub', group: 'hub', on: 'second', type: 'slide', dir: [-1, 0, 0], min: -500, max: 500 },
    turns('lever', [0, 1, 0], [0, 0, 40], { min: 0, max: 12 }),
  ];
  const mechanism = { joints, ties: [{ id: 'fork', joints: ['lever', 'hub'], ratio: 0.7 }] };
  const [first, second, lever] = [['first', 360], ['second', 360], ['lever', 12]].map(([joint, to]) => ({ joint, to, s: 1 }));
  const both = { together: [{ ...first, to: 720 }, { ...second, to: 720 }] };
  const hubBefore = (moves, id) => poseBefore(mechanism, orderOf({ moves }), id)?.hub ?? 0;
  for (const id of ['first', 'second']) near(hubBefore([first, second, lever, both], id), 0);
  near(hubBefore([first, lever, both], 'second'), 8.4); // the jaws are in, so turned alone it hits
});

test('the stated lever of a disc brake brings both pads to the disc, inside the rim and out of the caliper', () => {
  says(CLUTCH, '0.75 across and 0.03 thick', 'c = 2 * g + 1 mm off the disc', 'from 0.21 to 0.35 high up', '0.06 thick, at least 2 * c', 'ratio (g - 0.05) / 30', 'on the -X side slides along "+X" and the other along "-X"', '2 mm outside the rim');
  for (const g of [0.5, 1]) {
    const pad = (group, way) => ({ id: group, group, type: 'slide', dir: [way, 0, 0], min: -50, max: 50 });
    const joints = [turns('disc', AHEAD, [0, 0, 0]), turns('lever', AHEAD, [0, 0, 43]), pad('left', 1), pad('right', -1)];
    const values = ride(joints, ['left', 'right'].map((id) => ({ id: `press_${id}`, joints: ['lever', id], ratio: (g - 0.05) / 30 })), 'lever', 30);
    assert.equal(values.disc, 0);
    for (const [id, side] of [['left', -1], ['right', 1]]) near(side * pointAt(joints, values, id, [side * (1.5 + g), 0, 28])[0], 1.55);
    const c = 2 * g + 1;
    assert.ok(2 * c - (c - g) - g >= c, 'the pad stays in its pocket');
  }
  assert.ok(0.21 > 0.2 / 2 && Math.hypot(0.35, 0.2 / 2) < 0.75 / 2, 'the pad lies between hub and rim');
});

test('the stated cam of a drum brake spreads the shoes to the drum and hits neither', () => {
  says(CLUTCH, 'from radius 0.6 * R to R - g', '0.08 * R + 0.2 mm from the middle plane', '0.18 * R to the side and 0.68 * R below', '0.75 * R above the shaft, 0.16 * R thick and 0.3 * R high', '0 to 725 * g / R degrees', 'ratio 0.11.', 'about "-X" through its pin and the other about "+X"', 'g is at most 0.02 * R');
  for (const [R, g] of [[25, 0.5], [50, 1], [50, 0.5], [100, 1]]) {
    const joints = [turns('cam', AHEAD, [0, 0, 0.75 * R]), ...[['right', 1], ['left', -1]].map(([id, side]) => turns(id, [-side, 0, 0], [0, side * 0.18 * R, -0.68 * R]))];
    const ties = ['right', 'left'].map((id) => ({ id: `spread_${id}`, joints: ['cam', id], ratio: 0.11 }));
    const flat = 0.08 * R + 0.2;
    for (const part of [0, 0.25, 0.5, 0.75, 1]) {
      const values = ride(joints, ties, 'cam', (part * 725 * g) / R);
      for (const [id, side] of [['right', 1], ['left', -1]]) {
        let widest = 0;
        for (let a = -90; a <= 90; a += 0.5) {
          const [y, z] = [Math.cos, Math.sin].map((f) => (R - g) * f((a * Math.PI) / 180));
          if (y >= flat) widest = Math.max(widest, Math.hypot(...pointAt(joints, values, id, [0, side * y, z])));
        }
        assert.ok(widest < R, `R ${R}, gap ${g}: the shoe reaches ${widest}`);
        if (part === 1) assert.ok(R - widest < 0.1 * g, `the shoe stays ${R - widest} off`);
        // Each corner of the cam stays on its own side of the flat end of the shoe.
        const [low, high] = [0.6, 0.9].map((up) => pointAt(joints, values, id, [0, side * flat, up * R]));
        for (const y of [-1, 1]) for (const z of [-1, 1]) {
          const at = pointAt(joints, values, 'cam', [0, y * 0.08 * R, (0.75 + z * 0.15) * R]);
          const face = low[1] + ((high[1] - low[1]) * (at[2] - low[2])) / (high[2] - low[2]);
          assert.ok(side * (face - at[1]) > 0, `R ${R}, gap ${g}, ${part}: the cam is ${side * (face - at[1])} off`);
        }
      }
    }
  }
});

test('the stated half rings of a band brake close onto the drum', () => {
  says(CLUTCH, '0 to 57 * g / p degrees', 'parted by 4 * g on the far side');
  const [r, g, p] = [40, 1, 50];
  const joints = [turns('half', AHEAD, [0, -p, 0])];
  const values = { half: -(57 * g) / p }; // the upper half comes down
  let nearest = Infinity;
  for (let a = 0; a <= 180; a += 0.5) {
    const [y, z] = [Math.cos, Math.sin].map((f) => (r + g) * f((a * Math.PI) / 180));
    if (z >= 2 * g) nearest = Math.min(nearest, Math.hypot(...pointAt(joints, values, 'half', [0, y, z])));
  }
  assert.ok(nearest > r && nearest < r + 0.1 * g, `${nearest}`);
  assert.ok(pointAt(joints, values, 'half', [0, r + g, 2 * g])[2] > 0, 'the halves do not meet');
});

test('the stated ties of a differential split the turn of the carrier and move the teeth that touch together', () => {
  says('Differential', '"ratios" [0.5, 0.5]', '["S/P/2", "-S/P/2"]', '"on" the carrier', '"+Z" for the upper and "-Z" for the lower', 'M * P / 2', 'M * S / 2', 'M * teeth / 2 + 1.3 * M * sqrt(1 + (teeth / partner)^2)', 'ratio N / G when the large one narrows towards +X');
  for (const [S, P] of [[16, 10], [12, 12], [20, 10], [14, 8]]) {
    for (const [teeth, partner] of [[S, P], [P, S]]) {
      assert.ok(evaluate(gearAcross({ teeth, partner, module: M }), {}) / 2 < (M * teeth) / 2 + 1.3 * M * Math.hypot(1, teeth / partner) + 0.5);
    }
    const [x, z] = [(M * P) / 2, (M * S) / 2];
    const joints = [...['left', 'right', 'carrier'].map((group) => turns(group, [1, 0, 0], [0, 0, 0])), ...[['upper', 1], ['lower', -1]].map(([group, up]) => turns(group, [0, 0, up], [0, 0, 0], { on: 'carrier' }))];
    const ties = [
      { id: 'half', joints: ['left', 'right', 'carrier'], ratios: [0.5, 0.5] },
      ...['upper', 'lower'].map((planet) => ({ id: planet, joints: ['left', 'right', planet], ratios: [S / P / 2, -S / P / 2] })),
    ];
    for (const id of ['left', 'right']) {
      for (const [planet, up] of [['upper', z], ['lower', -z]]) {
        for (const [side, out] of [['left', -x], ['right', x]]) {
          const far = Math.abs(meshes(joints, ties, id, side, planet, [out, 0, up], 1));
          assert.ok(side === id ? far > 0.01 : far < 1e-3);
        }
      }
    }
  }
  const [N, G] = [10, 30];
  for (const [way, sign] of [[1, 1], [-1, -1]]) { // the pinion comes from -Y, and the large gear narrows this way along X
    const joints = [turns('pinion', [0, -1, 0], [0, 0, 0]), turns('carrier', [1, 0, 0], [0, 0, 0])];
    assert.ok(Math.abs(meshes(joints, [{ id: 'input', joints: ['pinion', 'carrier'], ratio: (sign * N) / G }], 'pinion', 'pinion', 'carrier', [(-way * M * N) / 2, (-M * G) / 2, 0], 2)) > 0.01);
  }
});

test('the stated ties of a belt drive move every pulley as fast as the belt', () => {
  says('Belt or chain drive', 'ratio first diameter over second', 'first teeth over second', 'plus for pulleys on the same side of the belt', 'minus for one on the other side', 'one "belt" shape', 'in a group of its own without a joint', 'All axes point the same way');
  const [driving, driven, roller] = [20, 50, 12];
  const joints = [turns('driving', [0, 0, 1], [0, 0, 0]), turns('driven', [0, 0, 1], [80, 0, 0]), turns('roller', [0, 0, 1], [40, 30, 0])];
  const ties = [{ id: 'belt', joints: ['driving', 'driven'], ratio: driving / driven }, { id: 'press', joints: ['driving', 'roller'], ratio: -driving / roller }];
  const values = ride(joints, ties, 'driving', 90);
  const run = (group, d) => (Math.PI * d * values[group]) / 360;
  near(run('driven', driven), run('driving', driving));
  near(run('roller', roller), -run('driving', driving));
});

test('the stated sizes of a chain leave room for the teeth of its sprockets', () => {
  says('Belt or chain drive', 'pitch / sin(180 / teeth)', '0.6 of the pitch less than that, the tips to 0.6 more', '"t" 0.9 of the pitch', '"t" 0.8 of the pitch', "the rollers' circle minus 0.9 of the pitch");
  const pitch = 10;
  const around = [[12, 0], [30, 90]].map(([teeth, x]) => ({ c: [x, 0], d: pitch / Math.sin(Math.PI / teeth) - 0.9 * pitch }));
  const [chain, channel] = [0.9, 0.8].map((t) => beltOutline({ around, t: t * pitch }, Number));
  // Straight out from the small sprocket, away from the large one.
  const out = ({ outer }) => Math.max(...outer.sides.filter((s) => s.via).map((s) => -s.via[0]));
  const tip = (pitch / Math.sin(Math.PI / 12) + 0.6 * pitch) / 2;
  assert.ok(tip < out(channel) && out(channel) < out(chain), `${tip}, ${out(channel)}, ${out(chain)}`);
});

test('the stated tie of a worm drive moves the wheel as the thread does', () => {
  says('Worm drive', 'ratio -starts / teeth for a right-handed thread', '"+X"', '"+Y"', '(-Z)', 'pi * M');
  const [starts, teeth] = [2, 40];
  const joints = [turns('worm', [1, 0, 0], [0, 0, M * 5]), turns('wheel', [0, 1, 0], [0, 0, (-M * teeth) / 2])];
  const values = ride(joints, [{ id: 'mesh', joints: ['worm', 'wheel'], ratio: -starts / teeth }], 'worm', 10);
  // A right-handed thread that turns in place moves back along its axis, by all its starts in one turn.
  near(pointAt(joints, values, 'wheel', [0, 0, 0])[0], (-starts * Math.PI * M * 10) / 360);
});

test('a robot on legs wins over the plain word robot, and keeps an arm or hand that is named too', () => {
  for (const said of ['make a four legged robot', 'a robot dog', 'a 6 legged robot']) assert.deepEqual(findAll('Robot', said), ['Walking leg'], said);
  assert.deepEqual(findAll('Robot', 'a robot on tracks'), ['Vehicle on tracks']);
  assert.deepEqual(findAll('Robot', 'add a gripper'), ['Robot arm', 'Gripper']);
  assert.deepEqual(findAll('Robot arm', 'it stands beside a robot dog'), ['Robot arm']);
  assert.deepEqual(findAll('', 'a robot dog with a robot arm on its back'), ['Walking leg', 'Robot arm']);
  assert.deepEqual(findAll('', 'a humanoid robot hand'), ['Robot hand']);
  assert.deepEqual(findAll('', 'a crawler robot'), ['Vehicle on tracks']);
});

test('the notes on legs give a robot dog, spider and humanoid a motor in each joint, and tell where the legs sit', () => {
  says('Walking leg', 'a motor in each joint, as in the last four paragraphs, and not the crank linkage', 'a robot dog, robot spider or humanoid gets this kind', 'With four legs the hips sit at the corners',
    'four legs under a long body, one hip near each corner', 'two legs side by side under the hips');
});

// Two legs on one shaft, half a turn apart, with every pin read from the entry.
test('walking legs with the stated pins go all the way round, and one foot is always on the ground', () => {
  const { about } = MECHANISMS.find((m) => m.name === 'Walking leg');
  const pins = (line) => Object.fromEntries([...about.match(new RegExp(`\\n${line}.*: (.*)`))[1].matchAll(/([a-z ]+) \((\S+), (\S+)\)/g)].map(([, pin, along, up]) => [pin.trim(), [10 * along, 0, 10 * up]]));
  const frame = pins('Fixed to the frame');
  says('Walking leg', 'Groups rod and lower rocker, at the elbow', 'Groups leg and upper rocker, at the hip', 'get -360 to 360');
  const poses = { a: pins('Pose A'), b: pins('Pose B') };
  const hinge = (group, at, on) => ({ id: group, group, on, type: 'hinge', axis: '+Y', at, min: -360, max: 360, now: 0 });
  const part = { ...emptyPart(), joints: [{ ...hinge('shaft', frame.shaft), min: 0 }], ties: [] };
  for (const [k, pose] of Object.entries(poses)) {
    part.joints.push(hinge(`rod_${k}`, pose['crank pin'], 'shaft'), hinge(`leg_${k}`, pose.knee, `rod_${k}`), hinge(`lower_${k}`, frame['lower rocker']), hinge(`upper_${k}`, frame['upper rocker']));
    part.ties.push({ id: `elbow_${k}`, groups: [`rod_${k}`, `lower_${k}`], at: pose.elbow }, { id: `hip_${k}`, groups: [`leg_${k}`, `upper_${k}`], at: pose.hip });
  }
  assert.deepEqual(linkageProblems(part), []);

  const mechanism = mechanismOf(part);
  let values = Object.fromEntries(part.joints.map((j) => [j.id, 0]));
  const feet = { a: [], b: [] };
  for (let turn = 0; turn < 360; turn += 5) {
    const moved = drive(mechanism, values, 'shaft', turn + 5);
    assert.equal(moved.stuck, null, `at ${turn}`);
    values = moved.values;
    for (const k of ['a', 'b']) feet[k].push(pointAt(mechanism.joints, values, `leg_${k}`, poses[k].foot));
  }
  const ground = Math.min(...feet.a.map((p) => p[2]));
  const down = (p) => p[2] < ground + 2.1; // 0.2 of the crank, which is 10 here
  for (const path of Object.values(feet)) {
    const starts = path.filter((p, i) => down(p) && !down(path.at(i - 1)));
    assert.equal(starts.length, 1, 'the foot comes down once in a turn');
    const flat = path.filter(down);
    assert.ok(flat.length >= path.length / 3, `down for ${flat.length} of ${path.length}`);
    assert.ok(Math.max(...flat.map((p) => p[0])) - Math.min(...flat.map((p) => p[0])) > 35);
    assert.ok(Math.max(...path.map((p) => p[2])) - ground > 18);
  }
  feet.a.forEach((p, i) => assert.ok(down(p) || down(feet.b[i]), `no foot is down at ${5 * i + 5}`));
});

// A car that points to +X, 100 between its axles, with the pins and lengths that the entry gives. Left is +Y.
const CAR = 'Steering and suspension';
const UP = [0, 0, 1];
const AHEAD = [1, 0, 0];
const ARM = 15;
const mirrored = ([x, y, z]) => [x, -y, z];
const slides = (group, reach) => ({ id: group, group, type: 'slide', dir: [0, 1, 0], min: -reach, max: reach });
const pin = (a, b, at, more) => ({ id: `${a}_${b}`, groups: [a, b], at, ...more });
const armEnd = ([x, y, z]) => [x - (ARM * x) / Math.hypot(x, y), y - (ARM * y) / Math.hypot(x, y), z];

// From one side to the other and back to the middle, with the values at both sides.
function swept(joints, ties, id, reach) {
  let values = Object.fromEntries(joints.map((j) => [j.id, 0]));
  const [plus, minus, middle] = [reach, -reach, 0].map((to) => {
    const moved = drive({ joints, ties }, values, id, to);
    assert.equal(moved.stuck, null, `${id} to ${to}`);
    return (values = moved.values);
  });
  for (const j of joints) near(middle[j.id], 0, 0.01);
  return [plus, minus];
}

function innerTurnsFurther(ends) {
  for (const { left, right } of ends) {
    assert.ok(left * right > 0 && Math.min(Math.abs(left), Math.abs(right)) > 15, `${left} and ${right} are one way`);
    const [inner, outer] = left > 0 ? [left, right] : [-right, -left]; // above 0 is to the left
    assert.ok(inner - outer > 3, `the inner wheel turns ${inner}, the outer one ${outer}`);
  }
  assert.ok(ends[0].left * ends[1].left < 0, 'both directions');
}

test('the stated steering with a servo arm goes from side to side and turns the inner wheel further', () => {
  says(CAR, 'straight at the middle of the rear axle', 'at most 0.6 of the distance between the axles', '25 degrees each way', 'groups tie rod and servo arm', '"along" the length of the car');
  for (const half of [20, 30]) {
    const left = [100, half, 0];
    const end = armEnd(left);
    const joints = [
      turns('servo', UP, [end[0] + ARM, 0, 0], { min: -25, max: 25 }), turns('left', UP, left), turns('right', UP, mirrored(left)), turns('rod', UP, end, { on: 'left' }),
    ];
    const ties = [pin('rod', 'right', mirrored(end)), pin('rod', 'servo', [end[0], 0, 0], { along: AHEAD })];
    innerTurnsFurther(swept(joints, ties, 'servo', 25));
  }
});

test('the stated steering with a rack does so too', () => {
  says(CAR, '0.4 of an arm\'s length each way', '0.3 to 0.4 of the distance between the upright pins', 'in one line with the pins of the steering arms', 'groups rod and knuckle');
  for (const half of [20, 30]) for (const part of [0.3, 0.4]) {
    const left = [100, half, 0];
    const end = armEnd(left);
    const inner = [end[0], half * part, 0];
    const joints = [
      slides('rack', 0.4 * ARM), turns('left', UP, left), turns('right', UP, mirrored(left)), turns('rod_l', UP, inner, { on: 'rack' }), turns('rod_r', UP, mirrored(inner), { on: 'rack' }),
    ];
    innerTurnsFurther(swept(joints, [pin('rod_l', 'left', end), pin('rod_r', 'right', mirrored(end))], 'rack', 0.4 * ARM));
  }
});

test('the stated suspension keeps the wheel nearly upright, also with the steering on it', () => {
  says(CAR, 'groups carrier and upper arm', '"on" the lower arm', 'Each knuckle is "on" its carrier', 'on a group without a body, "on" the rack', '15 to 20 degrees each way');
  const left = [100, 30, 0];
  const end = armEnd(left);
  const inner = [end[0], 10, 0];
  const side = (s, flip) => ({
    arms: [turns(`low_${s}`, AHEAD, flip([100, 10, -6])), turns(`up_${s}`, AHEAD, flip([100, 12, 6])), turns(`carrier_${s}`, AHEAD, flip([100, 30, -6]), { on: `low_${s}` })],
    top: pin(`carrier_${s}`, `up_${s}`, flip([100, 29, 6])),
    steering: [turns(s, UP, flip(left), { on: `carrier_${s}` }), turns(`tip_${s}`, AHEAD, flip(inner), { on: 'rack' }), turns(`rod_${s}`, UP, flip(inner), { on: `tip_${s}` })],
    ball: pin(`rod_${s}`, s, flip(end)),
  });
  const sides = [side('left', (p) => p), side('right', mirrored)];
  const lean = (values) => Math.abs(values.low_left + values.carrier_left);
  for (const values of swept(sides[0].arms, [sides[0].top], 'low_left', 20)) assert.ok(lean(values) < 8, `leans ${lean(values)}`);

  const joints = [slides('rack', 0.4 * ARM), ...sides.flatMap((s) => [...s.arms, ...s.steering])];
  const ties = sides.flatMap((s) => [s.top, s.ball]);
  const ends = swept(joints, ties, 'rack', 0.4 * ARM);
  innerTurnsFurther(ends);
  for (const values of ends) near(values.low_left, 0, 0.01);
  for (const to of [20, -20]) {
    const { values, stuck } = drive({ joints, ties }, Object.fromEntries(joints.map((j) => [j.id, 0])), 'low_left', to);
    assert.equal(stuck, null);
    near(values.low_right, 0, 0.01);
    assert.ok(Math.abs(values.left) < 5 && Math.abs(values.right) < 5, `steers ${values.left} and ${values.right}`);
  }
});

test('the second shaft of a universal joint makes a full turn by the stated tie', () => {
  says('Universal joint', '"on" the first yoke', 'not "on" the cross or the first yoke', 'about "+X", 0 to 360', 'about "+Z"', '["cos(bend)",0,"sin(bend)"]', '-720 to 720',
    'groups cross and second yoke, at the middle of one Y end', 'up to 2 degrees ahead or behind at a bend of 20, 3 at 25 and 4 at 30');
  for (const [bend, uneven] of [[20, 2], [25, 3], [30, 4]]) {
    const rad = (bend * Math.PI) / 180;
    const [centre, end] = [[0, 0, 0], [0, 15, 0]];
    const wide = { min: -720, max: 720 };
    const joints = [
      turns('first', [1, 0, 0], centre, { min: 0, max: 360 }),
      turns('cross', [0, 0, 1], centre, { on: 'first', ...wide }),
      turns('second', [Math.cos(rad), 0, Math.sin(rad)], centre, wide),
    ];
    const mechanism = { joints, ties: [{ id: 'pin', groups: ['cross', 'second'], at: end }] };
    let values = { first: 0, cross: 0, second: 0 };
    let [most, rock] = [0, 0];
    for (let to = 5; to <= 360; to += 5) {
      const moved = drive(mechanism, values, 'first', to);
      assert.equal(moved.stuck, null, `bend ${bend} at ${to}`);
      values = moved.values;
      // Both ends of the cross stay in the second yoke, also the one without a tie.
      for (const p of [end, [0, -15, 0]]) {
        const [a, b] = ['cross', 'second'].map((group) => pointAt(joints, values, group, p));
        a.forEach((v, k) => near(v, b[k]));
      }
      most = Math.max(most, Math.abs(values.second - to));
      rock = Math.max(rock, Math.abs(values.cross));
    }
    near(values.second, 360);
    assert.equal(Math.round(most), uneven);
    near(rock, bend, 0.1);
  }
});

test('the load on a ratchet presses the pawl in, and the pawl clicks once for each tooth', () => {
  says('Ratchet', '[L * cos(20), r + L * sin(20)]', '"-Z" in the example', '[[0,0],["0.9*360/teeth",lift],["360/teeth",0]]', '6 to 15 degrees', 'no one-way joint', 'free way only');
  for (const [teeth, deep] of [[12, 0.15], [24, 0.1]]) {
    const [r, long, tilt] = [1 - deep, 0.8, (20 * Math.PI) / 180];
    const tip = [0, r, 0];
    const joints = [
      turns('wheel', [0, 0, 1], [0, 0, 0], { min: 0, max: 360 }),
      turns('pawl', [0, 0, -1], [long * Math.cos(tilt), r + long * Math.sin(tilt), 0], { min: -20, max: 40 }),
    ];
    const swung = (pawl) => pointAt(joints, { wheel: 0, pawl }, 'pawl', tip);
    // A steep face that turns clockwise pushes the tip to +X, which takes it toward the wheel's centre.
    const pushed = swung(-1);
    assert.ok(pushed[0] > 0 && Math.hypot(...pushed) < r);
    let lift = 0;
    while (Math.hypot(...swung(lift)) < 1) lift += 0.1;
    assert.ok(lift >= 6 && lift <= 15, `lift ${lift}`);

    const pitch = 360 / teeth;
    const ties = [{ id: 'click', joints: ['wheel', 'pawl'], follows: [[0, 0], [0.9 * pitch, lift], [pitch, 0]] }];
    for (const [turned, up] of [[0.9, lift], [1, 0], [3.9, lift], [teeth, 0]]) {
      const { values, stuck } = drive({ joints, ties }, { wheel: 0, pawl: 0 }, 'wheel', turned * pitch);
      assert.equal(stuck, null);
      near(values.pawl, up);
    }
    near(ride(joints, ties, 'wheel', -90).wheel, 0);
  }
});

test('a click stop leaves a pen, a ratchet, a Geneva drive and a snap-on lid to their own notes', () => {
  assert.deepEqual(findAll('', 'a click pen'), ['Ballpoint pen']);
  assert.deepEqual(findAll('', 'a click pen that clicks into place'), ['Ballpoint pen']);
  assert.deepEqual(findAll('', 'a ballpoint pen'), ['Ballpoint pen']);
  assert.deepEqual(findAll('', 'a ratchet'), ['Ratchet']);
  assert.deepEqual(findAll('', 'a ratchet that clicks into place'), ['Ratchet']);
  assert.deepEqual(findAll('', 'an indexing table that clicks into six positions'), ['Geneva drive']);
  assert.deepEqual(findAll('', 'a snap-on lid, it clicks into place'), ['Box with a snap-on lid']);
  assert.deepEqual(findAll('', 'a ratchet with a ball detent'), ['Ratchet', 'Click stop']);
  assert.deepEqual(findAll('Box', 'add a lever that clicks into three positions'), ['Click stop']);
});

test('the ball of a click stop lies in a dimple at every set position and is out of them in between', () => {
  const name = 'Click stop';
  says(name, '0.1 to 0.2 of D', 's = 360/n', 's = W/(n - 1)', 'a = 57.3 * sqrt(h * (D - h)) / R', 'a below 0.4 * s', 'D/2 - h outside the face', '0.2 to 0.3 mm wider than D', 'at 0, -s, -2*s', 'at 0, s, 2*s', 'from 0 to (n - 1) * s');
  const follows = JSON.parse(MECHANISMS.find((m) => m.name === name).about.match(/\[\[0,0\].*?\]\]/)[0]);
  const lever = { n: 3, s: 90 / 2, D: 6, R: 12 };
  const knob = { n: 12, s: 360 / 12, D: 4, R: 14 };
  for (const { n, s, D, R } of [lever, knob]) for (const deep of [0.1, 0.15, 0.2]) for (const carried of [false, true]) {
    const h = deep * D;
    const a = (57.3 * Math.sqrt(h * (D - h))) / R;
    assert.ok(a < 0.4 * s);
    // The face with the dimples is at z = 0 and the ball comes from below, held by the base or carried by the lever.
    const seat = [R, 0, h - D / 2];
    const size = (value) => ({ value, unit: 'mm', source: 'guess' });
    const part = {
      ...emptyPart(),
      params: { a: size(a), h: size(h), s: size(s) },
      joints: [
        { id: 'turn', group: 'lever', type: 'hinge', axis: '+Z', at: [0, 0, 0], min: 0, max: (n - 1) * s, now: 0 },
        { id: 'press', group: 'ball', ...(carried && { on: 'lever' }), type: 'slide', axis: '-Z', min: 0, max: 'h', now: 0 },
      ],
      ties: [{ id: 'click', joints: ['turn', 'press'], follows }],
    };
    assert.deepEqual(linkageProblems(part), []);
    const mechanism = mechanismOf(part);
    const dimples = Array.from({ length: n }, (_, k) => {
      const at = ((carried ? k : -k) * s * Math.PI) / 180;
      return [R * Math.cos(at), R * Math.sin(at), seat[2]];
    });
    const rim = Math.sqrt((D / 2 + 0.1) ** 2 - seat[2] ** 2);
    const edge = ([x, y]) => Array.from({ length: 72 }, (_, i) => [x + rim * Math.cos((i * Math.PI) / 36), y + rim * Math.sin((i * Math.PI) / 36), 0]);
    const at = (turn) => {
      const { values, stuck } = drive(mechanism, { turn: 0, press: 0 }, 'turn', turn);
      assert.equal(stuck, null);
      const holes = (points) => points.map((p) => (carried ? p : pointAt(mechanism.joints, values, 'lever', p)));
      return { values, holes, ball: pointAt(mechanism.joints, values, 'ball', seat) };
    };
    const apart = (p, q) => Math.hypot(...p.map((v, i) => v - q[i]));
    for (let k = 0; k < n; k += 1) {
      const { values, holes, ball } = at(k * s);
      near(values.press, 0);
      near(apart(ball, holes(dimples)[k]), 0);
      if (k < n - 1) near(at((k + 0.5) * s).ball[2] + D / 2, 0);
    }
    for (let turn = 0; turn <= s; turn += s / 60) {
      const { holes, ball } = at(turn);
      const closest = holes(dimples).slice(0, 2);
      if (closest.some((p) => Math.hypot(p[0] - ball[0], p[1] - ball[1]) < rim)) {
        const gap = Math.min(...dimples.slice(0, 2).flatMap((p) => holes(edge(p))).map((p) => apart(p, ball))) - D / 2;
        assert.ok(gap > 0, `the ball runs into the edge by ${-gap} at ${turn}`);
      } else assert.ok(ball[2] + D / 2 < 1e-3, `the ball runs into the face at ${turn}`);
    }
  }
});

test('the pin of a Geneva drive stays in its slot by the stated tables', () => {
  says('Geneva drive', 'crank radius, from the shaft to the middle of the pin, is C * sin(180/n)', "wheel's radius is C * cos(180/n)", 'pointing straight away from the wheel', 'slots are 180/n to each side',
    'at least 0.003 * C', '"+Z" for the crank and "-Z" for the wheel', 'When both axes point the same way, put a minus');
  const { about } = MECHANISMS.find((m) => m.name === 'Geneva drive');
  const C = 100;
  for (const n of [4, 5, 6, 7, 8]) {
    const half = Math.PI / n;
    const [radius, rim] = [C * Math.sin(half), C * Math.cos(half)];
    const table = tableOf(JSON.parse(about.match(new RegExp(`\\nn = ${n}: (.*)`))[1]), {});
    const crank = turns('crank', [0, 0, 1], [0, 0, 0], { min: 0, max: 360 * n });
    const ways = [[[0, 0, -1], table], [[0, 0, 1], table.map(([a, b]) => [a, -b])]];
    for (const [dir, follows] of ways) {
      const joints = [crank, turns('wheel', dir, [C, 0, 0])];
      const at = (to) => ride(joints, [{ id: 'step', joints: ['crank', 'wheel'], follows }], 'crank', to);
      // The slot that the pin meets first, from the wheel's axis to the rim.
      const mouth = [C - rim * Math.cos(half), -rim * Math.sin(half), 0];
      const off = (to) => {
        const values = at(to);
        const [p, q] = [pointAt(joints, values, 'crank', [-radius, 0, 0]), pointAt(joints, values, 'wheel', mouth)];
        return Math.abs((p[0] - C) * q[1] - p[1] * (q[0] - C)) / rim;
      };
      const [enters, leaves] = [90 + 180 / n, 270 - 180 / n];
      for (const [to] of table.slice(1, -1)) assert.ok(off(to) < 0.002 * C, `${n} slots, pair at ${to}: ${off(to)}`);
      for (let to = enters; to <= leaves; to += 1) assert.ok(off(to) < 0.003 * C, `${n} slots at ${to}: ${off(to)}`);
      for (const [to, steps] of [[enters - 1, 0], [360, 1], [360 + enters - 1, 1], [360 * n, n]]) near(Math.abs(at(to).wheel), (steps * 360) / n);
    }
  }
});

test('clockwork tells the time by the stated ratios', () => {
  const name = 'Clockwork with a pendulum';
  const { about } = MECHANISMS.find((m) => m.name === name);
  says(name, '2 * sqrt(L / 994)', '3600 / (N * T)', '994 mm gives 2 s, 559 mm 1.5 s, 248.5 mm 1 s', '30/10 * 32/8 = 12', 'both pairs lie 20 * M apart', 'one group with the anchor');
  for (const [long, seconds] of [[994, 2], [559, 1.5], [248.5, 1]]) {
    near(2 * Math.PI * Math.sqrt(long / 9810), seconds, 0.002);
    near(2 * Math.sqrt(long / 994), seconds, 0.002);
    const [, product, a, b, c, d] = about.match(new RegExp(`(\\d+) for ${seconds} s = (\\d+)/(\\d+) \\* (\\d+)/(\\d+)`)).map(Number);
    near(product, 3600 / (30 * seconds));
    near((a / b) * (c / d), product);
  }
  const line = about.match(/\nTies, train: (.*)/)[1];
  const ratio = (from) => {
    const [, first, second] = line.match(new RegExp(`${from} -(\\d+)/(\\d+)`));
    return -first / second;
  };
  const shafts = ['escape', 'third', 'center', 'stud', 'hour'];
  const joints = shafts.map((group) => turns(group, [0, 1, 0], [0, 0, 0], { min: -36000, max: 36000 }));
  const ties = [['escape', 'third', 'escape to third'], ['third', 'center', 'third to center'], ['center', 'stud', 'center to the wheel on the stud'], ['stud', 'hour', 'stud to hour hand']]
    .map(([a, b, words]) => ({ id: b, joints: [a, b], ratio: ratio(words) }));
  const values = ride(joints, ties, 'escape', 3600);
  near(values.center, 60);
  // The drum goes the other way, so its left side sinks, and with it the weight on a slide along -Z.
  says(name, "hangs at the drum's left", 'slide along "-Z" tied to the drum with ratio -pi * drum diameter / 360');
  const drum = values.center * ratio('center to drum');
  near(pointAt([turns('drum', [0, 1, 0], [0, 0, 0])], { drum: drum / 100 }, 'drum', [-10, 0, 0])[2], (-Math.PI * 20 * -drum) / 100 / 360);
  near(values.hour, 5);
});

// How deep two convex outlines lie in each other, below 0 for the gap between them.
function overlapOf(a, b) {
  const past = ([p, q], other) => {
    const [x, z] = [q[1] - p[1], p[0] - q[0]];
    const out = (v) => ((v[0] - p[0]) * x + (v[1] - p[1]) * z) / Math.hypot(x, z);
    return Math.min(...other.map(out));
  };
  const sides = (shape) => {
    const area = shape.reduce((sum, p, i) => sum + p[0] * shape[(i + 1) % shape.length][1] - p[1] * shape[(i + 1) % shape.length][0], 0);
    const round = area > 0 ? shape : shape.toReversed();
    return round.map((p, i) => [p, round[(i + 1) % round.length]]);
  };
  return -Math.max(...sides(a).map((side) => past(side, b)), ...sides(b).map((side) => past(side, a)));
}

test('the stated anchor lets the escape wheel pass tooth by tooth and holds it in between', () => {
  const name = 'Clockwork with a pendulum';
  const { about } = MECHANISMS.find((m) => m.name === name);
  const corners = (from) => [...about.slice(about.indexOf(from)).matchAll(/\[(-?[\d.]+), (-?[\d.]+)\]/g)].slice(0, 4).map(([, x, z]) => [+x, 0, +z]);
  const [tooth, ...pallets] = ['One tooth with its tip', 'Left: ', 'Right: '].map(corners);
  const tables = [...about.matchAll(/\[\[0,0\].*?\]\]/g)].map(([text]) => JSON.parse(text));
  const [any, follows] = [tableOf(tables[0], { p: 12 }), tableOf(tables[1], {})];
  any.forEach((pair, i) => pair.forEach((v, k) => near(v, follows[i][k])));

  const joints = [turns('wheel', [0, 1, 0], [0, 0, 0]), turns('anchor', [0, 1, 0], [0, 0, 1 / Math.cos(Math.PI / 4)])];
  const ties = [{ id: 'beat', joints: ['wheel', 'anchor'], follows }];
  const flat = ([x, , z]) => [x, z];
  // The gap at each pallet with the wheel at `wheel` and the anchor at `anchor`, for a wheel with a tip of 1 mm radius.
  const gapsAt = (values) => pallets.map((pallet) => {
    const stands = pallet.map((p) => flat(pointAt(joints, values, 'anchor', p)));
    return Math.min(...Array.from({ length: 30 }, (_, k) => -overlapOf(stands, tooth.map((p) => flat(pointAt(joints, { ...values, wheel: values.wheel - 45 + 12 * k }, 'wheel', p))))));
  });
  for (let to = 0; to <= 24; to += 0.1) {
    const gap = Math.min(...gapsAt(ride(joints, ties, 'wheel', to)));
    assert.ok(gap > 0 && gap < 0.03, `gap ${gap} at ${to}`);
  }
  // At the end of each swing the wheel cannot go on by more than a small part of a tooth, unless the anchor swings back.
  for (const to of [3, 9]) {
    const values = ride(joints, ties, 'wheel', to);
    assert.ok(Math.min(...gapsAt({ ...values, wheel: to + 1.2 })) < 0, `held at ${to}`);
  }
});

test('the runner of an umbrella opens all ribs by the same angle over its whole way', () => {
  const name = 'Umbrella or other ribs that open together';
  says(name, 'L = 100, b = 40, s = 50', 'Folded D = 88 gives 13.6 degrees, half open D = 70 gives 44.4, open D = 36 gives 82.1', '-18 to 34', '["sin(B)","-cos(B)",0]', '["-sin(B)","cos(B)",0]', '["a*cos(B)","a*sin(B)",height]',
    '["r*cos(B)","r*sin(B)",height]', '"on" the runner', '[["-down",0],["c-2",0],["c",2],["up-1",2],["up",0]]', '[[-18,0],[13,0],[15,2],[33,2],[34,0]]');
  const { about } = MECHANISMS.find((m) => m.name === name);
  const [a, b, s, H, D] = [10, 40, 50, 150, 70];
  const cosAt = (d) => (b ** 2 + d ** 2 - s ** 2) / (2 * b * d);
  const angleAt = (d) => (Math.acos(cosAt(d)) * 180) / Math.PI;
  for (const [d, stated] of [[88, 13.6], [70, 44.4], [36, 82.1]]) {
    near(angleAt(d), stated, 0.05);
    const angle = Math.acos(cosAt(d));
    near(b * Math.cos(angle) + Math.sqrt(s ** 2 - (b * Math.sin(angle)) ** 2), d);
  }
  const q = cosAt(D);
  const r = a + b * Math.sqrt(1 - q ** 2);
  const follows = JSON.parse(about.match(/\[\[-18,0\].*?\]\]/)[0]);
  assert.deepEqual(tableOf([['-down', 0], ['c-2', 0], ['c', 2], ['up-1', 2], ['up', 0]], { down: 18, up: 34, c: 34 - 1 - 10 - 8 }), follows);

  // `up` is 1 for a crown at the top and -1 for one below, with all heights mirrored.
  const made = (count, up, min = -18) => {
    const part = {
      ...emptyPart(),
      joints: [
        { id: 'runner', group: 'runner', type: 'slide', axis: up > 0 ? '+Z' : '-Z', min, max: 34, now: 0 },
        { id: 'catch', group: 'catch', type: 'slide', axis: '-X', min: 0, max: 2, now: 0 },
      ],
      ties: [{ id: 'press', joints: ['runner', 'catch'], follows }],
    };
    for (let k = 0; k < count; k++) {
      const B = (360 * k) / count;
      const round = (far, z) => [`${far}*cos(${B})`, `${far}*sin(${B})`, up * z];
      const hinge = (group, at, on) => ({ id: group, group, on, type: 'hinge', axis: up > 0 ? [`sin(${B})`, `-cos(${B})`, 0] : [`-sin(${B})`, `cos(${B})`, 0], at, min: -360, max: 360, now: 0 });
      part.joints.push(hinge(`rib_${k}`, round(a, H)), hinge(`strut_${k}`, round(a, H - D), 'runner'));
      part.ties.push({ id: `pin_${k}`, groups: [`strut_${k}`, `rib_${k}`], at: round(r, H - b * q) });
    }
    return part;
  };
  for (const [count, up] of [[3, 1], [8, 1], [6, -1]]) {
    const part = made(count, up);
    assert.deepEqual(linkageProblems(part), []);
    const mechanism = mechanismOf(part);
    let values = Object.fromEntries(part.joints.map((j) => [j.id, 0]));
    for (const to of [...Array.from({ length: 19 }, (_, i) => -i), ...Array.from({ length: 53 }, (_, i) => i - 18)]) {
      const moved = drive(mechanism, values, 'runner', to);
      assert.equal(moved.stuck, null, `at ${to}`);
      values = moved.values;
      near(values.runner, to);
      for (let k = 0; k < count; k++) near(values[`rib_${k}`], angleAt(D - to) - angleAt(D), 0.01);
    }
    near(values.catch, 0);
    near(drive(mechanism, values, 'runner', 25).values.catch, 2);
  }
  // Past the place where rib and strut lie in one line there is no way on.
  assert.notDeepEqual(linkageProblems(made(3, 1, -25)), []);
});

test('a cam takes its follower along by the stated tie and comes back to where it started', () => {
  const name = 'Cam and follower';
  says(name, '"cam" step that names the tie', 'd/2 + roller/2 from the shaft\'s axis', 'ends at the height it starts from', 'Motion: none to send');
  const { about } = MECHANISMS.find((m) => m.name === name);
  assert.doesNotMatch(about, /cannot follow|none between|\{"motion"\}/);
  const lift = 12;
  const follows = JSON.parse(about.match(/"follows".*?(\[\[.*?\]\])/)[1].replaceAll('lift', lift));
  const joints = [turns('cam', [0, 1, 0], [0, 0, 0], { min: 0, max: 360 }), { id: 'follower', group: 'follower', type: 'slide', dir: [0, 0, 1], min: 0, max: lift }];
  const ties = [{ id: 'lift', joints: ['cam', 'follower'], follows }];
  for (const [to, height] of [[60, lift / 2], [150, lift], [330, 0], [360, 0]]) near(ride(joints, ties, 'cam', to).follower, height);
});

const AUTOMATON = 'Automaton or moving figure';

test('a cam or a crank that is named with a moving figure still brings its own notes', () => {
  assert.deepEqual(findAll('', 'an automaton with a cam and follower'), [AUTOMATON, 'Cam and follower']);
  assert.deepEqual(findAll('', 'a flapping bird with a crankshaft'), [AUTOMATON, 'Crank and piston']);
  assert.deepEqual(findAll('Automaton', 'add a cam follower'), [AUTOMATON, 'Cam and follower']);
});

test('the stated eccentric nods a head by 30 degrees, and a stated table lets a cam come later', () => {
  says(AUTOMATON, '4 * E beside the hinge at the neck', "the disc's middle straight above the shaft", 'it nods 30 degrees down', '[[0,0],[p,0],[p + 120,lift],[360,0]]', 'a slide from -lift to 0 and [[0,0],[180,-lift],[360,0]]');
  const crank = turns('crank', [0, 1, 0], [0, 0, 0], { min: 0, max: 360 });
  const wide = { min: -720, max: 720 };
  for (const E of [3, 4]) {
    const joints = [crank, turns('rod', [0, 1, 0], [0, 0, E], { on: 'crank', ...wide }), turns('head', [0, 1, 0], [4 * E, 0, 80], wide)];
    const ties = [pin('rod', 'head', [0, 0, 80])];
    near(Math.abs(ride(joints, ties, 'crank', 180).head), 30, 0.5);
    near(ride(joints, ties, 'crank', 360).head, 0);
  }
  const [p, lift] = [90, 10];
  const joints = [crank, ...['late', 'down'].map((group) => ({ id: group, group, type: 'slide', dir: [0, 0, 1], min: -lift, max: lift }))];
  const ties = [{ id: 'a', joints: ['crank', 'late'], follows: [[0, 0], [p, 0], [p + 120, lift], [360, 0]] }, { id: 'b', joints: ['crank', 'down'], follows: [[0, 0], [180, -lift], [360, 0]] }];
  for (const [to, late] of [[90, 0], [150, lift / 2], [210, lift], [360, 0]]) near(ride(joints, ties, 'crank', to).late, late);
  for (const [to, down] of [[90, -lift / 2], [180, -lift], [360, 0]]) near(ride(joints, ties, 'crank', to).down, down);
});

test('the stated ties of a slide move the nut as the thread does and the belt as its pulley does', () => {
  const slide = 'Linear slide with a screw or belt';
  says(slide, 'ratio pitch / 360 in mm per degree', "pointing against the slide's for a right-handed thread", 'travel * 360 / pitch', 'pi * pulley diameter / 360');
  says('Two-axis table or gantry', 'ratio pitch / 360 in mm per degree', "pointing against the slide's for a right-handed thread", 'both "on" the first carriage\'s group');
  const carriage = { id: 'carriage', group: 'carriage', type: 'slide', dir: [1, 0, 0], min: -500, max: 500 };
  const pitch = 2;
  const screw = turns('screw', [-1, 0, 0], [0, 0, 0]);
  const nut = ride([screw, carriage], [{ id: 'nut', joints: ['screw', 'carriage'], ratio: pitch / 360 }], 'screw', 360).carriage;
  // Free to move, a right-handed screw goes along its own axis. Held in place, it sends the nut the other way.
  near(nut, -pointAt([{ ...screw, rise: pitch }], { screw: 360 }, 'screw', [0, 0, 0])[0]);
  const joints = [turns('pulley', [0, 1, 0], [0, 0, 0]), carriage];
  assert.ok(meshes(joints, [{ id: 'belt', joints: ['pulley', 'carriage'], ratio: (Math.PI * 12) / 360 }], 'pulley', 'pulley', 'carriage', [0, 0, 6], 0) > 0.01);
});

test('the stated ties of a crane lift the hook as fast as the rope runs and keep it upright', () => {
  says('Winch, hoist or crane', 'ratio pi * drum diameter / 360', 'drum diameter over pulley diameter', 'pi * drum diameter / 720', 'the axes of boom, drum and pulley are "-Y"', 'that of "drop" is "+Y"');
  const [drum, pulley, end] = [20, 30, 200];
  const joints = [
    turns('boom', [0, -1, 0], [0, 0, 0]),
    turns('drum', [0, -1, 0], [-40, 0, 0], { on: 'boom' }),
    turns('pulley', [0, -1, 0], [end, 0, 0], { on: 'boom' }),
    turns('drop', [0, 1, 0], [end, 0, 0], { on: 'boom' }),
    { id: 'hook', group: 'hook', on: 'drop', type: 'slide', dir: [0, 0, 1], min: -500, max: 500 },
  ];
  const ties = [
    { id: 'lift', joints: ['drum', 'hook'], ratio: (Math.PI * drum) / 360 },
    { id: 'run', joints: ['drum', 'pulley'], ratio: drum / pulley },
    { id: 'upright', joints: ['boom', 'drop'], ratio: 1 },
  ];
  const front = [end + pulley / 2, 0, 0]; // where the rope leaves the pulley
  assert.ok(meshes(joints, ties, 'drum', 'pulley', 'hook', front, 2) > 0.01);
  const values = ride(joints, ties, 'boom', 40);
  const [top, low] = [front, [front[0], 0, -90]].map((p) => pointAt(joints, values, 'hook', p));
  near(top[0], low[0]);
  near(top[2] - low[2], 90);
  assert.ok(top[2] > 100);
});

test('the pen of a pantograph with the stated bars copies the way of the tracer at the stated scale', () => {
  says('Pantograph', 'L / S from the fixed pivot', 'L / S from the apex', 'L / S along short bar 1 and L - L / S along short bar 2', '360 / 120 = 3', 'four hinges about "+Z"',
    'on the base, -45 to 45', '"on" long bar 1, -45 to 60', 'both -180 to 180', 'groups short bar 1 and short bar 2, at the tracer', '0.05 to 0.06 wide', 'no further than 0.1 from the pivot');
  const { about } = MECHANISMS.find((m) => m.name === 'Pantograph');
  const pose = about.match(/\nModel it in this pose.*/)[0];
  const L = 300;
  const across = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  for (const S of [1.5, 2, 2.5, 3]) {
    const stated = (what) => {
      const place = pose.match(new RegExp(`${what} \\(([^()]+), ([^()]+)\\)`)).slice(1);
      return [...place.map((v) => evaluate(v, { L, S })), 0];
    };
    const [pivot, apex, one, two, tracer, pen] = ['fixed pivot at', 'apex', 'pin of short bar 1', 'pin of short bar 2', 'tracer', 'pen'].map(stated);
    [[pivot, apex, L], [apex, pen, L], [pivot, one, L / S], [apex, two, L / S], [one, tracer, L / S], [two, tracer, L - L / S]].forEach(([p, q, long]) => near(across(p, q), long));

    const hinge = (group, at, min, max, on) => ({ id: group, group, on, type: 'hinge', axis: '+Z', at, min, max, now: 0 });
    const part = {
      ...emptyPart(),
      joints: [hinge('long_1', pivot, -45, 45), hinge('long_2', apex, -45, 60, 'long_1'), hinge('short_1', one, -180, 180, 'long_1'), hinge('short_2', two, -180, 180, 'long_2')],
      ties: [{ id: 'tracer', groups: ['short_1', 'short_2'], at: tracer }],
    };
    assert.deepEqual(linkageProblems(part), []);

    const mechanism = mechanismOf(part);
    let values = Object.fromEntries(part.joints.map((j) => [j.id, 0]));
    const at = (group, p) => pointAt(mechanism.joints, values, group, p);
    const reached = [[tracer, pen]];
    for (const [turn, open] of [[-45, -45], [-45, 60], [0, 30], [20, -20], [45, 60], [45, -45]]) {
      for (const [id, to, held] of [['long_1', turn, 'long_2'], ['long_2', open, 'long_1']]) {
        const moved = drive(mechanism, values, id, to, [held]);
        assert.equal(moved.stuck, null, `${id} to ${to} at scale ${S}`);
        values = moved.values;
      }
      const [t, p] = [at('short_2', tracer), at('long_2', pen)];
      near(across(t, at('short_1', tracer)), 0);
      near(across(p, pivot) / across(t, pivot), S, S / 100);
      near(p[0] * t[1] - p[1] * t[0], 0, 0.1);
      for (const [t0, p0] of reached) {
        assert.ok(across(t, t0) > 10, 'the tracer goes to another place');
        near(across(p, p0) / across(t, t0), S, S / 100);
      }
      reached.push([t, p]);
      // Bars in one layer stay apart, and the tracer clears the base.
      const shut = Math.sin(((open + 2 * Math.asin(0.6) * (180 / Math.PI)) * Math.PI) / 180);
      assert.ok(Math.min(L / S, L - L / S) * shut > 2 * 0.06 * L);
      assert.ok(across(t, pivot) > 0.15 * L);
    }
  }
});

test('the stated tie rod turns both front wheels by the same angle', () => {
  says('Wheels on axles', '-360 to 360 degrees', '-30 to 30', '"on" the left upright', 'groups tie rod and right upright, at the end of the right arm');
  const up = [0, 0, 1];
  const joints = [
    turns('left', up, [0, 20, 0], { min: -30, max: 30 }),
    turns('right', up, [0, -20, 0], { min: -30, max: 30 }),
    turns('rod', up, [-10, 20, 0], { on: 'left' }),
    turns('wheel', [0, 1, 0], [0, 20, 0], { on: 'left', min: -360, max: 360 }),
  ];
  const ties = [{ id: 'pin', groups: ['rod', 'right'], at: [-10, -20, 0] }];
  for (const to of [30, -30]) {
    const { values, stuck } = drive({ joints, ties }, { left: 0, right: 0, rod: 0, wheel: 0 }, 'left', to);
    assert.equal(stuck, null);
    near(values.right, to);
    near(values.rod, -to);
    // The wheel's front goes with the upright.
    near(pointAt(joints, values, 'wheel', [10, 20, 0])[1], 20 + 10 * Math.sin((to * Math.PI) / 180));
  }
});

test('a vehicle on the stated tracks turns all wheels of one side together while the other side stands still', () => {
  says('Vehicle on tracks', 'sprocket and idler 0.16 across', 'road wheels 0.12', '0.8 apart', '0.16 from one to the next with four', '0.05 higher', '0.02 thick', 'in the order sprocket, road wheels from that end to the other, idler',
    'group of its own without a joint', 'All axes point the same way, on both sides', 'ratio sprocket diameter over wheel diameter', 'No tie between left and right');
  const [L, t] = [200, 0.02];
  const [big, small] = [0.16, 0.12];
  const high = (d, up) => t + up + d / 2;
  const wheels = [
    { name: 'sprocket', y: -0.4, z: high(big, 0.05), d: big },
    ...[-0.24, -0.08, 0.08, 0.24].map((y, i) => ({ name: `road_${i + 1}`, y, z: high(small, 0), d: small })),
    { name: 'idler', y: 0.4, z: high(big, 0.05), d: big },
  ].map(({ name, ...sizes }) => ({ name, ...Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, v * L])) }));
  const belt = { kind: 'belt', around: wheels.map(({ y, z, d }) => ({ c: [y, z], d })), t: t * L };
  const part = { ...emptyPart(), joints: [], ties: [], features: [{ id: 'hull', type: 'box', at: [0, 0, 0.18 * L], size: [0.4 * L, 0.8 * L, 0.2 * L] }] };
  for (const [side, x] of [['left', -0.34 * L], ['right', 0.22 * L]]) {
    part.features.push({ id: `${side}_track`, type: 'extrude', group: `${side}_track`, axis: '+X', at: [x, 0, 0], depth: 0.12 * L, shape: belt });
    for (const { name, y, z, d } of wheels) {
      const group = `${side}_${name}`;
      const ratio = wheels[0].d / d;
      part.features.push({ id: group, type: 'cylinder', group, axis: '+X', at: [x, y, z], d, h: 0.12 * L });
      part.joints.push({ id: group, group, type: 'hinge', axis: '+X', at: [x, y, z], min: -360 * ratio, max: 360 * ratio, now: 0 });
      if (name !== 'sprocket') part.ties.push({ id: `${group}_tie`, joints: [`${side}_sprocket`, group], ratio });
    }
  }
  const { outer } = beltOutline(belt, Number);
  near(Math.min(...outer.sides.map(({ to }) => to[1])), 0);
  assert.deepEqual(linkageProblems(part), []);
  assert.deepEqual(beltProblems(part), []);
  // The check leaves out pulleys with two hinges on one axis, as left and right have here, so each side is also tried alone.
  for (const side of ['left', 'right']) {
    const [features, joints, ties] = [part.features, part.joints, part.ties].map((list) => list.filter(({ id }) => id.startsWith(side)));
    assert.deepEqual(beltProblems({ ...part, features, joints, ties }), []);
    assert.equal(beltProblems({ ...part, features, joints, ties: ties.slice(1) }).length, 1);
  }

  const still = Object.fromEntries(part.joints.map((j) => [j.id, 0]));
  for (const [side, other] of [['left', 'right'], ['right', 'left']]) for (const to of [360, -360]) {
    const { values, stuck } = drive(mechanismOf(part), still, `${side}_sprocket`, to);
    assert.equal(stuck, null);
    for (const { name, d } of wheels) {
      near(values[`${side}_${name}`] * d, to * wheels[0].d);
      near(values[`${other}_${name}`], 0);
    }
  }
});

test('tracks take nothing over from a toy car, a cart or a belt drive', () => {
  assert.deepEqual(findAll('', 'a toy car'), ['Wheels on axles']);
  assert.deepEqual(findAll('', 'a cart'), ['Wheels on axles']);
  assert.deepEqual(findAll('', 'a timing belt'), ['Belt or chain drive']);
  assert.deepEqual(findAll('', 'a belt drive with a sprocket'), ['Belt or chain drive']);
  assert.deepEqual(findAll('', 'a tracked robot with a gripper'), ['Vehicle on tracks', 'Gripper']);
});

test('a conveyor and a belt drive are told apart', () => {
  for (const said of ['a conveyor belt', 'a roller conveyor']) assert.deepEqual(findAll('', said), ['Conveyor'], said);
  for (const said of ['a belt drive', 'a belt drive with two pulleys']) assert.deepEqual(findAll('', said), ['Belt or chain drive'], said);
  assert.deepEqual(findAll('', 'a conveyor belt with a chain drive'), ['Conveyor', 'Belt or chain drive']);
});

test('a conveyor of the stated sizes keeps its pieces clear, and its belt turns drums and rollers the same way', () => {
  says('Conveyor', 'The middles of the drums are 0.84 apart, each 0.08 from the end', '1 long, 0.1 high', "The belt's top then stands 0.01 above them", 'bars 0.03 across', 'middle 0.02 below that of the drums', 'both 0.1 across', '0.01 thick',
    'a flat smooth plate 0.015 thick', 'its top 0.3 mm below', '0.06 from the middle of the driven drum and 0.08 from that of the idler', '0.05 across and as long as the drums', 'at least 0.1 from the middle of a drum',
    'a block 0.07 long and high', '0.04 longer than itself', 'All axes are "+Y"', 'from 0 to 360 times its ratio', "ratio driven drum's diameter over the other's", 'the carrying rollers if any from there to the idler', 'no tie: each turns freely');
  const L = 300;
  const [drum, small, t, end] = [0.1 * L, 0.05 * L, 0.01 * L, 0.42 * L];
  const rollers = [0.3, 0.2, 0.1, 0, -0.1, -0.2, -0.3].map((x, i) => ({ name: `roller_${i + 1}`, c: [x * L, (drum - small) / 2], d: small }));
  const round = [{ name: 'driven', c: [end, 0], d: drum }, ...rollers, { name: 'idler', c: [-end, 0], d: drum }];
  const shape = { kind: 'belt', around: round.map(({ c, d }) => ({ c, d })), t };
  const belt = { id: 'belt', type: 'extrude', group: 'belt', axis: '+Y', at: [0, -0.1 * L, 0], depth: 0.2 * L, shape };
  const joints = round.map(({ name, c: [x, z], d }) => ({ id: name, group: name, type: 'hinge', axis: '+Y', at: [x, 0, z], min: 0, max: (360 * drum) / d, now: 0 }));
  const ties = round.slice(1).map(({ name, d }) => ({ id: `${name}_tie`, joints: ['driven', name], ratio: drum / d }));
  const turning = round.map(({ name, c: [x, z], d }) => ({ id: name, type: 'cylinder', group: name, axis: '+Y', at: [x, -0.11 * L, z], d, h: 0.22 * L }));
  const part = { ...emptyPart(), features: [...turning, belt], joints, ties };
  assert.deepEqual(linkageProblems(part), []);
  assert.deepEqual(beltProblems(part), []);
  assert.equal(beltProblems({ ...part, ties: ties.slice(1) }).length, 1);

  const { values, stuck } = drive(mechanismOf(part), Object.fromEntries(joints.map((j) => [j.id, 0])), 'driven', 90);
  assert.equal(stuck, null);
  for (const { name, d } of round) near(values[name] * d, 90 * drum);
  // The top of the drum starts towards +X.
  assert.ok(pointAt([turns('driven', [0, 1, 0], [0, 0, 0])], { driven: 5 }, 'driven', [0, 0, drum / 2])[0] > 0);

  const ends = beltOutline(shape, Number).outer.sides.map(({ to }) => to[1]);
  near(Math.max(...ends), 0.05 * L + 0.01 * L);
  near(Math.min(...ends), -0.06 * L);
  const [bedLow, barHigh, barLow] = [drum / 2 - 0.3 - 0.015 * L, -0.005 * L, -0.035 * L];
  assert.ok(barHigh < bedLow && barHigh < drum / 2 - small && barLow > -drum / 2);
  // The idler still clears the bed and the first roller when it is moved all the way in, and its slot stays inside the side frame.
  assert.ok(0.08 * L - 0.02 * L > drum / 2 && Math.hypot(0.1 * L - 0.02 * L, (drum - small) / 2) > (drum + small) / 2);
  assert.ok((0.07 + 0.04) / 2 < 0.08 && 0.07 < 0.1);
});

test('a telescoping pole gets a gap, an overlap, stops and slides on each other', () => {
  says('Telescoping pole or nested slide', 'Longest A = N * L - (N - 1) * V', 'Shortest = L + (N - 1) * E', 'at least 1.5 times the outside width', '2 * (T + H + G) narrower', '"on" the stage before it, from 0 to L - E - V', 'tie nothing');
  assert.deepEqual(findAll('', 'a robot arm that extends'), ['Robot arm']);
});

test('the foot of a folding stand reaches its notch at each stated lean', () => {
  says('Stand that folds flat', 'P = 0.42 * R', 'S = 0.47 * R', 'D = T / 2 + G below', 'sqrt(S^2 - (P * sin(A) + D)^2) + P * cos(A)', '"on" the back rest', 'about "+X", 0 to 90', 'about "-X"',
    '109, 127 and 145 degrees for a lean of 55, 65 and 75', 'one fixed piece without joints');
  const [R, T, G] = [100, 6, 0.5];
  const [P, S, D] = [0.42 * R, 0.47 * R, T / 2 + G];
  const joints = [turns('rest', [1, 0, 0], [0, 0, 0]), turns('strut', [-1, 0, 0], [0, P, 0], { on: 'rest' })];
  for (const [lean, stated] of [[55, 109], [65, 127], [75, 145]]) {
    const a = (lean * Math.PI) / 180;
    const strut = lean + (Math.asin((P * Math.sin(a) + D) / S) * 180) / Math.PI;
    assert.equal(Math.round(strut), stated);
    const foot = pointAt(joints, { rest: lean, strut }, 'strut', [0, P + S, 0]);
    [0, Math.sqrt(S ** 2 - (P * Math.sin(a) + D) ** 2) + P * Math.cos(a), -D].forEach((v, k) => near(foot[k], v));
  }
});

test('a lid on the stated axis opens to 110 degrees without running into the box or its lip', () => {
  says('Box with a hinged lid', "behind the back wall by the knuckles' radius plus 0.3 mm", 'level with the parting line', '1.5 to 3 mm high', 'more than lip height * lip height / (2 * distance from the axis to the lip\'s front)', 'its axis is "-X"', 'about 110');
  const [behind, wall, tall, lip] = [3.3, 2, 15, 3];
  for (const deep of [25, 80]) {
    // Seen from the side, with the axis at y = 0 on the parting line z = 0.
    const [back, front] = [-behind, -behind - deep];
    const room = Math.max(0.2, (1.05 * lip ** 2) / (2 * (deep + behind - wall)));
    const inBox = ([, y, z]) => y > front + 1e-6 && y < back - 1e-6 && z < -1e-6;
    const inLip = ([, y, z]) => y > front + wall + room && y < back - wall - room && z < lip;
    const joints = [turns('lid', [-1, 0, 0], [0, 0, 0], { min: 0, max: 110 })];
    for (let angle = 0; angle <= 110; angle += 0.25) {
      for (const y of [front, front + wall, back - wall, back]) for (let z = 0; z <= tall; z += 0.5) {
        const p = pointAt(joints, { lid: angle }, 'lid', [0, y, z]);
        assert.ok(!inBox(p) && !inLip(p), `depth ${deep}, ${angle} degrees, from ${y}, ${z}`);
      }
    }
  }
});

test('telescoping tubes get an overlap, a stop, a lock and slides on each other', () => {
  says('Tripod or stand with adjustable height', 'at least 1.5 times the outside of the smaller tube', 'Hollow: ', 'so the tubes cannot come apart', 'Clamp screw: ', 'Spring button: ', 'Split collar: ', '"on" the group of the next larger tube', 'an expression of the sizes');
  assert.deepEqual(findAll('', 'a scissor lift with adjustable height'), ['Scissor lift']);
  assert.deepEqual(findAll('', 'a phone stand with adjustable height'), ['Stand that folds flat', 'Tripod or stand with adjustable height']);
});

// Whether blades of the stated outline, all swung by `swing`, leave nothing open within the radius 1.
function shuts(count, wide, pivot, swing) {
  const blade = [turns('blade', [0, 0, 1], [pivot, 0, 0])];
  for (let r = 0; r <= 1; r += 0.05) for (let a = 0; a < 360 / count; a += 2) {
    const covered = Array.from({ length: count }, (_, k) => ((a + (k * 360) / count) * Math.PI) / 180).some((angle) => {
      const [x, y] = pointAt(blade, { blade: -swing }, 'blade', [r * Math.cos(angle), r * Math.sin(angle), 0]);
      const [far, round] = [Math.hypot(x, y), (Math.atan2(y, x) * 180) / Math.PI];
      return far >= 1 && far <= 1 + wide && round >= 0 && round <= 130;
    });
    if (!covered) return false;
  }
  return true;
}

test('turning the ring of an iris swings every blade by the same stated angle and shuts it', () => {
  const name = 'Iris that opens and closes';
  says(name, 'from angle 0 to 130', 'P = R + W + 0.2 * R', 'no two share a height', 'groups turning ring and blade in this order', '0 when open to 20 when shut', "Send it before the blades' joints", '"at":["p*cos(A+a)","p*sin(A+a)",z] and "along":["cos(A+s)","sin(A+s)",0]');
  const row = /N = (\d+) to (\d+): W = ([\d.]+) \* R, P = ([\d.]+) \* R\. Drive pin at radius ([\d.]+) \* R, angle ([\d.]+)\. Slot direction (-[\d.]+), its middle at radius ([\d.]+) \* R, angle ([\d.]+), travel ([\d.]+) \* R\. Each blade swings ([\d.]+)\./g;
  const rows = [...MECHANISMS.find((m) => m.name === name).about.matchAll(row)].map((found) => found.slice(1).map(Number));
  assert.deepEqual(rows.map(([from, to]) => [from, to]), [[5, 7], [8, 12]]);
  const R = 30;
  const round = (far, deg) => [far * R * Math.cos((deg * Math.PI) / 180), far * R * Math.sin((deg * Math.PI) / 180), 0];
  for (const [from, to, wide, pivot, pin, pinAt, slot, middle, middleAt, travel, swing] of rows) {
    near(pivot, 1 + wide + 0.2);
    for (let count = from; count <= to; count++) {
      const blades = Array.from({ length: count }, (_, k) => ({ id: `blade_${k + 1}`, A: (k * 360) / count }));
      const part = {
        ...emptyPart(),
        joints: [
          { id: 'ring', group: 'ring', axis: '+Z', at: [0, 0, 0], min: 0, max: 20, now: 0 },
          ...blades.map(({ id, A }) => ({ id, group: id, axis: '+Z', at: round(pivot, A), min: -90, max: 90, now: 0 })),
        ],
        ties: blades.map(({ id, A }) => ({ id: `${id}_pin`, groups: ['ring', id], at: [`${pin * R}*cos(${A}+${pinAt})`, `${pin * R}*sin(${A}+${pinAt})`, 0], along: [`cos(${A}+${slot})`, `sin(${A}+${slot})`, 0] })),
      };
      assert.deepEqual(linkageProblems(part), []);
      const { joints, ties } = mechanismOf(part);
      let before = 0;
      for (const turn of [5, 10, 15, 20]) {
        const values = ride(joints, ties, 'ring', turn);
        assert.ok(values.blade_1 > before + 3, `${count} blades, ring at ${turn}: ${values.blade_1}`);
        for (const { id } of blades) near(values[id], values.blade_1);
        before = values.blade_1;
      }
      near(before, swing, 0.2);
      assert.ok(shuts(count, wide, pivot, before), `${count} blades leave a hole`);
      assert.ok(!shuts(count, wide, pivot, before - 5));
      // At both ends of its way the pin is as far from the middle of its slot as half the travel, and clear of the other blades.
      for (const turn of [0, 20]) {
        const at = pointAt(joints, ride(joints, ties, 'ring', turn), 'blade_1', round(pin, pinAt));
        assert.ok(Math.hypot(...at) > (1 + wide + 0.05) * R);
        const seen = round(Math.hypot(...at) / R, (Math.atan2(at[1], at[0]) * 180) / Math.PI - turn);
        near(Math.hypot(...seen.map((v, i) => v - round(middle, middleAt)[i])), (travel * R) / 2, 0.1);
      }
    }
  }
});

test('a snap-on lid comes straight off', () => {
  says('Box with a snap-on lid', '0.1 to 0.3 mm of room', 'one slide along "+Z"', 'No hinge', 'Notch: ');
});

test('a sliding lid gets grooves with play, a stop, a notch and a slide', () => {
  says('Box with a sliding lid', '0.2 to 0.4 mm', '"pocket" step in the box, "for" the lid', 'Low wall:', 'Stop:', 'Finger notch:', 'a group of its own with one slide along the grooves', "from 0 to 0.9 of the lid's length");
});

test('a lead screw alone gives way to the thing it is a piece of', () => {
  assert.equal(find('', 'a lead screw, this lead screw\nthe lead screw of a bench vise'), 'Bench vise');
  assert.equal(find('', 'a lead screw for a scissor lift'), 'Scissor lift');
  assert.equal(find('', 'a robot arm on a linear rail'), 'Robot arm');
});

test('a rotor with blades at the stated angles joins its hub and pushes the air the stated way', () => {
  const rotor = 'Windmill, fan, propeller or water wheel';
  says(rotor, '"loft" along the blade with "ruled":false', '"repeat":{"circle":', 'sqrt(H^2 - (W * cos(A) / 2)^2) - 1.5 mm', 'turned about "+Y", blow to the front, -Y', 'Wind from the front turns them about "-Y"', 'A flat rotor turned about "+Z" blows down', 'the rotor is "on" it', 'From the tips to a guard 5 to 10 mm', 'no twist');
  const { about } = MECHANISMS.find((m) => m.name === rotor);
  const angles = [/propeller about (\d+), (\d+), (\d+) and (\d+) degrees/, /wind turbine (\d+), (\d+), (\d+) and (\d+)\./].map((row) => about.match(row).slice(1).map(Number));
  // A fan's blade follows a screw: the tangent of its angle times its radius stays about the same.
  const rise = angles[0].map((a, i) => Math.tan((a * Math.PI) / 180) * [0.2, 0.35, 0.6, 1][i]);
  assert.ok(Math.max(...rise) / Math.min(...rise) < 1.1, `${rise}`);
  for (const row of angles) assert.deepEqual([...row].sort((a, b) => b - a), row);

  // Seen along the blade, its width goes [cos, sin] in the two sketch directions, the second along the shaft.
  const pushes = (axis, tip, wide, shaft) => {
    const joints = [turns('rotor', axis, [0, 0, 0])];
    const went = pointAt(joints, { rotor: 0.1 }, 'rotor', tip).map((v, k) => v - tip[k]);
    const speed = went.reduce((sum, v, k) => sum + v * wide[k], 0);
    assert.ok(Math.abs(speed) > 1e-3);
    return -Math.sign(speed) * shaft; // the leaning face sends the air back along the shaft when it moves with the width
  };
  assert.equal(pushes([0, 1, 0], [0, 0, 50], [1, 0, 0], 1), -1, 'to -Y');
  assert.equal(pushes([0, 0, 1], [50, 0, 0], [0, 1, 0], 1), -1, 'down');

  const [H, W, A] = [20, 30, (50 * Math.PI) / 180];
  const start = Math.sqrt(H ** 2 - ((W * Math.cos(A)) / 2) ** 2) - 1.5;
  assert.ok(Math.hypot(start, (W * Math.cos(A)) / 2) < H - 1, 'the corners of the blade are inside the hub');
});

test('a fan that is bought brings no blades to a part with a name either', () => {
  for (const said of ['add a fan mount', 'add a fan cover', 'add a hole for a fan', 'add a 40 mm fan']) assert.deepEqual(findAll('Box', said), [], said);
  assert.deepEqual(findAll('Fan mount'), []);
  assert.deepEqual(findAll('Fan cover'), []);
  assert.deepEqual(findAll('Desk fan'), ['Windmill, fan, propeller or water wheel']);
});

test('a cylinder alone gives way to the thing it is a piece of', () => {
  assert.deepEqual(findAll('', 'a robot arm with linear actuators, each linear actuator with a motor'), ['Robot arm']);
  assert.deepEqual(findAll('', 'a scissor lift with a hydraulic cylinder'), ['Scissor lift']);
  assert.deepEqual(findAll('', 'an excavator with three hydraulic cylinders'), ['Arm moved by cylinders']);
});

test('the pairs of pins stated for cylinders fit their stroke and never turn the tube back', () => {
  says('Arm moved by cylinders', 'c = sqrt(p^2 + q^2 - 2 * p * q * cos(f))', 'p = 0.4 q, f from 40 to 100', 'q = 0.4 p, f from 70 to 120', 'q = 0.35 p, f from 8 to 58', 'at least stroke + 2.2 D', '0.08 to 0.15 of shut', 't = acos((p^2 + c^2 - q^2) / (2 * p * c))');
  for (const [p, q, from, to] of [[0.4, 1, 40, 100], [1, 0.4, 70, 120], [1, 0.35, 8, 58]]) {
    const long = (f) => Math.sqrt(p * p + q * q - 2 * p * q * Math.cos((f * Math.PI) / 180));
    const tube = (f) => Math.acos((p * p + long(f) ** 2 - q * q) / (2 * p * long(f)));
    assert.ok(long(from) >= long(to) - long(from) + 2.2 * 0.15 * long(from), `${p} ${q}: the rod comes out`);
    const way = Math.sign(tube(to) - tube(from));
    for (let f = from; f < to; f++) assert.equal(Math.sign(tube(f + 1) - tube(f)), way, `${p} ${q}: the tube turns back at ${f}`);
  }
});

test('no two mechanisms share a name or a word', () => {
  const twice = (all) => all.filter((one, i) => all.indexOf(one) !== i);
  assert.deepEqual(twice(MECHANISMS.map((m) => m.name)), []);
  assert.deepEqual(twice(MECHANISMS.flatMap((m) => m.words)), []);
});

test('gyroscopes, rings in each other and joysticks are found, and a camera gimbal stays a pan and tilt mount', () => {
  for (const said of [
    'make me a gyroscope', 'two gyroscopes', 'a gyro with a stand', 'gimbal rings', 'three nested rings', 'rings inside each other', 'rings that turn inside each other', 'a ring in a ring',
    'joystick', 'a joystick with a round knob', 'a joy stick', 'a thumbstick', 'two thumb sticks', 'an analog stick', 'a joystick gimbal',
  ]) assert.deepEqual(findAll('', said), ['Gyroscope, gimbal rings or joystick'], said);
  for (const said of ['camera gimbal', 'a gimbal', 'a three axis gimbal']) assert.deepEqual(findAll('', said), ['Pan and tilt mount or turntable'], said);
  for (const said of ['a stand for my joystick', 'a joystick holder', 'a gyro sensor', 'a box for a joystick module', 'a ring', 'a key ring', 'a stick']) assert.deepEqual(findAll('', said), [], said);
});

test('a robot arm with a turntable is still a robot arm', () => {
  for (const said of ['a robot arm with a turntable', 'a turntable with a robot arm on it', 'a turntable, this turntable\nthe turntable of the robot arm', 'a 5-axis arm on a rotating base']) {
    assert.deepEqual(findAll('', said), ['Robot arm'], said);
  }
  assert.deepEqual(findAll('Robot arm', 'add a turntable'), ['Robot arm']);
  assert.deepEqual(findAll('Box', 'put it on a lazy susan, add a lazy susan'), ['Pan and tilt mount or turntable']);
});

test('the links of a robot arm just clear each other at the least angle that is stated', () => {
  says('Robot arm', 'atan(w / c) + asin((h + p) / sqrt(w^2 + c^2))', 'atan(k / s) + asin((w + p) / sqrt(s^2 + k^2))', 'With c = h + p it is 90', 'With w = -(h + p) it is 0', '180 is straight', 'by 90 less the least angle');
  const deg = 180 / Math.PI;
  const folded = (w, c, reach) => (Math.atan(w / c) + Math.asin(reach / Math.hypot(w, c))) * deg;
  // The axis is at 0, the link before hangs down from it with its solid part at x <= w, z <= -c, and the next link folds from +X.
  const lies = (angle, s, k) => {
    const a = angle / deg;
    return [s * Math.sin(a) - k * Math.cos(a), -s * Math.cos(a) - k * Math.sin(a)];
  };
  const crosses = (angle, w, c, h) => Array.from({ length: 4001 }, (_, i) => lies(angle, i / 20, h)).some(([x, z]) => x < w && z < -c);
  const p = 1;
  for (const [w, c, h] of [[10, 24, 12], [14, 20, 9], [0, 30, 14], [-5, 20, 10]]) {
    const least = folded(w, c, h + p);
    assert.ok(!crosses(least, w, c, h), `${[w, c, h]} at ${least}`);
    assert.ok(crosses(least - 8, w, c, h), `${[w, c, h]} below ${least}`);
  }
  near(folded(10, 13, 13), 90);
  near(folded(-13, 26, 13), 0);
  for (const [w, s, k] of [[12, 80, 20], [30, 110, 25]]) near(lies(folded(k, s, w + p), s, k)[0], w + p); // a thicker part further out
});

test('a SCARA robot wins over a robot arm, which is still found by its own name', () => {
  for (const said of ['make me a SCARA robot', 'a scara', 'a scara arm', 'a selective compliance arm', 'a robot arm, a robotic arm of the SCARA kind', 'a SCARA robot with a turntable']) {
    assert.deepEqual(findAll('', said), ['SCARA robot'], said);
    assert.deepEqual(findAll(said), ['SCARA robot'], said);
  }
  assert.deepEqual(findAll('SCARA', 'use a robot arm'), ['SCARA robot']);
  assert.deepEqual(findAll('', 'a SCARA robot with a gripper'), ['SCARA robot', 'Gripper']);
  assert.deepEqual(findAll('', 'a robot arm'), ['Robot arm']);
});

test('the quill of a SCARA robot stays upright and clears column and inner arm at the stated limits', () => {
  says('SCARA robot', 'Inner arm 0.5 to 0.55', '0.2 to 0.24 across', '0.14 to 0.18 wide', '130 degrees each way', '145 each way', '"on" the inner arm', '"on" the outer arm', 'slides along "-Z", "on" the sleeve',
    'sqrt(A^2 + B^2 + 2 * A * B * cos(E))', 'B * sin(E)');
  const up = [0, 0, 1];
  for (const A of [0.5, 0.55]) {
    const B = 1 - A;
    const joints = [
      turns('inner', up, [0, 0, 0]), turns('outer', up, [A, 0, 0], { on: 'inner' }), turns('sleeve', up, [1, 0, 0], { on: 'outer' }),
      { id: 'quill', group: 'quill', on: 'sleeve', type: 'slide', dir: [0, 0, -1], min: 0, max: 0.3 },
    ];
    for (const E of [-145, -90, 0, 90, 145]) {
      const values = { inner: 0, outer: E, sleeve: 70, quill: 0.3 };
      const [top, tip] = [0.6, 0.4].map((z) => pointAt(joints, values, 'quill', [1, 0, z]));
      const a = (E * Math.PI) / 180;
      near(Math.hypot(tip[0], tip[1]), Math.sqrt(A ** 2 + B ** 2 + 2 * A * B * Math.cos(a)));
      near(tip[1], B * Math.sin(a));
      near(tip[2], 0.1);
      near(Math.hypot(top[0] - tip[0], top[1] - tip[1]), 0);
      if (Math.abs(E) === 145) assert.ok(Math.hypot(tip[0], tip[1]) > 0.12 + 0.05 && Math.abs(tip[1]) > 0.09 + 0.05);
    }
  }
});

test('a delta robot wins over a robot arm, which is still found by its own name', () => {
  for (const said of ['make a delta robot', 'a robot arm, a robotic arm of the delta robot kind', 'a delta robot with a turntable']) {
    assert.deepEqual(findAll('', said), ['Delta robot'], said);
    assert.deepEqual(findAll(said), ['Delta robot'], said);
  }
  assert.deepEqual(findAll('', 'a delta robot with a gripper'), ['Delta robot', 'Gripper']);
  for (const said of ['a delta wing', 'a river delta', 'two parallel arms']) assert.equal(find('', said), undefined, said);
});

test('the lower plate of a delta robot goes straight up and down and stays on all six rods by the stated joints and ties', () => {
  says('Delta robot', 'a is from the upright middle axis to an arm\'s hinge, 0.25 to 0.35', '0.35 to 0.45', '0.1 to 0.15', '["r*cos(B)-e*sin(B)","r*sin(B)+e*cos(B)",z]', 'out = a + L - b and drop = sqrt(R*R - out*out)',
    'R = 100, a = 30, L = 40, b = 12, w = 8 give out = 58 and drop = 81.46', '["-sin(B)","cos(B)",0], so that positive swings it down, -40 to 60', '["drop*cos(B)","drop*sin(B)","-out"]', '"-2*R" to "2*R"',
    'two with "ratio" 1', '61.7 at -40, 81.5 at 0 and 127.1 at 60', '97 degrees in the example: past it the plate comes back up', 'reach at most 0.08 from the hinge\'s axis');
  const made = ({ a, L, b, R = 100, w = 8 }) => {
    const out = a + L - b;
    const drop = Math.sqrt(R * R - out * out);
    const wide = { min: -360, max: 360, now: 0 };
    const slide = (group, axis, on) => ({ id: group, group, on, type: 'slide', axis, min: -2 * R, max: 2 * R, now: 0 });
    const part = { ...emptyPart(), joints: [slide('across', '+X'), slide('along', '+Y', 'across'), slide('plate', '+Z', 'along')], ties: [] };
    const rods = [];
    [0, 120, 240].forEach((B, k) => {
      const place = (r, e, z) => [`${r}*cos(${B})-${e}*sin(${B})`, `${r}*sin(${B})+${e}*cos(${B})`, z];
      const axis = [`-sin(${B})`, `cos(${B})`, 0];
      part.joints.push({ id: `arm_${k}`, group: `arm_${k}`, type: 'hinge', axis, at: place(a, 0, 0), min: -40, max: 60, now: 0 });
      if (k) part.ties.push({ id: `same_${k}`, joints: ['arm_0', `arm_${k}`], ratio: 1 });
      [-w, w].forEach((e, side) => {
        const rod = `rod_${k}_${side}`;
        const [top, low] = [place(a + L, e, 0), place(b, e, -drop)];
        part.joints.push(
          { id: `${rod}_ball`, group: `${rod}_ball`, on: `arm_${k}`, type: 'hinge', axis, at: top, ...wide },
          { id: rod, group: rod, on: `${rod}_ball`, type: 'hinge', axis: [`${drop}*cos(${B})`, `${drop}*sin(${B})`, -out], at: top, ...wide },
        );
        part.ties.push({ id: `${rod}_end`, groups: [rod, 'plate'], at: low });
        rods.push({ rod, arm: `arm_${k}`, hub: place(a, e, 0).map((v) => evaluate(v)), top: top.map((v) => evaluate(v)), low: low.map((v) => evaluate(v)) });
      });
    });
    part.features = ['plate', ...[0, 1, 2].map((k) => `arm_${k}`), ...rods.map(({ rod }) => rod)].map((group) => ({ id: `${group}_body`, group, type: 'sphere', at: [0, 0, 0], d: 1 }));
    return { part, rods, drop };
  };
  const apart = (p, q) => p.map((v, i) => v - q[i]);
  const long = (v) => Math.hypot(...v);
  for (const sizes of [{ a: 30, L: 40, b: 12 }, { a: 25, L: 35, b: 10 }, { a: 25, L: 35, b: 15 }, { a: 35, L: 45, b: 10 }, { a: 35, L: 45, b: 15 }]) {
    const { part, rods, drop } = made(sizes);
    const { a, L, b } = sizes;
    assert.deepEqual(linkageProblems(part), []);
    assert.deepEqual(driversOf(part).map((j) => j.id), ['arm_0']);
    const mechanism = mechanismOf(part);
    let values = Object.fromEntries(part.joints.map((j) => [j.id, 0]));
    const heights = {};
    for (const to of [0, -10, -20, -30, -40, -20, 0, 10, 20, 30, 40, 50, 60]) {
      const moved = drive(mechanism, values, 'arm_0', to);
      assert.equal(moved.stuck, null, `at ${to}`);
      values = moved.values;
      const at = (group, p) => pointAt(mechanism.joints, values, group, p);
      near(values.across, 0);
      near(values.along, 0);
      const turn = (to * Math.PI) / 180;
      heights[to] = drop - values.plate;
      near(heights[to], L * Math.sin(turn) + Math.sqrt(100 ** 2 - (a + L * Math.cos(turn) - b) ** 2));
      const ways = rods.map(({ rod, arm, hub, top, low }) => {
        const [from, end] = [at(arm, top), at('plate', low)];
        near(long(apart(end, from)), 100);
        near(long(apart(end, at(rod, low))), 0);
        near(end[2], -heights[to]);
        // The nearest that the rod comes to the hinge of its arm.
        const way = apart(end, from).map((v) => v / 100);
        const back = apart(hub, from);
        const t = Math.min(Math.max(back.reduce((sum, v, i) => sum + v * way[i], 0), 0), 100);
        assert.ok(long(back.map((v, i) => v - way[i] * t)) > 8 + 1.5, `${rod} at ${to}`);
        return way;
      });
      for (let k = 0; k < 6; k += 2) near(long(apart(ways[k], ways[k + 1])), 0);
    }
    if (a === 30) for (const [to, stated] of [[-40, 61.7], [0, 81.5], [60, 127.1]]) near(heights[to], stated, 0.05);
  }
  const { part } = made({ a: 30, L: 40, b: 12 });
  const further = mechanismOf({ ...part, joints: part.joints.map((j) => (j.id.startsWith('arm') ? { ...j, max: 130 } : j)) });
  const start = Object.fromEntries(part.joints.map((j) => [j.id, 0]));
  const [before, lowest, past] = [90, 97, 104].map((to) => drive(further, start, 'arm_0', to).values.plate);
  assert.ok(lowest < before && lowest < past);
});

test('a cradle at the stated height passes over the plate at every angle and goes round with it', () => {
  says('Pan and tilt mount or turntable', 'at least R + 2 mm above the plate', '"on" the plate\'s group', 'it is "-X", so that positive looks up', "half the load's height below the axis");
  const [deep, low] = [20, 22]; // from the tilt axis to the front and to the underside of the cradle
  const high = Math.hypot(deep, low) + 2;
  const joints = [turns('plate', [0, 0, 1], [0, 0, 0]), turns('cradle', [-1, 0, 0], [0, 0, high], { on: 'plate' })];
  for (let tilt = -180; tilt <= 180; tilt += 5) for (const y of [-deep, deep]) for (const z of [-low, low]) {
    assert.ok(pointAt(joints, { plate: 30, cradle: tilt }, 'cradle', [0, y, high + z])[2] > 2 - 1e-6, `${tilt} degrees`);
  }
  const front = (plate) => pointAt(joints, { plate, cradle: 45 }, 'cradle', [0, -deep, high]);
  assert.ok(front(0)[2] > high && front(0)[1] < 0);
  assert.ok(front(90)[0] > 0 && Math.abs(front(90)[1]) < 1e-6);
});

const PRESS = 'Lever press or nutcracker';

test('a press with a lever is found by the names people say, and leaves the others theirs', () => {
  for (const said of [
    'make me a can crusher', 'a lever press', 'a nutcracker', 'two nutcrackers', 'a garlic press', 'a juice press', 'a hand press with a lever', 'an arbor press', 'a press with a long lever',
  ]) assert.deepEqual(findAll('', said), [PRESS], said);
  assert.deepEqual(findAll('Can crusher'), [PRESS]);
  assert.deepEqual(findAll('', 'a toggle clamp'), ['Toggle clamp']);
  assert.deepEqual(findAll('', 'a rack and pinion'), ['Rack and pinion']);
  for (const said of ['press the lever', 'a drill press', 'a holder for a garlic press', 'a nutcracker soldier', 'a press fit']) assert.ok(!findAll('', said).includes(PRESS), said);
  says(PRESS, 'An arbor press has no link', 'build it as a rack and pinion');
});

test('the stated arms of a lever press give the wanted stroke and the stated force', () => {
  says(PRESS, 'S = 2 * a * sin(A)', 'e = a * (1 - cos(A)) / 2', 'the larger of 0.4 * a and 1.35 * (2 * F + G)', 'about H / a times', 'c = S / (2 * tan(A))', 'H * cos(A)^2 / c');
  const rad = Math.PI / 180;
  const lever = (A) => ({ id: 'lever', group: 'lever', type: 'hinge', dir: [0, 1, 0], at: [0, 0, 0], min: -A, max: A });
  const ram = { id: 'ram', group: 'ram', type: 'slide', dir: [0, 0, -1], min: -500, max: 500 };
  const F = 11;
  for (const S of [8, 40, 120]) {
    const a = Math.max(S, 3 * F);
    const A = Math.asin(S / (2 * a)) / rad;
    const e = (a * (1 - Math.cos(A * rad))) / 2;
    const L = Math.max(0.4 * a, 1.35 * (2 * F + 0.4));
    const c = S / (2 * Math.tan(25 * rad));
    const linked = [[lever(A), { id: 'links', group: 'links', on: 'lever', type: 'hinge', dir: [0, 1, 0], at: [a, 0, 0], min: -90, max: 90 }, ram], [{ id: 'pin', groups: ['links', 'ram'], at: [a - e, 0, -Math.sqrt(L * L - e * e)] }]];
    const slotted = [[lever(25), ram], [{ id: 'pin', groups: ['lever', 'ram'], at: [c, 0, 0], along: [1, 0, 0] }]];
    for (const [[joints, ties], end, gain] of [[linked, A, () => 1 / a], [slotted, 25, (t) => Math.cos(t * rad) ** 2 / c]]) {
      const at = (t) => ride(joints, ties, 'lever', t).ram;
      near(at(end) - at(-end), S);
      near(at(end), S / 2);
      for (const t of [-end + 0.1, 0, end - 0.1]) {
        const got = (0.2 * rad) / (at(t + 0.1) - at(t - 0.1)); // for each mm of the lever's length
        assert.ok(got > 0.88 * gain(t) && got < 1.3 * gain(t), `${S} mm at ${t} degrees: ${got / gain(t)}`);
      }
    }
  }
});

test('linkage alone gives way to any more exact name', () => {
  assert.equal(find('', 'a linkage, this linkage\nthe linkage of a scissor lift'), 'Scissor lift');
  assert.equal(find('Toggle clamp linkage'), 'Toggle clamp');
  assert.equal(find('', 'a linkage with a hinge'), 'Hinge');
  assert.equal(find('', 'a four bar linkage beside a hinge'), 'Four-bar linkage');
  assert.deepEqual(findAll('', 'a four bar linkage'), ['Four-bar linkage']);
  assert.deepEqual(findAll('', 'a pantograph, a copying linkage with a pen'), ['Pantograph']);
});

test('every entry has a name of its own, and no word belongs to two', () => {
  for (const all of [MECHANISMS.map((m) => m.name), MECHANISMS.flatMap((m) => m.words)]) {
    assert.deepEqual(all.filter((one, i) => all.indexOf(one) !== i), []);
  }
});

test('every entry says what moves', () => {
  for (const m of MECHANISMS) for (const line of [/^Bodies: /, /\nMoves: /]) assert.match(m.about, line, m.name);
});

test('only whole words count', () => {
  assert.equal(findMechanism('bracket', 'an open box with a staple in it'), null);
  assert.equal(findMechanism('Pencil', 'it opens at the end'), null);
  assert.equal(findMechanism(), null);
});

test('the name decides, then what is mentioned most, then first', () => {
  assert.equal(find('Hole punch', 'the hinge, right, the hinge'), 'Hole punch');
  assert.equal(find('', 'the hinge right\nthis hole punch\nthe hole punch opens'), 'Hole punch');
  assert.equal(find('', 'a hole punch\nand here is the hinge'), 'Hole punch');
  assert.equal(find('', 'a hole punch beside a ballpoint pen'), 'Hole punch');
});

test('every mechanism has one entry, and every word leads to one', () => {
  for (const all of [MECHANISMS.map((m) => m.name), MECHANISMS.flatMap((m) => m.words)]) assert.deepEqual(all.filter((x, i) => all.indexOf(x) !== i), []);
});

test('a named thing that is not listed is not taken for a part of it', () => {
  assert.equal(findMechanism('Stapler', 'the hinge, right, the hinge'), null);
  assert.equal(find('Untitled part', 'the hinge, right, the hinge'), 'Hinge');
});

test('a lock with a key leaves a padlock and a door latch to their own notes', () => {
  for (const [text, names] of [['a padlock', ['Padlock']], ['a door latch', ['Door latch']], ['a lock with a key', ['Lock with a key']], ['a door latch and a cylinder lock', ['Door latch', 'Lock with a key']]]) {
    assert.deepEqual(findAll('', text), names, text);
  }
  assert.equal(findAll('', 'a padlock with a key')[0], 'Padlock');
});

test('every mechanism that is named comes along, the most often named first, three at most', () => {
  assert.deepEqual(findAll('', 'a robot arm with a gripper'), ['Robot arm', 'Gripper']);
  assert.deepEqual(findAll('', 'a robot arm with a robot hand'), ['Robot arm', 'Robot hand']);
  assert.deepEqual(findAll('', 'a gripper with two fingers'), ['Gripper']);
  assert.deepEqual(findAll('', 'a claw gripper'), ['Gripper']);
  assert.deepEqual(findAll('', 'a robot arm on a turntable'), ['Robot arm', 'Pan and tilt mount or turntable']);
  assert.deepEqual(findAll('Robot arm on a turntable'), ['Robot arm', 'Pan and tilt mount or turntable']);
  assert.deepEqual(findAll('', 'a hinge\na padlock, this padlock'), ['Padlock', 'Hinge']);
  assert.deepEqual(findAll('', 'a hinge, a padlock, a gripper, a hole punch and a scissor lift'), ['Hinge', 'Padlock', 'Gripper']);
  assert.deepEqual(findAll('Robot arm', 'add a hinge, a padlock and a hole punch'), ['Robot arm', 'Hinge', 'Padlock']);
  assert.deepEqual(findAll('', 'a linkage with a hinge'), ['Hinge']);
  assert.deepEqual(findAll('Scissor lift', 'use a linkage'), ['Scissor lift']);
  assert.deepEqual(findAll('Worm drive', 'add a gearbox'), ['Worm drive']);
  assert.deepEqual(findAll('Hand crank', 'use a worm gear'), ['Hand crank with gears', 'Worm drive']);
  assert.deepEqual(findAll('Robot arm', 'add a gripper\nuse a robot arm'), ['Robot arm', 'Gripper']);
  assert.deepEqual(findAll(), []);
});

test('a part with a name takes another mechanism from the words when they ask for it', () => {
  assert.deepEqual(findAll('robot arm', 'add a gripper to the end'), ['Robot arm', 'Gripper']);
  assert.deepEqual(findAll('camera mount', 'use a crank and piston'), ['Crank and piston']);
  for (const said of [
    'can you add a small latch', 'add the latch', 'Okay. Now put a latch on the side', 'it needs a latch', 'I want a latch here', 'give it a latch',
    'give the front door a latch', "why don't we add a latch", 'could you use a latch instead', 'add a 4.5 mm knob and a latch', 'it should have a latch',
    'replace the hook with a latch', "don't add a hook, use a latch",
  ]) assert.deepEqual(findAll('Box', said), ['Door latch'], said);
  for (const said of ['add a snap-on lid', 'give it a lid that snaps shut']) assert.deepEqual(findAll('Box', said), ['Box with a snap-on lid'], said);
  assert.deepEqual(findAll('Box', 'add a hinged lid to the box'), ['Box with a hinged lid']);
  assert.deepEqual(findAll('Box', 'add a hole for the snap on lid'), []);
});

test('a mechanism that is only pointed out or refused on a part with a name stays out', () => {
  for (const said of [
    'this is the latch', 'the latch, right, the latch', 'here you use a latch to shut it', 'add a hole for the latch', 'add a hole next to the latch',
    'make the latch longer', 'I want the latch longer', 'use the latch to open it', "don't add a latch", 'I do not want you to add a latch', 'add a hook. This is a latch',
    'add a hook instead of a latch', 'it has a latch',
  ]) assert.deepEqual(findAll('Drill', said), [], said);
});

test('the prompt carries it, except for a first stand-in or a repair', () => {
  for (const task of ['fill', 'look', 'check', 'talk', 'words']) {
    const prompt = buildPrompt({ part: named('Padlock'), task });
    assert.match(prompt, HEADING, task);
    assert.match(prompt, /shackle/i, task);
  }
  for (const task of ['rough', 'repair']) assert.doesNotMatch(buildPrompt({ part: named('Padlock'), task }), HEADING, task);
  assert.doesNotMatch(buildPrompt({ part: named('Bracket'), task: 'look' }), HEADING);
});

test('a robot arm, gripper or hand made from words alone brings its entry along', () => {
  for (const [text, line] of [['can we make a robotic arm', /each joint is "on" the group before it/], ['a gripper with two fingers that close together', /One tie between the two joints closes both together/], ['make a robot hand with fingers', /each finger has one control/]]) {
    const prompt = (task) => buildPrompt({ part: emptyPart(), talk: [{ who: 'you', text }], task, real: false });
    assert.match(prompt('fill'), HEADING, text);
    assert.match(prompt('fill'), line, text);
    assert.doesNotMatch(prompt('rough'), HEADING, text);
  }
  assert.doesNotMatch(buildPrompt({ part: emptyPart(), talk: [{ who: 'you', text: 'a robot vacuum' }], task: 'fill', real: false }), HEADING);
});

test('the prompt goes by what the person said, early or late, not by what Claude said', () => {
  const later = Array.from({ length: 20 }, () => ({ who: 'you', text: 'and this side' }));
  const prompt = (who) => buildPrompt({ part: emptyPart(), talk: [{ who, text: "we're gonna make a hole punch" }, ...later], task: 'fill' });
  assert.match(prompt('you'), HEADING);
  assert.doesNotMatch(prompt('claude'), HEADING);
});

const SWITCH = 'Push button or switch';

test('buttons and switches are found by the names people say, and a cover or a hole for one is none', () => {
  for (const said of [
    'make me a push button', 'a pushbutton', 'an arcade button', 'two arcade buttons', 'a toggle switch', 'a light switch', 'a rocker switch', 'rocker switches',
    'a keyboard switch', 'a button that stays down until it is pressed again', 'a box with a push button',
  ]) assert.deepEqual(findAll('', said), [SWITCH], said);
  assert.deepEqual(findAll('Box', 'add a toggle switch to the front'), [SWITCH]);
  assert.deepEqual(findAll('', 'a pen holder with a toggle switch'), ['Ballpoint pen', SWITCH]);
  for (const said of ['a click pen', 'a pen with a push button']) assert.deepEqual(findAll('', said), ['Ballpoint pen'], said);
  assert.deepEqual(findAll('', 'a toggle clamp'), ['Toggle clamp']);
  for (const said of [
    'a light switch cover', 'a cover plate for a light switch', 'a box with holes for four arcade buttons', 'a bracket for my toggle switch', 'a keyboard switch puller',
    'a shirt button', 'a button', 'switch the light on', 'push the button',
  ]) assert.deepEqual(findAll('', said), [], said);
});

test('the notes on buttons and switches give the sizes that are built below', () => {
  says(SWITCH, 'S = 0.5*D', 'G = 0.4*D', 'S + 0.4 mm', '0.8*D across and 0.1*D thick', '0.2 mm under the guide', '0.8*D + 1 mm across', 'L = 0.4*D + T', '0.05*D wire', 'T + 0.2 mm above the housing', 'from 0 to T', '"to" the button',
    'r = T/8', 's = 2.5*r + 0.2 mm', '[-0.3*r,3*r], [1.5*r,4.5*r], [1.5*r,6.2*r], [-0.3*r,5.4*r], [-1.5*r,6.2*r], [-1.5*r,4.5*r]', '[[0,0],["3*r","s"],["T","s"]]',
    '(0.3*W*sin(A) + 0.075*W)/cos(A) + 0.3 mm', '0.12*W*cos(A) + 0.33*W*sin(A) + 0.2 mm below the pin', '0.1*W + 0.4 mm', 'from -A to A', '"to" the lever');
  // The spring of a switch is shortest in the middle, so it pushes the lever on to either end.
  const long = (angle) => Math.hypot(0.55 - 0.3 * Math.cos((angle * Math.PI) / 180), 0.3 * Math.sin((angle * Math.PI) / 180));
  near(long(0), 0.25);
  for (let angle = 1; angle <= 20; angle += 1) assert.ok(long(angle) > long(angle - 1) && long(-angle) > long(1 - angle));
  near(long(20) / long(0), 1.15, 0.005);
});

const across = (id, group, op, [x1, x2], [y1, y2], [z1, z2]) => ({ id, type: 'extrude', op, group, at: [(x1 + x2) / 2, (y1 + y2) / 2, z1], depth: z2 - z1, shape: { kind: 'rect', w: x2 - x1, h: y2 - y1 } });
const upright = (id, group, op, d, [z1, z2]) => ({ id, type: 'cylinder', op, group, axis: '+Z', at: [0, 0, z1], d, h: z2 - z1 });
const both = (half) => [-half, half];

function switchPart(lines) {
  const part = emptyPart();
  for (const line of lines) assert.equal(applyLine(part, line).kind, Object.keys(line)[0], JSON.stringify(line));
  return part;
}
async function passes(part, what) {
  const result = await machineCheck(part);
  assert.ok(result.passed, `${what}: ${describe(result)}`);
}
async function runsInto(part, id, more) {
  const further = structuredClone(part);
  further.joints.find((j) => j.id === id).max += more;
  const { lines } = await machineCheck(further);
  assert.ok(lines.some((l) => l.joint === id && l.check === 'hits nothing on its way' && !l.passed), `${id} has a stop`);
}

// The top of the housing is at z = 0 and the button goes down along Z.
function pushButton(D, T, stays) {
  const [S, G, C, L] = [0.5 * D, 0.4 * D, 0.1 * D, 0.4 * D + T];
  const [collar, wire] = [-G - 0.2 - C, 0.05 * D];
  const floor = collar - L;
  const feature = [
    across('housing', undefined, 'add', both(0.6 * D), both(0.6 * D), [floor - 0.1 * D, 0]),
    upright('chamber', undefined, 'cut', 0.8 * D + 1, [floor, -G]),
    across('guide', undefined, 'cut', both(S / 2 + 0.2), both(S / 2 + 0.2), [-G - 1, 1]),
    upright('peg', undefined, 'add', 0.3 * D, [floor - 1, floor + 0.2 * D]),
    across('stem', 'button', 'add', both(S / 2), both(S / 2), [collar, T + 0.2 + 0.1 * D]),
    upright('collar', 'button', 'add', 0.8 * D, [collar, collar + C]),
    upright('cap', 'button', 'add', D, [T + 0.2, T + 0.2 + 0.3 * D]),
    { id: 'spring', type: 'spring', to: 'button', axis: '+Z', at: [0, 0, floor - wire / 2], d: 0.5 * D, wire, h: L + wire, turns: 5 },
  ];
  const joint = [{ id: 'press', group: 'button', type: 'slide', axis: '-Z', min: 0, max: T }];
  const tie = [];
  if (stays) {
    const r = T / 8;
    const s = 2.5 * r + 0.2;
    const [z, front, b] = [-G / 2, -S / 2, 0.08 * D];
    const heart = [[-0.3, 3], [1.5, 4.5], [1.5, 6.2], [-0.3, 5.4], [-1.5, 6.2], [-1.5, 4.5]].map(([u, v]) => [u * r, v * r]);
    feature.push(
      across('groove', 'button', 'cut', both(3.5 * r + 0.4), [front - 1, front + 0.2 * S], [z - r - 0.2, z + 9 * r + 0.2]),
      { id: 'heart', type: 'extrude', group: 'button', axis: '-Y', at: [0, front + 0.2 * S + 0.5, z], depth: 0.2 * S + 0.5, shape: { kind: 'path', start: heart[0], to: heart.slice(1) } },
      across('slot', undefined, 'cut', both(0.6 * D + 1), [front - 0.5 - b, front], [z - 2 * r - 0.2, z + 2 * r + 0.2]),
      across('bar', 'catch', 'add', both(0.4 * D), [front - 0.3 - b, front - 0.3], [z - 2 * r, z + 2 * r]),
      { id: 'pin', type: 'cylinder', group: 'catch', axis: '+Y', at: [0, front - 1, z], d: 2 * r, h: 0.2 * S + 0.7 },
    );
    joint.push({ id: 'sway', group: 'catch', type: 'slide', axis: '+X', min: 0, max: s });
    tie.push({ id: 'heart_way', joints: ['press', 'sway'], follows: [[0, 0], [3 * r, s], [T, s]] });
  }
  return switchPart([...feature.map((f) => ({ feature: f })), ...joint.map((j) => ({ joint: j })), ...tie.map((t) => ({ tie: t }))]);
}

// The pin of the lever lies along Y at z = 0.
function toggleSwitch(W, A, rocker) {
  const [sin, cos] = [Math.sin, Math.cos].map((f) => f((A * Math.PI) / 180));
  const deep = 0.25 * W;
  const [top, floor, wire] = [(rocker ? 0.1 : 0.3) * W, -0.55 * W, 0.014 * W];
  const ledge = -(0.12 * W * cos + 0.33 * W * sin) - 0.2;
  const slot = (0.3 * W * sin + 0.075 * W) / cos + 0.3;
  const wall = deep / 2 + 0.5;
  const rod = (id, op, d, half, group) => ({ id, type: 'cylinder', op, group, axis: '+Y', at: [0, -half, 0], d, h: 2 * half });
  const body = [
    across('housing', undefined, 'add', both(0.5 * W), both(wall + 0.1 * W), [floor - 0.1 * W, top]),
    across('chamber', undefined, 'cut', both(0.4 * W), both(wall), [floor, rocker ? top + 1 : 0.2 * W]),
    ...(rocker
      ? [-1, 1].map((side) => across(`ledge_${side + 1}`, undefined, 'add', [0.25 * side * W, 0.45 * side * W].sort((a, b) => a - b), both(wall + 1), [floor - 1, ledge]))
      : [across('slot', undefined, 'cut', both(slot), both(wall), [0.1 * W, top + 1])]),
    rod('pin', 'add', 0.1 * W, wall + 0.05 * W),
  ];
  const lever = [
    ...(rocker
      ? [across('paddle', 'lever', 'add', both(0.33 * W), both(deep / 2), [-0.12 * W, 0.2 * W])]
      : [rod('hub', 'add', 0.3 * W, deep / 2, 'lever'), across('handle', 'lever', 'add', both(0.075 * W), both(deep / 2), [0, 0.9 * W])]),
    across('arm', 'lever', 'add', both(0.075 * W), both(deep / 2), [-0.3 * W, 0]),
    rod('bearing', 'cut', 0.1 * W + 0.4, deep / 2 + 1, 'lever'),
  ];
  const spring = { id: 'spring', type: 'spring', to: 'lever', axis: '+Z', at: [0, 0, floor - wire / 2], d: 0.14 * W, wire, h: 0.25 * W + wire, turns: 8 };
  return switchPart([...body, ...lever, spring].map((feature) => ({ feature })).concat({ joint: { id: 'flip', group: 'lever', axis: '+Y', at: [0, 0, 0], min: -A, max: A } }));
}

engineTest('a push button built by the notes goes all the way down, with and without a catch, and has a stop', async () => {
  for (const [D, T] of [[12, 1.5], [30, 7.5]]) await passes(pushButton(D, T), `${D} mm wide, ${T} mm down`);
  await passes(pushButton(24, 6, true), 'one that stays down');
  await runsInto(pushButton(30, 6), 'press', 1);
});

engineTest('a toggle and a rocker switch built by the notes flip from end to end and have a stop', async () => {
  for (const [W, A] of [[25, 15], [40, 20]]) await passes(toggleSwitch(W, A), `toggle ${W} mm wide, ${A} degrees`);
  for (const [W, A] of [[25, 12], [60, 15]]) await passes(toggleSwitch(W, A, true), `rocker ${W} mm wide, ${A} degrees`);
  await runsInto(toggleSwitch(40, 20), 'flip', 5);
  await runsInto(toggleSwitch(40, 15, true), 'flip', 5);
});

const BENDS = 'Living hinge or other part that bends';

test('parts that bend are found by the names people say, and a plain hinge is none', () => {
  for (const said of [
    'a living hinge', 'a box with a living hinge', 'two living hinges', 'a flexure', 'a flexure stage', 'a flexure hinge', 'a compliant mechanism', 'compliant mechanisms', 'a print-in-place hinge',
    'a clamp that bends instead of a hinge', 'a living hinge\nthe hinge goes here\nmake the hinge wider',
  ]) assert.deepEqual(findAll('', said), [BENDS], said);
  assert.deepEqual(findAll('Box', 'give it a living hinge'), [BENDS]);
  for (const said of ['a hinge', 'a door hinge', 'two hinges']) assert.deepEqual(findAll('', said), ['Hinge'], said);
  assert.deepEqual(findAll('', 'a box with a hinged lid and a living hinge'), ['Box with a hinged lid']);
  assert.deepEqual(findAll('', 'a box with a snap-on lid on a living hinge'), ['Box with a snap-on lid']);
});

const degrees = (radians) => (radians * 180) / Math.PI;
const meetAt = (H, L) => 180 - 2 * degrees(Math.atan((2 * H) / L));

// The slope and the way sideways of a thin beam at its end, from how sharply it bends (1/mm) at each place along it.
function bent(L, sharp, n = 20000) {
  let [slope, y] = [0, 0];
  for (let i = 0; i < n; i++) {
    const more = (sharp((i + 0.5) / n) * L) / n;
    y += ((slope + more / 2) * L) / n;
    slope += more;
  }
  return { slope, y };
}

test('the lengths and bends in the notes on parts that bend agree with their formulas and with beam theory', () => {
  says(BENDS, 'L = A * t / (114.6 * S)', 'y = 0.67 * S * L * L / t', 'y = 0.33 * S * L * L / t', '0.6 * y * y / L', 'asin(1.5 * y / L)', '180 - 2 * atan(2 * H / L)', 'L / 3 from the root',
    'a strip of 0.4 mm needs 6.3 mm for 90 degrees and 12.6 mm for 180', 'meet at 132 degrees', 'at 176', '3.4 mm in PETG and 1.7 in PLA', '4 mm by the second rule in PETG, where the first gives 8.8, and also in PLA, with 4.4', '0.24 mm here',
    '0.01 for PLA, 0.015 for ABS and ASA, 0.02 for PETG', 't = 0.4 to 0.6 mm');
  // The skin is t / 2 from the middle, so a stretch of S there bends the beam by 2 * S / t for each mm.
  const most = (S, t) => (2 * S) / t;
  const strip = (A, t, S) => (A * t) / (114.6 * S);
  near(strip(90, 0.4, 0.05), 6.3, 0.05);
  near(strip(180, 0.4, 0.05), 12.6, 0.05);
  near(degrees(bent(strip(90, 0.4, 0.05), () => most(0.05, 0.4)).slope), 90, 0.1);
  near(meetAt(2.8, 12.6), 132, 0.5);
  near(meetAt(0.2, 12.6), 176, 0.5);

  for (const [S, says] of [[0.02, 3.4], [0.01, 1.7]]) {
    const [L, t] = [20, 1.6];
    const y = (0.67 * S * L * L) / t;
    near(y, says, 0.06);
    const arm = bent(L, (x) => most(S, t) * (1 - x));
    near(arm.y, y, 0.02);
    near(arm.y / arm.slope, (2 * L) / 3);
  }
  for (const [S, says] of [[0.02, 8.8], [0.01, 4.4]]) {
    const [L, t] = [40, 1.2];
    const y = (0.33 * S * L * L) / t;
    near(y, says, 0.05);
    const blade = bent(L, (x) => most(S, t) * (1 - 2 * x));
    near(blade.slope, 0);
    near(blade.y, y, 0.1);
    assert.ok(0.1 * L < y);
  }
  near((0.6 * 4 * 4) / 40, 0.24);
});

const DEEP = [-10, 10];

// Two plates T thick that lie flat, with the strip at the bottom, folded up or down to `max`.
function livingHinge({ t, L, T, up, max }) {
  return switchPart([
    ...[
      across('base', undefined, 'add', [-L / 2 - 30, -L / 2], DEEP, [0, T]),
      across('strip_base', undefined, 'add', [-L / 2, 0], DEEP, [0, t]),
      across('flap', 'flap', 'add', [L / 2, L / 2 + 30], DEEP, [0, T]),
      across('strip_flap', 'flap', 'add', [0, L / 2], DEEP, [0, t]),
    ].map((feature) => ({ feature })),
    { joint: { id: 'fold', group: 'flap', axis: up ? '-Y' : '+Y', at: [0, 0, t / 2], min: 0, max } },
  ]);
}

function snapArm({ t, L, hook }) {
  return switchPart([
    ...[
      across('base', undefined, 'add', [-10, 10], [-4, 4], [-5, 0]),
      across('root', undefined, 'add', both(t / 2), [-4, 4], [0, L / 3]),
      across('arm', 'arm', 'add', both(t / 2), [-4, 4], [L / 3, L]),
      across('hook', 'arm', 'add', [t / 2, t / 2 + hook], [-4, 4], [L - 2, L]),
    ].map((feature) => ({ feature })),
    { joint: { id: 'bend', group: 'arm', axis: '-Y', at: [0, 0, L / 3], min: 0, max: degrees(Math.asin((1.5 * (hook + 0.2)) / L)) } },
  ]);
}

function flexureStage({ t, L, y }) {
  const apart = L / 2;
  return switchPart([
    ...[
      across('frame', undefined, 'add', both(apart / 2 + 10), [-5, 5], [-8, 0]),
      ...[-1, 1].map((side) => across(`blade_${side + 1}`, undefined, 'add', [(side * apart) / 2 - t / 2, (side * apart) / 2 + t / 2], [-5, 5], [0, L])),
      across('block', 'block', 'add', both(apart / 2 + 10), [-5, 5], [L, L + 8]),
    ].map((feature) => ({ feature })),
    { joint: { id: 'shift', group: 'block', type: 'slide', axis: '+X', min: -y, max: y } },
  ]);
}

engineTest('a living hinge, a snap arm and a flexure stage built by the notes move as far as they say', async () => {
  const strip = { t: 0.4, L: 12.6, T: 3 };
  await passes(livingHinge({ ...strip, up: true, max: 130 }), 'plates that fold away from the side of the strip');
  await passes(livingHinge({ ...strip, up: false, max: 174 }), 'plates that fold to the side of the strip');
  await passes(snapArm({ t: 1.6, L: 20, hook: 1.4 }), 'a snap arm');
  await passes(flexureStage({ t: 1.2, L: 40, y: 4 }), 'a flexure stage');
  await runsInto(livingHinge({ ...strip, up: true, max: 130 }), 'fold', 15);
});
