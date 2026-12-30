import { test } from './part.js';
import assert from 'node:assert/strict';
import { BOUGHT } from '../src/bought.js';
import { MECHANISMS } from '../src/mechanisms.js';
import { applyLine, emptyPart, firstJointLine } from '../src/model.js';
import { drive, linkageProblems, mechanismOf } from '../src/linkage.js';
import { driversOf } from '../src/motion.js';
import { buildPrompt, GUIDE, MOVING, QUICK_GUIDE, talkToKeep, TASKS, tookBackText, WORDS_GUIDE, WORDS_MOVING } from '../src/prompt.js';
import { APP_DOES } from '../src/sayings.js';
import { newSide, seenAs } from '../src/turned.js';
import { appWith } from './commands.js';
import { loadKernel } from './load-kernel.js';

// The moment in which every rule for new words is needed.
const EVERYTHING = { several: true, model: true, movement: true, opened: true, misfit: true, posed: true, photo: true, held: true, apart: true };

test('Claude is told how and when to round a step', () => {
  const prompt = buildPrompt({ part: emptyPart() });
  const steps = prompt.slice(prompt.indexOf('\nSTEPS'), prompt.indexOf('\nLIMITS'));
  assert.match(steps, /"round":"edge_r"/);
  assert.match(steps, /"round":\{"r":"edge_r","edges":SELECT\}/);
  assert.match(steps, /Prefer it over a later fillet/);
  assert.match(steps, /On a "cut" it rounds the bottom and the upright corners of the pocket/);
  assert.match(steps, /only for edges that exist once steps are joined/);
  assert.match(prompt, /outer edges in the pictures are sharp or soft/);
  assert.match(prompt, /Moulded and cast bodies .* without being told/);
});

test('Nothing Claude is told names a thing the app is practised or tested on', () => {
  const named = /stapl|pusher|bud/i;
  assert.doesNotMatch(GUIDE + MOVING, named);
  assert.doesNotMatch(QUICK_GUIDE, named);
  assert.doesNotMatch(WORDS_GUIDE + WORDS_MOVING, named);
  for (const [task, text] of Object.entries(TASKS)) assert.doesNotMatch(typeof text === 'function' ? text(EVERYTHING) : text, named, task);
  for (const m of MECHANISMS) assert.doesNotMatch([m.name, ...m.words, m.about].join('\n'), named, m.name);
});

const stepsText = () => {
  const prompt = buildPrompt({ part: emptyPart() });
  return prompt.slice(prompt.indexOf('\nSTEPS'), prompt.indexOf('\nLIMITS'));
};

test('Claude is told to make room for a piece with a pocket step', () => {
  const pocket = stepsText().split('\n').find((l) => l.startsWith('pocket '));
  assert.match(pocket, /\{"id":"tool_pocket","type":"pocket","for":"tool","gap":0\.3\}/);
  assert.match(pocket, /whenever one piece sits in another, instead of a pocket built by hand/);
});

const winch = () => GUIDE.split('A winch drum on the shaft of a motor behind a plate:\n')[1].split('\n').slice(0, 6).map((line) => JSON.parse(line));

test('Claude is told every bought part by name, and how to put one into a machine', () => {
  for (const guide of [GUIDE, WORDS_GUIDE]) {
    const entry = guide.slice(guide.indexOf('\nbought '), guide.indexOf('\nshell '));
    for (const name of BOUGHT) assert.ok(entry.includes(`"${name}"`), name);
    assert.match(entry, /"stepper nema17" \(-21\.15 to 21\.15, -21\.15 to 21\.15, -38 to 24, shaft 5\)/);
    assert.match(entry, /"stepper 28BYJ-48" \(-25 to 6, -21 to 21, -19 to 10, shaft 5\)/);
    assert.match(entry, /14 to 33 and 13 \("rod end M5"\), 15 to 36 and 13 \("rod end M6"\), 17 to 42 and 14 \("rod end M8"\)/);
    assert.match(entry, /its shank screws into the rod and a bolt, a "screw" of the same size, goes through the ball/);
    assert.match(entry, /on "stepper 28BYJ-48" the middle of the shaft in the face it is mounted by/);
    assert.match(entry, /ears 6\.5 \("servo micro"\) or 10 \("servo standard"\) or 12\.7 \("servo strong"\) below/);
    assert.match(entry, /8 \("horn standard", which fits "servo standard" and "servo strong"\) or 8\.5 \("horn micro", which fits "servo micro"\) further along "axis"/);
    assert.match(entry, /"gearmotor TT" \(-53 to 16\.2, -11\.25 to 11\.25, -27\.8 to 9\.8, shaft 5\.4\)/);
    assert.match(entry, /on "gearmotor TT".* the motor lies to the minus side of the first sketch direction.* two flats, 3\.6 apart/);
    assert.match(entry, /"harmonic reducer CSG-17" \(-39\.5 to 39\.5, -39\.5 to 39\.5, -8 to 37, ratio 100, carries 316 kgf cm, bore 8\)/);
    assert.match(entry, /A reducer sits between the motor and a joint that carries much/);
    assert.match(entry, /"len" is only for screws, rods, lead screws, profiles and linear rails, which always need it/);
    assert.match(entry, /A piece driven by a servo is instead fastened to its horn/);
    assert.match(entry, /turning base of a robot arm, a crane or a large turntable gets one "crossed-roller bearing" or "slewing bearing".* one of its rings is screwed to the base and the other to the piece that turns/);
    assert.match(entry, /at most 37 \("crossed-roller bearing RU42"\) or 59 \("crossed-roller bearing RU66"\) across.* at least 47 .* or 74 .* lies on the outer one, 19\.5 from "at"/);
    assert.match(entry, /"type":"fixed","group":"flap_motor","on":"flap"/);
  }
  assert.match(buildPrompt({ part: emptyPart(), real: false }), /has its motor in the model as a "bought" step/);
  assert.doesNotMatch(buildPrompt({ part: emptyPart() }), /has its motor in the model/);
});

test('the winch in the prompt builds, and its drum turns freely on the shaft of the motor', async () => {
  const part = emptyPart();
  for (const line of winch()) assert.notEqual(applyLine(part, line).kind, 'error');
  assert.deepEqual((await loadKernel()).build(part).problems, []);
});

test('Claude is told to use the gear step, and how two of them mesh when something can move', () => {
  const step = /^gear +\{"id","type":"gear",.*"teeth":24,"module":2,"h":8,"bore":6\}.* instead of drawing teeth by hand with "repeat".* knurls for grip are not a gear/m;
  const mesh = /^Two "gear" steps that mesh have the same module .* module\*\(teeth1\+teeth2\)\/2 apart.*"turn":"180 \+ 180\/teeth2 - turn1\*teeth1\/teeth2".* ratio "-teeth1\/teeth2"/m;
  const cones = /^Two gears with "partner" mesh when both cones share one point, .* joints are tied with a ratio as usual/m;
  for (const guide of [GUIDE, WORDS_GUIDE]) {
    assert.match(guide, step);
    assert.match(guide, /^gear .*"helix" slants the teeth.* -45 to 45 .*right-handed.*"herringbone":true/m);
    assert.match(guide, /^gear .*shafts at an angle to each other add "partner"/m);
    assert.doesNotMatch(guide, mesh);
  }
  for (const moving of [MOVING, WORDS_MOVING]) {
    assert.match(moving, mesh);
    assert.match(moving, cones);
  }
});

test('one of the ways to make a gear is for every gear, the others are for a special one, and the rules for meshing are given once', () => {
  for (const [guide, moving] of [[GUIDE, MOVING], [WORDS_GUIDE, WORDS_MOVING]]) {
    const ways = guide.split('\n').filter((l) => /^(gear +\{|\{"kind":"gear")/.test(l));
    assert.deepEqual(ways.map((l) => /[Uu]se it for every/.test(l)), [true, false, false]);
    assert.match(ways[1], /only for one whose pressure angle must not be 20 degrees.* every other gear is the "gear" step, except the ring below/);
    assert.match(ways[2], /"inner":true\}.* the ring of a planetary gearbox/);
    assert.equal((guide + moving).split('(teeth1+teeth2)/2').length, 2);
    assert.equal((guide + moving).split('180/teeth2 - turn1').length, 2);
  }
});

test('Claude is told to draw a gradual bend as one curve', () => {
  const path = stepsText().split('\n').find((l) => l.startsWith('{"kind":"path"'));
  assert.match(path, /\{"curve":\[\[u,v\],\[u,v\],\.\.\.\]\}/);
  assert.match(path, /for every edge that bends gradually, such as the back of a handle, instead of straight lines with big corner radii/);
  assert.match(path, /"smooth":true on an arc .* or a curve makes it carry on from the side before it without a kink/);
});

test('Claude is told to draw a gradually bent tube as one curve', () => {
  const tube = stepsText().split('\n').find((l) => l.startsWith('tube '));
  assert.match(tube, /"smooth":true .* one smooth curve through all points: use it for wire, cable, hooks and handles that bend gradually, with three to eight points/);
  assert.match(tube, /[Rr]epeat the first point as the last .* closed ring: .* rings, chain links, rims and closed handles/);
});

test('Claude is told to loft a gradual taper as one smooth surface', () => {
  const loft = stepsText().split('\n').find((l) => l.startsWith('loft '));
  assert.match(loft, /"ruled":false gives one smooth surface through all sections/);
  assert.match(loft, /width or height changes gradually along its length, such as a handle, a grip or a moulded arm; three to five sections are enough/);
  assert.match(loft, /Leave it out for straight tapers and for sharp changes/);
  assert.match(loft, /goes with "round" and "hollow"/);
  assert.match(loft, /"dome":\{"start":"height","end":"height"\}, either one or both, .* rounded cap instead of a flat face/);
});

test('Claude is told to sweep a handle, stem or spout that changes on the way', () => {
  const sweep = stepsText().split('\n').find((l) => l.startsWith('sweep '));
  assert.match(sweep, /"path":\[\[x,y,z\],\.\.\.\],"sections":\[\{"t":0,"shape":SHAPE\}/);
  assert.match(sweep, /spoon handles, curved grips, stems and spouts/);
  assert.match(sweep, /goes with "round" and "hollow", open at one or both of its ends or along one side/);
  assert.match(stepsText(), /opens all along its length on the flat side of its sections/);
  assert.match(stepsText(), /^round +Optional on an extrude, cylinder, revolve, loft or sweep that adds or cuts/m);
});

test('Claude is told to turn a gradual bulge as one curve', () => {
  const revolve = stepsText().split('\n').find((l) => l.startsWith('revolve '));
  assert.match(revolve, /takes the same corner radii, arcs, curves and "smooth" as a path, such as \[.*\{"curve":\[\[/);
  assert.match(revolve, /bulges or narrows gradually, as on a knob, bottle, handle or lamp foot, as one curve, not as many short straight lines/);
});

test('Claude is told to follow an outline with a band', () => {
  const steps = stepsText();
  assert.match(steps, /"band":\{"w":width,"inset":distance\}/);
  assert.match(steps, /grooves .*, seams and raised lines .* by repeating the outline of the body with a band/);
});

test('Claude is told about groups, joints and matching the pose', () => {
  assert.match(stepsText(), /"group":"lid" makes it part of a moving piece/);
  assert.match(stepsText(), /never a shortened word or only an adjective, nor a movement \(turntable, not turn or swivel\)/);
  assert.match(MOVING, /\{"joint":\{"id","group","axis":"-X","at":\[x,y,z\],"min":0,"max":90,"now":0\}\}/);
  assert.match(MOVING, /a drawer, a pen's button or a latch bolt, add "type":"slide"/);
  assert.match(MOVING, /in mm along the axis, with 0 as closed/);
  assert.match(MOVING, /"on":"door" for a drawer in a cabinet door.* positions stay those of the closed pose/);
  assert.match(MOVING, /each moving piece in its own group and add its hinge as soon as the pivot is known/);
  assert.match(MOVING, /every group in its closed position/);
  assert.match(MOVING, /opened or closed, set "now" to match that angle, even if nothing else changed/);
  assert.match(MOVING, /do not leave it out because it is hidden when closed/);
  assert.match(MOVING, /Do not ask them to close it again until the inside is modelled/);
  for (const task of ['words', 'fill', 'look', 'check']) {
    const prompt = buildPrompt({ part: twoPieces(), task, pictures: ['The camera now.'] });
    assert.match(prompt.slice(prompt.indexOf('---- NOW ----')), /\{"joint"\} line/, task);
  }
  assert.match(MOVING, /says that a piece runs into another .*set the "min" or "max" of that joint to that place, if the real thing stops there, or mend the shape or the pivot\./);
});

test('Claude may end a joint where pieces meet only when it guessed the limit, and not when they overlap from the start', () => {
  const told = (stop) => {
    const problems = [{ id: 'lid_hinge', level: 'warning', meets: true, text: 'The lid runs into the case at 95 degrees, its joint allows 170', stop }];
    return buildPrompt({ part: emptyPart(), report: { empty: true, problems } }).split('\n').find((l) => l.startsWith('warning in "lid_hinge"'));
  };
  assert.match(told({ end: 'max', at: 95 }), /allows 170\. If you guessed the "max" of this joint .* set it to 95\. If the person gave that limit, it stays$/);
  assert.match(told(null), /allows 170\. Mend the shape or the pivot, not the limit$/);
});

test('Claude is told how one joint follows two others, right after the tie of two, and only when something can move', () => {
  const rule = /^\{"tie":\{"id","joints":\["\w+","\w+","\w+"\],"ratios":\[.*$/m;
  for (const [real, moving] of [[true, MOVING], [false, WORDS_MOVING]]) {
    const lines = moving.split('\n');
    const at = lines.findIndex((l) => rule.test(l));
    assert.match(lines[at - 1], /^\{"tie":\{"id","joints":\["small_turn","large_turn"\],"ratio":/);
    assert.match(lines[at], /sum of two others, each of which can move by itself\..* tooth counts or pulley sizes\. Not for a plain gear pair\.$/);
    const told = (text) => buildPrompt({ part: emptyPart(), task: 'words', talk: [{ who: 'person', text, fresh: true }], real });
    assert.match(told('two motors turn one shaft'), rule);
    assert.doesNotMatch(told('a flat plate, 60 wide and 4 thick'), rule);
  }

  const { tie } = JSON.parse(/^\{.*?\}\}/.exec(rule.exec(MOVING)[0])[0].replace('"id",', '"id":"sum",'));
  const part = emptyPart();
  for (const id of tie.joints) {
    applyLine(part, { feature: { id, type: 'cylinder', group: id, d: 10, h: 5 } });
    applyLine(part, { joint: { id, group: id, axis: 'Z', at: [0, 0, 0] } });
  }
  assert.equal(applyLine(part, { tie }).kind, 'tie', 'the example is one the model takes');
});

test('the rules about pieces that move go along only when something can move', () => {
  const has = (input) => buildPrompt({ part: emptyPart(), ...input }).includes(input.real === false ? WORDS_MOVING : MOVING);
  const said = (text, who = 'person') => ({ task: 'words', talk: [{ who, text, fresh: who === 'person' }] });
  assert.match(stepsText(), /\{"joint":\{"id","group",.*"type":"slide"/, 'the short form is always there');
  for (const text of [
    'an L bracket, 60 wide and 4 thick, with two 6 mm holes', 'move the hole 5 mm to the left', 'an opening of 20 mm, close to the edge', 'two cap screws hold it',
  ]) for (const real of [true, false]) assert.ok(!has({ ...said(text), real }), text);
  for (const text of ['a box with a lid', 'It opens like this', 'the arm can move', 'a cabinet with two drawers', 'this gear drives that one', 'you fold it up']) {
    for (const real of [true, false]) assert.ok(has({ ...said(text), real }), text);
  }
  assert.ok(has({ talk: [{ who: 'person', text: 'a box with a lid' }, { who: 'person', text: 'make it 4 thick', fresh: true }] }), 'said earlier');
  assert.ok(has({ ...said('60 mm wide'), unfinished: ['the lid is'] }), 'said just before');
  assert.ok(!has(said('Added the lid.', 'claude')), 'not by Claude itself');
  assert.ok(has({ part: { ...emptyPart(), name: 'Scissors' } }), 'a known mechanism');

  const plate = { id: 'plate', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 60, h: 40 } };
  const withLines = (...lines) => {
    const part = emptyPart();
    for (const line of [{ feature: plate }, ...lines]) applyLine(part, line);
    return { part };
  };
  assert.ok(!has(withLines()));
  assert.ok(has(withLines({ feature: { ...plate, id: 'top', group: 'top' } })), 'two groups');
  assert.ok(has(withLines({ joint: { id: 'pivot', group: 'arm', axis: 'X', at: [0, 0, 0] } })), 'a joint');

  assert.ok(has({ pictures: ['A photo.', 'A MOVEMENT picture, for "like so": the frames of one movement in order.'] }));
  const side = (seen) => `Another side of the part, ${seenAs({ sure: true, ...seen })}.`;
  for (const task of ['fill', 'look', 'check', 'piece']) {
    const piece = { name: 'plate', steps: [], shared: [] };
    assert.ok(has({ task, piece, pictures: [side({ side: 'front', open: true })] }), task);
    assert.ok(!has({ task, piece, pictures: [side({ side: 'front', open: false }), newSide({ kept: 1 }, [])] }), task);
  }
  assert.ok(!has({ task: 'words', pictures: [side({ side: 'front', open: true })] }));

  const prompt = buildPrompt({ part: emptyPart(), ...said('a box with a lid') });
  assert.ok(prompt.startsWith(`${GUIDE}\n\n`), 'the guide stays the same, so that it is only read once');
  assert.ok(prompt.indexOf('---- THE PART SO FAR') < prompt.indexOf(MOVING) && prompt.indexOf(MOVING) < prompt.indexOf('---- THE CONVERSATION'));
});

test('Claude is told how to read a movement', () => {
  const rule = MOVING.split('\n').find((l) => l.startsWith('A MOVEMENT picture'));
  assert.match(rule, /nobody has to name a hinge/);
  assert.match(rule, /leave out whatever all pieces do together, and find the piece that still moves against the rest/);
  assert.match(rule, /"min" and "max" as far as the piece was moved.* "now" for the pose in the last frame/);
  assert.match(rule, /no group yet, first send its steps again with a "group"/);
  assert.match(TASKS.words(EVERYTHING), /MOVEMENT picture.* send its \{"joint"\} line, after moving its steps into a group/);
});

test('Claude is told to give a slanted hinge or slide a direction as its axis, and the letters to any other', () => {
  for (const real of [true, false]) {
    const prompt = buildPrompt({ part: emptyPart(), real, talk: [{ text: 'a box with a flap on a slanted hinge', fresh: true }] });
    assert.match(prompt, /clearly stands at an angle to X, Y and Z, and only then, "axis" is a direction \[x,y,z\] of any length: one point on the line minus another, or from the angle they gave/);
  }
  assert.match(MOVING, /If the slot as modelled clearly stands at an angle to X, Y and Z, and only then, "along" is a direction \[x,y,z\] of any length/);
  assert.match(MOVING, /square to the plane the piece turns in, a direction \[x,y,z\] if that is clearly slanted\./);

  const example = JSON.parse(/from the angle they gave, as (\[.*?\])/.exec(MOVING)[1]);
  const part = emptyPart();
  assert.equal(applyLine(part, { joint: { id: 'pivot', group: 'arm', axis: example, at: [0, 0, 0] } }).kind, 'joint');
  assert.deepEqual(part.joints[0].axis, example);
});

test('Claude is told to tie pieces that move each other only when a movement goes along', () => {
  const photo = 'The camera as they finished saying "it goes like this".';
  const movement = 'A MOVEMENT picture, for "it goes like this": the frames of one movement in order.';
  const linked = (pictures, task = 'words') => buildPrompt({ part: emptyPart(), task, pictures }).split('\n').find((l) => l.startsWith('WHEN ONE PIECE MOVES ANOTHER'));
  for (const task of ['words', 'look', 'fill', 'check']) {
    assert.equal(linked([photo], task), undefined, task);
    assert.ok(linked([photo, movement], task), task);
  }
  assert.equal(linked([]), undefined);
  assert.equal(linked(['The camera as they finished saying "A MOVEMENT picture".']), undefined, 'their words are no movement');
  const rule = linked([photo, movement]);
  assert.match(rule, /the \{"joint"\} of each piece that moves and the \{"tie"\} between them/);
  assert.match(rule, /"min" and "max" as far as they moved it.* "now" is for each the pose in the last frame/);
  assert.match(rule, /move as one: keep them in one group/);
  assert.match(rule, /the other only after it, nothing ties them: send their joints and no \{"tie"\}/);
  assert.doesNotMatch(rule, /stapl|pusher|bud/i);
});

test('Claude is told to name a new group as a person would say it, also for a first rough shape', () => {
  const rule = /Name a new group with the full everyday word a person would say .* such as "upper_arm", "forearm" or "left_door", never a shortened word or only an adjective.* a group that exists keeps its name/;
  for (const real of [true, false]) {
    for (const task of ['rough', 'words', 'fill']) assert.match(buildPrompt({ part: emptyPart(), task, real }), rule, task);
  }
  assert.doesNotMatch(GUIDE + MOVING, /"(?:group|of)":"(?:left|right|upper|lower)"/, 'no example breaks it');
  assert.match(QUICK_GUIDE, /give the new step the same "group"\. If it has none, leave "group" out/, 'the quick answer names no new group');
});

test('Claude is told to model one of a pair and copy it', () => {
  const rule = MOVING.split('\n').find((l) => l.startsWith('For a pair'));
  assert.match(rule, /"type":"copy","of":"left_handle","group":"right_handle","mirror":"X"/);
  assert.match(rule, /"shift":\[x,y,z\]/);
  assert.match(rule, /give each its own when it moves/);
});

test('Claude is told to split a group whose pieces come apart, except when it redoes one piece', () => {
  const rule = MOVING.split('\n').find((l) => l.startsWith('When a picture shows two pieces of one group apart'));
  assert.match(rule, /every step of the piece that comes away again, with the same id and a new "group".* cuts, holes and rounded edges/);
  assert.match(rule, /a \{"joint"\} line for the new group/);
  assert.match(rule, /same pin, with the same "at" and "axis" and each with its own "now"/);
  assert.match(rule, /closed position/);
  assert.match(rule, /only touch or overlap in a picture are not apart/);
  assert.doesNotMatch(rule, /stapl/i);
  assert.equal((GUIDE + MOVING).split('two pieces of one group apart').length, 2, 'said once');
  const now = (task) => buildPrompt({ part: twoPieces(), task, piece: cover, pictures: ['The camera now.'] }).split('---- NOW ----')[1];
  const reminder = /two pieces of one group apart, make them two groups, each with its own \{"joint"\} line .* only touch or overlap are not apart/;
  for (const task of ['words', 'look', 'fill', 'check']) assert.match(now(task), reminder, task);
  for (const task of ['rough', 'piece', 'repair']) assert.doesNotMatch(now(task), /of one group apart/, task);
});

test('the hinged lid in the prompt builds, and opens upwards', async () => {
  const part = emptyPart();
  const lines = MOVING.split('A box with a lid hinged')[1].split('\n').filter((l) => /^\{"(feature|joint)":\{"id":/.test(l)).map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => applyLine(part, l).kind), ['feature', 'feature', 'joint']);
  const out = (await loadKernel()).build(part);
  assert.deepEqual(out.problems, []);
  assert.ok(Math.abs(out.box[1][2] - (20 + 44 * Math.SQRT1_2)) < 0.01, `${out.box[1][2]}`);
});

const withinText = () => stepsText().split('\n').find((l) => l.startsWith('within '));

test('Claude is told to shape a body from its side and its top outline', () => {
  const within = withinText();
  assert.match(within, /"within":\{"axis":"\+Z","at":\[x,y,z\],"shape":SHAPE\} is a second outline, seen from another side, that the same solid must also fit inside/);
  assert.match(within, /tapers or curves seen from above as well as seen from the side, as handles, arms, housings and computer mice do/);
  assert.match(within, /"hollow" and "round" go on that same step/);
  assert.match(within, /Never use a separate "intersect" step .* already hollow .* cuts the walls away/);
  assert.doesNotMatch(within, /stapl/i);
});

test('the body with two outlines in the prompt builds, hollow and narrower at one end', async () => {
  const line = JSON.parse(withinText().match(/\{"feature":.*\}$/)[0]);
  const kernel = await loadKernel();
  const build = (feature, ...more) => {
    const part = emptyPart();
    for (const f of [feature, ...more]) assert.equal(applyLine(part, { feature: f }).kind, 'feature');
    const out = kernel.build(part);
    assert.deepEqual(out.problems, []);
    return out;
  };
  const { hollow, ...solid } = line.feature;
  assert.ok(build(line.feature).volume < build(solid).volume / 2, 'hollow');
  const widthAt = (x) => {
    const slice = { id: 'slice', type: 'extrude', op: 'intersect', axis: '+X', at: [x, 0, 0], depth: 1, shape: { kind: 'rect', w: 200, h: 200 } };
    const [low, high] = build(line.feature, slice).box;
    return high[1] - low[1];
  };
  const [left, right] = [widthAt(-50), widthAt(49)];
  assert.ok(right < left * 0.7, `${left} wide at the left and ${right} at the right`);
});

test('the prompt lists each joint with its angle, and nothing without one', () => {
  const part = emptyPart();
  const without = buildPrompt({ part });
  assert.doesNotMatch(without, /\nJoints, /);
  delete part.joints; // as in parts saved before there were joints
  assert.equal(buildPrompt({ part }), without);
  applyLine(part, { joint: { id: 'pivot', group: 'arm', axis: '-Y', at: ['length/2', 0, 13], max: 180, now: 35 } });
  assert.match(buildPrompt({ part }), /\nJoints, .*\n\{"id":"pivot","group":"arm",.*"now":35\} \(nothing is in its group now\)\n/);
  applyLine(part, { feature: { id: 'top', type: 'sphere', d: 4, group: 'arm', off: true } });
  assert.match(buildPrompt({ part }), /\nJoints, .*\n\{"id":"pivot","group":"arm",.*"now":35\}\n/, 'a hidden step is still in its group');
});

test('Claude is told that the end of a slide follows a size, and sees it written that way', () => {
  assert.match(MOVING, /min and max may be expressions of the sizes/);
  assert.match(MOVING, /Let its max follow the length of what slides/);
  const part = emptyPart();
  applyLine(part, { param: 'tray_l', value: 60 });
  applyLine(part, { joint: { id: 'tray_slide', type: 'slide', group: 'tray', axis: '+X', max: 'tray_l' } });
  assert.match(buildPrompt({ part }), /\n\{"id":"tray_slide",.*"min":0,"max":"tray_l","now":0\}/);
});

test('Claude is told how to fasten a body of its own to a moving piece, and gets such a joint back as it was sent', () => {
  const joint = JSON.parse(/(\{"joint":\{[^}]*"type":"fixed"[^}]*\}\})/.exec(MOVING)[1]);
  const part = emptyPart();
  assert.equal(applyLine(part, joint).kind, 'joint');
  assert.ok(buildPrompt({ part }).includes(`\n${JSON.stringify(joint.joint)}`));
});

test('Claude is told how to tie pieces that move each other, and a part with ties lists them', () => {
  assert.match(MOVING, /\nPIECES THAT MOVE EACH OTHER\. /);
  assert.match(MOVING, /\{"tie":\{"id","groups":\["rod","piston"\],"at":\[x,y,z\]\}\}/);
  assert.match(MOVING, /\{"tie":\{"id","joints":\["small_turn","large_turn"\],"ratio":-0\.5\}\}/);
  assert.match(MOVING, /\{"tie":\{"id","joints":\["cam_turn","follower_slide"\],"follows":\[\[0,0\],\[90,12\],\[180,12\],\[360,0\]\]\}\}/);
  assert.match(MOVING, /every joint that a tie moves, slides too, limits well beyond/);
  assert.match(GUIDE.slice(0, GUIDE.indexOf('\nSHAPE FIRST')), /\n\{"tie":\{.*\n\{"remove":"id"\}.* a tie,/);
  const part = emptyPart();
  for (const id of ['small', 'large', 'rack']) {
    applyLine(part, { feature: { id, type: 'cylinder', group: id, d: 10, h: 5 } });
    applyLine(part, { joint: { id: `${id}_turn`, group: id, axis: 'Z', at: [0, 0, 0] } });
  }
  assert.doesNotMatch(buildPrompt({ part }), /\nTies, /);
  applyLine(part, { tie: { id: 'mesh', joints: ['small_turn', 'large_turn'], ratio: -0.5 } });
  applyLine(part, { tie: { id: 'pin', groups: ['large', 'rack'], at: [5, 0, 0], along: 'X' } });
  assert.match(buildPrompt({ part }), /\nTies, .*\n\{"id":"mesh","joints":\["small_turn","large_turn"\],"ratio":-0\.5\}\n\{"id":"pin","groups":\["large","rack"\],"at":\[5,0,0\],"along":"X"\}\n/);
});

test('Claude is told how to make a ball joint, and the rod in the example moves all the way with nothing to report', () => {
  for (const moving of [MOVING, WORDS_MOVING]) {
    const [, rule, example] = /\n(A ball joint, .*)\n((?:\{"(?:joint|tie)":.*\n)+)/.exec(moving);
    assert.match(rule, /two or three joints with the same "at".* axes square to each other.* helper groups, names without any steps, each "on" the one before, and the last is on the piece itself/);
    assert.match(rule, /at the other end only a pin tie/);
    assert.match(rule, /only for a real ball joint, never for a plain hinge/);

    const part = emptyPart();
    for (const id of ['handle', 'rod', 'mirror']) applyLine(part, { feature: { id, type: 'cylinder', group: id, d: 4, h: 10 } });
    for (const line of example.trim().split('\n').map((l) => JSON.parse(l))) assert.notEqual(applyLine(part, line).kind, 'error');
    const mechanism = mechanismOf(part);
    const [first] = part.joints;
    let values = Object.fromEntries(part.joints.map((j) => [j.id, j.now]));
    for (const end of [first.min, first.max]) {
      const moved = drive(mechanism, values, first.id, end);
      assert.equal(moved.stuck, null);
      values = moved.values;
      assert.ok(Math.abs(values[first.id] - end) < 0.01);
      assert.ok(part.joints.slice(1).every((j) => Math.abs(values[j.id]) > 1), 'all others go along');
    }
    assert.deepEqual(linkageProblems(part), []);
    assert.deepEqual(driversOf(part).map((j) => j.id), [first.id]);
  }
});

test('Claude is told when to send a motion, and a part with one lists it after the joints', () => {
  assert.match(MOVING, /\{"motion":\{"id":"unpack","moves":\[\{"joint":"lid_hinge","to":110,"s":1\},/);
  assert.match(MOVING, /only when the order matters or the person says one, such as "first the lid opens, then the tray slides out", and otherwise leave it out/);
  const part = emptyPart();
  applyLine(part, { joint: { id: 'lid', group: 'lid', axis: 'X', at: [0, 0, 0] } });
  assert.doesNotMatch(buildPrompt({ part }), /\nMotion, /);
  applyLine(part, { motion: { id: 'show', moves: [{ joint: 'lid', to: 80 }] } });
  assert.match(buildPrompt({ part }), /\n\{"id":"lid",.*\nMotion, .*\n\{"id":"show","moves":\[\{"joint":"lid","to":80,"s":1\}\]\}\n/);
  assert.match(tookBackText([{ ...touched(['rod']), motions: ['show'] }]), /\(steps: rod; motions: show\)/);
});

test('hidden steps are explained only when there are some', () => {
  const part = emptyPart();
  applyLine(part, { feature: { id: 'rear_pin', type: 'cylinder', d: 4, h: 10 } });
  assert.doesNotMatch(buildPrompt({ part }), /must stay hidden/);
  part.features[0].off = true;
  assert.match(buildPrompt({ part }), /The person hid the steps marked "off":true\. They must stay hidden\..*\n\nSteps, in order:\n/);
});

test('Claude is told to make one body hollow, and to model an inside it was shown', () => {
  const prompt = buildPrompt({ part: emptyPart() });
  const steps = prompt.slice(prompt.indexOf('\nSTEPS'), prompt.indexOf('\nLIMITS'));
  assert.match(steps, /"hollow":\{"t":"wall","open":\["-Z"\]\}/);
  assert.match(steps, /On an extrude, cylinder, revolve, loft or sweep "open":\[\] keeps the walls closed all round/);
  assert.match(steps, /A sweep whose path closes into a ring has no ends: "open":\[\] makes it hollow all the way round/);
  assert.match(steps, /from the first step for housings, covers, channels and arms that are hollow on the real thing/);
  assert.match(steps, /all circles or ellipses opens on a long side at the widest line of each section/);
  assert.match(steps, /A sweep whose sections are all circles or ellipses opens there at the widest line of each section/);
  assert.match(steps, /the open rim stays sharp\. Corners of the outline along the open side may keep their cornerRadius/);
  assert.match(steps, /shown the inside of something, model it.*\n?.*A note about it is not enough/);
});

test('Claude is told which picture goes with which sentence', () => {
  const talk = ['this is round', 'and here is a slot'].map((text) => ({ who: 'person', text, fresh: true }));
  const prompt = buildPrompt({ part: emptyPart(), talk, task: 'words' });
  assert.match(prompt, /several sentences, each picture says which one it goes with, and "here" or "this" means what that picture shows/);
});

test('Claude is told to decide first whether a body is a shell, bent sheet or solid', () => {
  const prompt = buildPrompt({ part: emptyPart(), task: 'fill' });
  const shape = prompt.slice(prompt.indexOf('\nSHAPE FIRST'), prompt.indexOf('\nSIZES'));
  assert.match(shape, /Before you send a body, decide from the pictures and from what the thing is/);
  assert.match(shape, /moulded shell or cover gets "hollow" in that step, open on the side that is open on the real thing/);
  assert.match(shape, /Bent sheet, .* is a thin-walled outline or a hollow body/);
  assert.match(shape, /Plates, shafts and blocks are solid/);
  assert.match(shape, /Never send a solid block to carve out later/);
  assert.match(prompt.slice(prompt.indexOf('---- NOW')), /every body whether it is a shell, bent sheet or solid, and send it that way at once/);
});

const roundedText = () => GUIDE.slice(GUIDE.indexOf('For a body that is rounded all over'), GUIDE.indexOf('\nWhen there is a MODEL picture'));

test('Claude is told which step suits a rounded body', () => {
  const shape = GUIDE.slice(GUIDE.indexOf('\nSHAPE FIRST'), GUIDE.indexOf('\nSIZES'));
  const rounded = roundedText();
  assert.ok(rounded && shape.includes(rounded));
  assert.match(rounded, /egg, bean or pebble is a "sphere" with "size"/);
  assert.match(rounded, /outline changes along its length is a "loft" with "ruled":false, and "dome":\{"start":"height","end":"height"\} where an end is round/);
  assert.match(rounded, /handle, stem or spout that bends is a "sweep"/);
  assert.match(rounded, /Where one round piece runs into another, put "blend" on the second\./);
  assert.match(rounded, /block with a "round" is right only when its faces are really flat/);
  assert.ok(rounded.length < 1200, `${rounded.length} characters go with every request`);
});

test('the rounded example in the prompt builds as one body with a soft joint', async () => {
  const lines = roundedText().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => l.feature.type), ['sweep', 'sphere']);
  const kernel = await loadKernel();
  const build = (features) => {
    const part = emptyPart();
    for (const feature of features) assert.equal(applyLine(part, { feature }).kind, 'feature');
    const out = kernel.build(part);
    assert.deepEqual(out.problems, []);
    return out;
  };
  const [neck, knob] = lines.map((l) => l.feature);
  const { blend, ...sharp } = knob;
  assert.ok(build([neck, knob]).volume > build([neck, sharp]).volume + 1, 'the blend fills the joint');
});

test('Claude is told to fit inside pieces between the walls that hold them', () => {
  const prompt = buildPrompt({ part: emptyPart() });
  const shape = prompt.slice(prompt.indexOf('\nSHAPE FIRST'), prompt.indexOf('\nSIZES'));
  assert.match(shape, /Springs, rods, sliders .* lie in the space of the body that holds them/);
  assert.match(shape, /from that body's walls and named sizes, so that they fit between the walls and do not cut through them/);
});

test('Claude is asked which photos do not show the part, except when it has to be quick', () => {
  const now = (task) => buildPrompt({ part: emptyPart(), task, pictures: ['The camera now.'] }).split('---- NOW ----')[1];
  for (const task of ['fill', 'look', 'check']) assert.match(now(task), /list their numbers in an \{"empty"\} line/, task);
  for (const task of ['rough', 'words', 'repair']) assert.doesNotMatch(now(task), /"empty"/, task);
});

test('a check may take steps away, but not what the person set or removed', () => {
  const now = buildPrompt({ part: emptyPart(), task: 'check' }).split('---- NOW ----')[1];
  assert.match(now, /remove every step that is not on the real part/);
  assert.match(now, /send a better body under the same id and remove the patches/);
  assert.match(now, /Keep every size that is "said", "ruler", "tap" or "typed"/);
  assert.match(now, /Leave what the person hid or removed by hand as it is/);
});

test('Claude is asked which side each photo shows, except when it has to be quick', () => {
  const prompt = (task) => buildPrompt({ part: emptyPart(), task, pictures: ['The camera now.'] }).split('---- NOW ----');
  for (const task of ['fill', 'look', 'check']) assert.match(prompt(task)[1], /every photo that shows the part, .* in a \{"seen"\} line right after \{"say"\}/, task);
  for (const task of ['rough', 'words', 'repair']) assert.doesNotMatch(prompt(task)[1], /"seen"/, task);
  const line = prompt('look')[0].split('\n').find((l) => l.startsWith('{"seen"'));
  const example = line.slice(0, line.indexOf('  '));
  const { seen } = JSON.parse(example);
  assert.deepEqual(applyLine(emptyPart(), { seen }).pictures, seen, 'the example is kept whole, with its box');
  assert.match(line, /boxes is optional .* fractions of its width and height, from its top left corner/);
  assert.match(line, /Leave out the MODEL picture/);
  assert.match(line, /Compare the photo with the MODEL picture/);
  assert.match(line, /Never ask the person which side it is/);
});

test('Claude is told to name a side by how the part was turned, and to settle an unsure one later', () => {
  const [before, now] = buildPrompt({ part: emptyPart(), task: 'look' }).split('---- NOW ----');
  const line = before.split('\n').find((l) => l.startsWith('{"seen"'));
  for (const text of [line, now]) {
    assert.match(text, /which way the part was turned between (the )?two pictures.* tell left from right/);
    assert.match(text, /"sure":false,? (and )?go on modelling/);
    assert.match(text, /Never ask the person/);
  }
  assert.match(line, /send the line again with the number of the earlier picture, if it is in the list/);
});

test('A view into a part that stands open is the inside, wherever photos get their sides named', () => {
  const rule = /When a moving piece stands open, a view into the part is the inside, whichever way the opening points, so neither the top nor the bottom/g;
  const pictures = ['A new side of the part, not studied yet.'];
  for (const task of ['fill', 'look', 'check']) {
    const parts = buildPrompt({ part: emptyPart(), task, pictures }).split('---- NOW ----');
    assert.deepEqual(parts.map((text) => text.match(rule)?.length), [1, 1], task);
  }
});

test('each length is listed with its fraction of the longest outside length', () => {
  const part = emptyPart();
  applyLine(part, { param: 'length', value: 9, unit: 'cm', source: 'guess' });
  applyLine(part, { param: 'wall', value: 2.5, unit: 'mm', source: 'guess' });
  applyLine(part, { param: 'tilt', value: 30, unit: 'deg', source: 'guess' });
  applyLine(part, { param: 'vents', value: 3, unit: '', source: 'guess' });
  const sizes = (report) => {
    const prompt = buildPrompt({ part, report });
    return prompt.slice(prompt.indexOf('\nSizes:'), prompt.indexOf('\nSteps, in order'));
  };
  const built = sizes({ empty: false, box: [[-45, -28, 0], [45, 28, 24]], volume: 1000, problems: [] });
  assert.match(built, /\nlength = 9 cm \(1 of the longest\) \(guess\) "length"\n/);
  assert.match(built, /\nwall = 2\.5 mm \(0\.028 of the longest\) \(guess\) "wall"\n/);
  assert.match(built, /\ntilt = 30 deg \(guess\) "tilt"\n/);
  assert.match(built, /\nvents = 3  \(guess\) "vents"\n/);
  for (const report of [null, { empty: true, problems: [] }]) {
    assert.match(sizes(report), /\nwall = 2\.5 mm \(guess\) "wall"\n/);
    assert.doesNotMatch(sizes(report), /of the longest/);
  }
});

test('Claude is told to keep small guessed sizes in proportion while the scale is unknown', () => {
  const prompt = buildPrompt({ part: emptyPart() });
  const sizes = prompt.slice(prompt.indexOf('\nSIZES'), prompt.indexOf('\nAXES'));
  assert.match(sizes, /overall length is itself a guess.*must keep the fraction .* seen in the picture, and must not be rounded to a common stock size/);
  assert.match(sizes, /stock and fastener sizes where one fits and the scale is known/);
  assert.match(sizes, /wall's thickness at its open rim against the outside width in the same picture, and a post's height against the wall beside it/);
});

test('Claude is told that a size given for one piece is without the pieces on it', () => {
  for (const real of [true, false]) {
    const prompt = buildPrompt({ part: emptyPart(), real });
    const sizes = prompt.slice(prompt.indexOf('\nSIZES'), prompt.indexOf('\nAXES'));
    assert.match(sizes, /given for one piece is that piece's own, without the lid, cap .* unless the words say "closed", "overall", "in total" or "with the lid"\./);
  }
});

const conversation = (input) => {
  const prompt = buildPrompt({ part: emptyPart(), ...input });
  return prompt.slice(prompt.indexOf('---- THE CONVERSATION'), prompt.indexOf('---- PICTURES'));
};

test('what Claude asked is listed oldest first, with repeats counted', () => {
  const same = ['Close the stapler, then show me the top.', 'close the stapler then show me the top', 'Close the stapler, then show me the TOP!'];
  const repeated = conversation({ asks: same, lastAsk: same[2] });
  assert.equal(repeated.match(/show me the top/gi).length, 1);
  assert.match(repeated, /You have already asked, oldest first:\n- Close the stapler, then show me the TOP! \(3 times\)\n/);
  assert.match(conversation({ asks: ['Show the top.', 'Show the base.', 'Show the hinge.'] }), /oldest first:\n- Show the top\.\n- Show the base\.\n- Show the hinge\.\n/);
  assert.match(conversation({ asks: ['Show the top.', 'Show the base.', 'Show the top.'] }), /oldest first:\n- Show the base\.\n- Show the top\. \(2 times\)\n/, 'the latest is always last');
  assert.doesNotMatch(conversation({ asks: [] }), /asked|asks/);
});

test('a question of the page itself is told apart from what Claude asked', () => {
  const both = conversation({ asks: ['Show the top.'], lastAsk: 'Next, measure this: width.' });
  assert.match(both, /oldest first:\n- Show the top\.\n\nThe page itself now asks them: Next, measure this: width\./);
});

test('Claude is told to stop repeating itself, and that words need no question', () => {
  const prompt = buildPrompt({ part: emptyPart(), task: 'words' });
  assert.match(prompt, /Never ask for something that is twice or more in the list/);
  assert.match(prompt.slice(prompt.indexOf('---- NOW')), /\{"ask"\} is optional/);
});

test('Claude is told that the colours of the MODEL picture only tell the pieces apart', () => {
  assert.match(GUIDE, /orange is solid material, and what lies behind the cut has the colour of its piece\./);
  assert.match(GUIDE, /The colours in the MODEL picture only tell the pieces apart and are not the colours of the real part\./);
});

test('Claude is told what to do when they only say that something is wrong', () => {
  const prompt = buildPrompt({ part: emptyPart(), task: 'words' });
  assert.match(prompt.slice(prompt.indexOf('---- NOW')), /only say that something is wrong, compare what was changed last, .* correct the clearest difference, and if none can be seen \{"ask"\} which piece they mean/);
});

test('Claude is told to model a detail the person points out, and to leave chat alone', () => {
  const prompt = buildPrompt({ part: twoPieces(), task: 'words', pictures: ['The camera now.'] });
  const now = prompt.slice(prompt.indexOf('---- NOW'));
  assert.match(now, /Naming or pointing at a feature .* asks you to model it: add it at once with guessed sizes, also when it is inside or hidden/);
  assert.match(now, /\{"say"\} or \{"note"\} alone is not enough/);
  assert.match(now, /already has it, .* send its step again with the number, shape and place the picture shows, and leave it only where the picture does not clearly differ/);
  assert.match(now, /simplest likely form and \{"ask"\} for a closer look/);
  assert.match(now, /only chat, praise or are cut off mid-sentence, send just \{"say"\}/);
  assert.match(now, /moving piece the newest picture shows at another angle: send its \{"joint"\} line/);
});

test('a first rough sketch is told nothing about pieces that move, and still has the limits', () => {
  const limits = GUIDE.slice(GUIDE.indexOf('\nLIMITS\n'));
  assert.match(limits, /firearms/);
  for (const [real, moving] of [[true, MOVING], [false, WORDS_MOVING]]) {
    const made = (task) => buildPrompt({ part: emptyPart(), talk: [{ who: 'person', text: 'a box with a hinged lid', fresh: true }], task, real });
    assert.ok(!made('rough').includes(moving.split('\n')[0]));
    assert.ok(made('rough').includes(limits));
    for (const task of ['words', 'fill']) assert.ok(made(task).includes(moving), task);
  }
});

test('a first rough sketch starts with the main body, unless they gave a number', () => {
  const nowOf = (text, real, more = []) => buildPrompt({ part: emptyPart(), talk: [...more, { who: 'person', text, fresh: true }], task: 'rough', real }).split('---- NOW ----')[1];
  const nameFirst = /Lines: \{"say"\}, \{"rename"\}, the params, the steps, nothing else\./;
  const bodyFirst = /The very first line is the step of the main body: one plain block or cylinder, .* Then come \{"say"\}, \{"rename"\}, the params and the other steps, .* in quotes/;
  for (const real of [true, false]) {
    for (const text of ['a box, 60 wide', 'a cap for a tube of 32mm', 'a hook for a twenty five millimeter rail', 'a plate with four holes', 'a disc an inch thick', 'half inch rod', 'a ⅜ pin']) {
      assert.match(nowOf(text, real), nameFirst, text);
      assert.doesNotMatch(nowOf(text, real), bodyFirst, text);
    }
    for (const text of ['a box with a hinged lid', 'okay so model this one', 'can you make one of these', 'a stand for my phone, often used']) {
      assert.match(nowOf(text, real), bodyFirst, text);
      assert.doesNotMatch(nowOf(text, real), nameFirst, text);
    }
    assert.match(nowOf('make it a hook', real, [{ who: 'person', text: 'the rail is 25 thick' }]), nameFirst, 'a size said before counts too');
    assert.match(nowOf('make it a hook', real, [{ who: 'claude', text: 'I need 2 sizes' }]), bodyFirst, 'only their own words count');
  }
});

test('Claude is told not to model what is said about the app', () => {
  assert.match(GUIDE, /\nWishes and remarks about the app, the camera, the screen, the recording or the light .* are not about the part: never model them, and never keep them as a \{"note"\}\.\n/);
  const nowOf = (task) => buildPrompt({ part: emptyPart(), task }).split('---- NOW ----')[1];
  for (const task of ['words', 'talk', 'rough']) {
    const now = nowOf(task);
    const [about, part] = now.slice(now.indexOf('Wishes and remarks about the app')).split('These are about the part:');
    for (const said of ['we need some sort of like ring light feature or something', 'the slider is slow', 'you can kind of see the light', 'it should save faster']) {
      assert.ok(about.includes(`"${said}"`), `${task}: ${said}`);
    }
    assert.match(about, /send only a short \{"say"\}, and no step, size, joint, \{"remove"\}, \{"rename"\} or \{"note"\}/, task);
    assert.match(about, /holds both, act only on the half about the part/, task);
    assert.match(part, /^ "add a ring around the hole", "make the slider longer" when the part has a slider, "there is a light in it" when it is a lamp\. When in doubt, .* on the part in the pictures or in the list of steps/, task);
  }
  assert.match(nowOf('words'), /hidden when closed\. The exception is what they say about the app\. Wishes and remarks/, 'right beside the rule it is an exception to');
  for (const task of ['fill', 'look', 'check', 'piece', 'repair']) {
    const prompt = buildPrompt({ part: emptyPart(), task, piece: { name: 'spring', steps: [], shared: [] } });
    assert.doesNotMatch(prompt.split('---- NOW ----')[1], /Wishes and remarks/, task);
  }
});

test('Claude is told that the app has no colours, for a part in the hand and one made from words', () => {
  for (const guide of [GUIDE, WORDS_GUIDE]) assert.match(guide, /\nThe app has no colours, .* \{"say"\} says that you cannot set one .* you change nothing for it/);
});

test('Claude is told the words that work for what the page does by itself, and only a wish for something new is noted', () => {
  const list = APP_DOES.map(([does, words]) => `${does}: "${words}"`).join('; ');
  assert.ok(list.split(/\s+/).length <= 120, `${list.split(/\s+/).length} words`);
  for (const task of ['words', 'talk', 'rough']) {
    const now = buildPrompt({ part: emptyPart(), task }).split('---- NOW ----')[1];
    assert.ok(now.includes(`when told in these words: ${list}. When they want something on that list, {"say"} gives the exact words`), task);
    assert.match(now, /cannot do, such as sending an email, \{"say"\} says so plainly\./, task);
    assert.match(now, /Only a wish for something new or better in the app is noted as a wish/, task);
  }
  assert.match(QUICK_GUIDE, /When the app may do it already, say you are looking; else that it is noted\./);
});

test('the page itself follows every sentence that Claude tells people to say', () => {
  const step = (id, more) => ({ id, type: 'extrude', depth: 10, shape: { kind: 'rect', w: 20, h: 20 }, ...more });
  const part = { ...emptyPart(), features: [step('body'), step('cover', { group: 'lid' }), step('knob', { group: 'knob', off: true })] };
  const { runs } = appWith({ part, pieces: 2, mode: 'live', earlier: [{ name: 'Phone stand' }] });
  const does = Object.fromEntries(APP_DOES.map(([, words]) => [words, runs(words)]));
  for (const [words, called] of Object.entries(does)) assert.ok(called, words);
  for (const words of ['save it as an STL', 'save it as a STEP', 'save it as a 3MF', 'save it as a GLB', 'save a film of it moving', 'save the project', 'print the lid']) assert.match(does[words], /saveAloud/, words);
  assert.equal(runs('send it by email'), false);
});

test('Claude is told not to remove a feature because of one misheard word', () => {
  const [guide, now] = buildPrompt({ part: emptyPart(), task: 'words' }).split('---- NOW ----');
  const speech = guide.split('\n').find((l) => l.startsWith('Speech is transcribed by machine'));
  assert.match(speech, /does not fit what they have just been saying is probably misheard too, and the sentences before it show what was meant/);
  assert.match(speech, /"groups" or "gross" while they talk about grooves is grooves, and "can see" may arrive as "cancel"/);
  assert.match(speech, /points at a feature is never a reason to remove it/);
  assert.match(now, /only when the words clearly ask for it, such as "remove", "delete" or "take that off", and nothing around them says they are showing you that feature; then do it at once/);
});

test('a phrase that changed nothing is read together with the new words', () => {
  const talk = [{ who: 'person', text: 'staple part', fresh: true }];
  assert.match(conversation({ talk, unfinished: ['the circles on the'] }), /read them together:\nthe circles on the\n\nNEW words:\nstaple part\n/);
  assert.doesNotMatch(conversation({ talk }), /read them together/);
  assert.doesNotMatch(conversation({ unfinished: ['the circles on the'] }), /read them together/, 'only new words can finish it');
});

test('sentences that are worked out elsewhere are named once, apart from the new words, and nothing is to be made for them', () => {
  const talk = [{ who: 'person', text: 'It is a box.' }, { who: 'person', text: 'make it deeper', fresh: true }];
  const others = [{ text: 'there is a slot on top', ids: ['new_3', 'new_3_2'] }, { text: 'and the lid is thin', ids: [] }];
  for (const task of ['words', 'look', 'check']) {
    const input = { part: emptyPart(), talk: task === 'words' ? talk : talk.slice(0, 1), task };
    const prompt = buildPrompt({ ...input, others });
    for (const { text } of others) assert.equal(prompt.split(text).length, 2, `${task}: ${text}`);
    const [before, after] = prompt.split('Being worked out separately at this moment:\n');
    assert.match(before, /---- THE CONVERSATION ----\n\nEarlier:\nPerson: It is a box\.\n\n$/, task);
    assert.match(after, /^- there is a slot on top \(stand-ins: "new_3", "new_3_2"\)\n- and the lid is thin\nMake, change or remove nothing for these sentences, .*Do not touch the steps named as their stand-ins.*what "it" means\.\n\n/, task);
    if (task === 'words') assert.match(after, /\n\nNEW words:\nmake it deeper\n\n/);
    assert.equal(buildPrompt({ ...input, others: [] }), buildPrompt(input), task);
    assert.equal(prompt.replace(/Being worked out separately[^]*?means\.\n\n/, ''), buildPrompt(input), `${task}: the rest stays as it was`);
  }
  assert.doesNotMatch(conversation({ others: others.slice(1) }), /stand-ins/);
});

test('Claude is told to send a body again as a hollow one once its inside is seen', () => {
  for (const task of ['words', 'look', 'check']) {
    const prompt = buildPrompt({ part: twoPieces(), task, pictures: ['The camera now.'] });
    const now = prompt.slice(prompt.indexOf('---- NOW'));
    assert.match(now, /own step again first, with the same id, everything else it had, and "hollow"/, task);
    assert.match(now, /Never cut pockets into a solid body/, task);
    assert.match(now, /\{"remove"\} the pockets and ribs .* stand within the new space/, task);
  }
});

test('bodies that are cut into while still solid are named after the steps', () => {
  const box = (id, more) => ({ id, type: 'extrude', at: [0, 0, 0], depth: 20, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
  const pocket = (more) => box('pocket', { op: 'cut', depth: 15, ...more });
  const named = (features, task) => {
    const prompt = buildPrompt({ part: { ...emptyPart(), features }, task });
    return /\nSteps, in order:\n(?:\{.*\}\n)+\nStill solid, [^:]*: ([^.]*)\. That is fine for a body that really is solid/.exec(prompt)?.[1] ?? (prompt.includes('Still solid') ? 'misplaced' : null);
  };
  const arm = { group: 'arm' };
  const wall = { hollow: { t: 2, open: ['-Z'] } };
  assert.equal(named([box('body'), pocket()]), 'body');
  assert.equal(named([box('body'), { id: 'bore', type: 'hole', axis: '-Z', at: [0, 0, 20], d: 5, depth: 'through' }]), 'body');
  assert.equal(named([box('body'), box('cover', arm), pocket(arm)]), 'cover', 'only the piece that is cut');
  assert.equal(named([box('body'), box('lug'), pocket()]), 'body, lug');
  assert.equal(named([box('body')]), null, 'a plain block');
  assert.equal(named([box('body', wall), pocket()]), null, 'a hollow one');
  assert.equal(named([box('body'), pocket(arm)]), null, 'the cut is in another piece');
  assert.equal(named([box('body'), pocket(), box('foot')]), 'body', 'a cut does not reach what is added after it');
  const shell = { id: 'walls', type: 'shell', t: 2, open: ['+Z'] };
  assert.equal(named([box('body'), shell, pocket()]), null, 'hollowed by a shell');
  assert.equal(named([box('body'), { ...shell, ...arm }, pocket()]), 'body', 'the shell is in another piece');
  assert.equal(named([box('body'), pocket({ off: true })]), null, 'the cut is hidden');
  assert.equal(named([box('body', { off: true }), box('lug'), pocket()]), 'lug', 'the body is hidden');
  assert.equal(named([]), null);
  for (const task of ['words', 'fill', 'look', 'check', 'talk']) assert.equal(named([box('body'), pocket()], task), 'body', task);
  for (const task of ['rough', 'repair']) assert.equal(named([box('body'), pocket()], task), null, task);
});

test('Claude is told to mend a body that a detail does not fit, not to patch it', () => {
  const guide = buildPrompt({ part: emptyPart() });
  assert.match(guide.slice(0, guide.indexOf('\nSIZES')), /detail does not fit the body it belongs to.* send that body's own step again, with the same id and the right outline, wall or curve, and remove the steps/);
  for (const task of ['words', 'look', 'check']) {
    const prompt = buildPrompt({ part: twoPieces(), task, pictures: ['The camera now.'] });
    const now = prompt.slice(prompt.indexOf('---- NOW'));
    assert.match(now, /do not patch it: send that body's own step again, .* \{"remove"\} the steps that only made up for the wrong body/, task);
    assert.match(now, /new step only for something that really is a separate feature/, task);
  }
});

test('a body with many steps after it is named with their ids, as a question', () => {
  const step = (id, more) => ({ id, type: 'extrude', at: [0, 0, 0], depth: 5, shape: { kind: 'rect', w: 6, h: 4 }, ...more });
  const row = (count, more) => Array.from({ length: count }, (_, i) => step(`${more?.group ?? 'fix'}_${i + 1}`, { op: i % 2 ? 'cut' : 'add', ...more }));
  const named = (features, task) => {
    const prompt = buildPrompt({ part: { ...emptyPart(), features }, task });
    const found = /\nBodies with many steps [^:]*:\n((?:- .*\n)+)Do some of these steps .*\? Real holes, ribs/.exec(prompt)?.[1];
    return found?.trimEnd().split('\n') ?? (prompt.includes('Bodies with many steps') ? 'misplaced' : null);
  };
  const eight = ['- body: fix_1, fix_2, fix_3, fix_4, fix_5, fix_6, fix_7, fix_8'];
  const arm = { group: 'arm' };
  assert.deepEqual(named([step('body'), ...row(8)]), eight);
  assert.equal(named([step('body'), ...row(2)]), null);
  assert.equal(named([step('body'), ...row(5)]), null);
  assert.equal(named([step('body'), ...row(6)]).length, 1);
  assert.equal(named([step('body'), ...row(4), step('cover', arm), ...row(4, arm)]), null, 'each piece counts its own steps');
  assert.deepEqual(named([step('body'), step('cover', arm), ...row(6, arm)]), ['- cover: arm_1, arm_2, arm_3, arm_4, arm_5, arm_6']);
  assert.equal(named([step('body'), step('cover', arm), ...row(6), ...row(6, arm)]).length, 2);
  assert.equal(named([step('body'), ...row(8, { off: true })]), null, 'hidden steps do not count');
  assert.equal(named([step('body'), ...row(5), { id: 'soft', type: 'fillet', r: 1, edges: 'all' }, { id: 'coil', type: 'spring', at: [0, 0, 0], d: 5, wire: 1, h: 10, turns: 4 }]), null, 'neither rounded edges nor a spring make up for a shape');
  assert.equal(named([]), null);
  for (const task of ['words', 'fill', 'look', 'check', 'talk']) assert.deepEqual(named([step('body'), ...row(8)], task), eight, task);
  for (const task of ['rough', 'repair']) assert.equal(named([step('body'), ...row(8)], task), null, task);
});

const touched = (steps, joints = [], sizes = []) => ({ steps, joints, sizes });

test('what they took back is named, at most six names', () => {
  assert.equal(tookBackText([touched(['lid', 'rim'], [], ['Wall'])]), 'I took back the last change (steps: lid, rim; sizes: Wall). Do not make it again unless I ask.');
  assert.equal(tookBackText([touched(['lid']), touched(['lid', 'rim'], ['pivot'])]), 'I took back the last 2 changes (steps: lid, rim; joints: pivot). Do not make them again unless I ask.');
  assert.match(tookBackText([{ ...touched([]), ties: ['wrist_pin'] }]), /\(ties: wrist_pin\)/);
  assert.match(tookBackText([touched(['a', 'b', 'c', 'd'], ['e'], ['F'])]), /\(steps: a, b, c, d; joints: e; sizes: F\)/);
  assert.match(tookBackText([touched(['a', 'b', 'c', 'd', 'e', 'f'], [], ['G'])]), /\(steps: a, b, c, d, e, f and others\)/);
  assert.match(tookBackText([{ ...touched(['rod']), ties: ['wrist_pin'] }, touched([], [], ['Wall'])]), /\(steps: rod; ties: wrist_pin; sizes: Wall\)/);
});

test('the name of a step they took back does not decide what the part is', () => {
  const prompt = (who) => buildPrompt({ part: emptyPart(), talk: [{ who, text: tookBackText([touched(['hinge'])]) }] });
  assert.match(prompt('person'), /HOW SUCH THINGS ARE USUALLY MADE/);
  assert.doesNotMatch(prompt('undo'), /HOW SUCH THINGS ARE USUALLY MADE/);
  assert.match(prompt('undo'), /Person: I took back the last change \(steps: hinge\)/);
});

const person = (text) => ({ who: 'person', text });
const claude = (text) => ({ who: 'claude', text });
const earlier = (talk) => conversation({ talk }).match(/Earlier:\n[^]*?(?=\n\n)/)[0];

test('what they said first is still known after twenty exchanges', () => {
  const fact = 'It is hollow underneath with a 2 mm wall';
  const talk = [person(fact)];
  for (let i = 1; i <= 20; i++) talk.push(claude(`Reply ${i}.`), person(`Detail ${i}.`), person('Um'));
  const theirs = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `Person: Detail ${from + i}.`);
  const last = [17, 18, 19, 20].flatMap((i) => [`You: Reply ${i}.`, `Person: Detail ${i}.`]);
  assert.deepEqual(earlier(talk).split('\n'), ['Earlier:', `Person: ${fact}`, ...theirs(1, 16), ...last]);
});

test('a bare okay is kept only as an answer to Claude', () => {
  const talk = [person('Okay'), claude('Is it hollow?'), person('Yeah'), person('Um'), person('With a spring')];
  assert.equal(earlier(talk), 'Earlier:\nYou: Is it hollow?\nPerson: Yeah\nPerson: With a spring');
});

test('long talk loses its oldest lines first', () => {
  const talk = Array.from({ length: 70 }, (_, i) => person(`Detail ${i + 1}.`));
  assert.equal(earlier(talk).split('\n')[1], 'Person: Detail 11.');
  const long = talk.map((t) => person(`${t.text} ${'x'.repeat(190)}`));
  const block = earlier(long);
  assert.ok(block.length <= 6000 && block.length > 5700, `${block.length} characters`);
  assert.match(block, /Detail 70\. x+$/);
  assert.doesNotMatch(block, /Detail 11\./);
});

test('a reload keeps every sentence Claude is reminded of', () => {
  const talk = [person('Too old'), person('Too old as well')];
  for (let i = 1; i <= 60; i++) talk.push(claude(`Reply ${i}.`), person(i === 1 ? 'Yeah' : `Detail ${i}.`), person('Um'));
  const kept = talkToKeep(talk);
  assert.equal(kept.length, 180);
  assert.equal(earlier(kept), earlier(talk));
  assert.match(earlier(kept), /^Earlier:\nPerson: Yeah\n/);
  assert.deepEqual(talkToKeep(talk.slice(0, 5)), talk.slice(0, 5));
  const waiting = talk.map((t, i) => (i === 1 ? { ...t, fresh: true } : t));
  assert.deepEqual(talkToKeep(waiting), waiting, 'nor is one lost that still waits for an answer');
});

test('Claude is told never to ask which side is being shown', () => {
  const ask = buildPrompt({ part: emptyPart() }).split('\n').find((l) => l.startsWith('{"ask"'));
  assert.match(ask, /Never ask them to say or press which side they are showing/);
  assert.match(ask, /may still ask them to turn the part over or to open it/);
});

const twoPieces = () => {
  const part = emptyPart();
  applyLine(part, { param: 'inner_w', value: 30, unit: 'mm', source: 'guess' });
  const box = (id, more) => applyLine(part, { feature: { id, type: 'extrude', at: [0, 0, 0], depth: 20, shape: { kind: 'rect', w: 'inner_w', h: 40 }, ...more } });
  box('tray');
  box('tray_pocket', { op: 'cut', depth: 15 });
  box('cover', { group: 'cover' });
  box('cover_pocket', { group: 'cover', op: 'cut', depth: 15 });
  return part;
};
const cover = { name: 'top cover', steps: ['cover', 'cover_pocket'], shared: ['inner_w', 'pivot_z'] };

test('one piece is redone by itself, with the sizes it shares', () => {
  const prompt = buildPrompt({ part: twoPieces(), task: 'piece', piece: cover });
  assert.ok(prompt.startsWith(GUIDE));
  const now = prompt.split('---- NOW ----')[1];
  assert.match(now, /\nThe piece to work on: top cover\nIts steps now: cover, cover_pocket\nShared sizes, .*: inner_w, pivot_z\. Use them by name .* do not change or remove them/);
  assert.match(now, /Leave every other piece alone/);
  assert.match(now, /send it back whole/);
  assert.match(now, /as if you were starting afresh: the outline from each side, .* every hole, rib and slot, which edges are soft, .* smooth curve/);
  assert.match(now, /whether it is a shell, bent sheet or solid/);
  assert.match(now, /own step again first, with the same id, .* and "hollow"/);
  assert.match(now, /id of a step again where that step still fits, and \{"remove"\} those of its steps that were only patches/);
  assert.match(now, /send no \{"ask"\} and no \{"rename"\}/);
  assert.doesNotMatch(now, /stapl/i);
  assert.match(prompt, /\nSteps, in order:\n\{"id":"tray",/, 'the others stay in the list');
  assert.match(prompt, /\nStill solid, [^:]*: cover\. /, 'only its own bodies are questioned');
});

test('only the piece that is redone is asked about its many steps', () => {
  const part = twoPieces();
  const more = (group, name) => Array.from({ length: 6 }, (_, i) => {
    const id = `${name}_rib_${i + 1}`;
    applyLine(part, { feature: { id, type: 'extrude', at: [0, 0, 0], depth: 5, shape: { kind: 'rect', w: 6, h: 4 }, ...(group && { group }) } });
    return id;
  });
  more('', 'tray');
  const ribs = more('cover', 'cover');
  const prompt = buildPrompt({ part, task: 'piece', piece: { ...cover, steps: [...cover.steps, ...ribs] } });
  assert.match(prompt, /\nBodies with many steps [^:]*:\n- cover: cover_pocket, cover_rib_1, [^\n]*cover_rib_6\nDo some/);
  assert.doesNotMatch(prompt, /\n- tray: /);
});

test('a new piece that shares nothing has no line about shared sizes', () => {
  const now = buildPrompt({ part: twoPieces(), task: 'piece', piece: { name: 'spring', steps: [], shared: [] } }).split('---- NOW ----')[1];
  assert.match(now, /\nThe piece to work on: spring\nIts steps now: none yet\n/);
  assert.doesNotMatch(now, /Shared sizes/);
});

test('the other requests say nothing about a single piece', () => {
  for (const task of ['rough', 'words', 'talk', 'fill', 'look', 'check', 'repair']) {
    const prompt = buildPrompt({ part: twoPieces(), task });
    assert.equal(buildPrompt({ part: twoPieces(), task, piece: cover }), prompt, task);
    assert.doesNotMatch(prompt, /The piece to work on|Leave every other piece alone/, task);
  }
});

test('Claude judges two models by outline, features and proportions, without the modelling guide', () => {
  const prompt = buildPrompt({ part: twoPieces(), task: 'judge', pictures: ['A photo.', 'BEFORE.', 'AFTER.'] });
  assert.ok(!prompt.includes(GUIDE.slice(0, 80)));
  assert.match(prompt, /outline first, then the features, .* and then the proportions/);
  for (const answer of ['before', 'after', 'same']) assert.ok(prompt.includes(`{"better":"${answer}"}`));
  assert.match(prompt, /1\. A photo\.\n2\. BEFORE\.\n3\. AFTER\.$/);
});

test('something made from words alone is designed, and nothing is asked of a camera', () => {
  const made = (task) => buildPrompt({ part: emptyPart(), talk: [{ who: 'person', text: 'a hook for a rail', fresh: true }], task, real: false });
  for (const task of ['rough', 'words', 'fill', 'look', 'check']) {
    const [guide, now] = [made(task), made(task).split('---- NOW ----')[1]];
    assert.ok(guide.startsWith(WORDS_GUIDE), 'the guide stays the same, so that it is only read once');
    assert.match(guide, /There is no real part this time/);
    assert.match(guide, /Never ask them to show, turn or measure anything/);
    assert.doesNotMatch(now, /photo|camera is|\{"seen"\}|\{"empty"\}|showing/, task);
  }
  assert.doesNotMatch(buildPrompt({ part: emptyPart(), task: 'words' }), /MADE FROM WORDS ALONE/);
});

test('the guide for words alone leaves out what is about photos and rulers, and nothing else', () => {
  const [real, alone] = [true, false].map((real) => buildPrompt({ part: emptyPart(), real }));
  assert.ok(real.startsWith(`${GUIDE}\n\n---- THE PART SO FAR ----`));
  const aboutPhotos = /\{"seen"|\{"empty"|"?\bruler\b|\bphotos?\b|MOVEMENT picture|picture shows/;
  assert.match(GUIDE, aboutPhotos);
  assert.doesNotMatch(alone.split('---- NOW ----')[0], aboutPhotos);
  assert.doesNotMatch(WORDS_MOVING, aboutPhotos);
  const [whole, words] = [GUIDE + MOVING, WORDS_GUIDE + WORDS_MOVING];
  assert.ok(words.length < whole.length - 5000, `${words.length} letters instead of ${whole.length}`);

  const limits = GUIDE.slice(GUIDE.indexOf('\nLIMITS\n'));
  assert.ok(limits.length > 300 && WORDS_GUIDE.endsWith(limits));
  const rows = (guide) => guide.slice(guide.indexOf('\nSTEPS')).split('\n').flatMap((l) => /^(?:[a-z, ]+(?= {2,}\S)|\{"\w+":)/.exec(l)?.[0].trim() ?? []);
  assert.ok(rows(whole).length > 25);
  assert.deepEqual(rows(words), rows(whole), 'every step, shape, joint and tie');
  for (const kept of ['Speech is transcribed by machine', 'Wishes and remarks about the app', 'PIECES THAT MOVE EACH OTHER', 'SELECT is ', 'Its views cut through the middle']) {
    const rule = (guide) => guide.slice(guide.indexOf(kept)).split('\n')[0];
    assert.ok(whole.includes(kept));
    assert.equal(rule(words), rule(whole));
  }
  assert.doesNotMatch(words, /undefined|\n\n\n/);
});

test('a design stands closed in the example, and a real part as it is held', () => {
  const places = (guide) => [...guide.matchAll(/"now":(\d+)/g)].map((m) => Number(m[1]));
  assert.ok(places(WORDS_MOVING).length > 1);
  assert.ok(places(WORDS_MOVING).every((now) => now === 0));
  assert.doesNotMatch(WORDS_MOVING, /half open/);
  assert.match(WORDS_MOVING, /Leave "now" at 0 for every joint, unless they ask to see it open or at an angle\./);
  assert.match(MOVING, /hinged along its back edge, shown half open:\n/);
  assert.match(MOVING, /"max":110,"now":45\}\}\n/);
  assert.match(MOVING, /show the part as turned\. When a report says/);
  assert.doesNotMatch(MOVING, /Leave "now" at 0/);
});

test('a check of something made from words alone looks at screws and small gaps, and adds nothing for looks', () => {
  const now = buildPrompt({ part: emptyPart(), task: 'check', real: false }).split('---- NOW ----')[1];
  assert.match(now, /screws fit their holes and can be reached/);
  assert.match(now, /a picture does not show a small gap/);
  assert.match(now, /Add nothing for looks/);
  assert.match(now, /the design holds up/);
  assert.doesNotMatch(now, /They asked whether the model matches the real part|ruler|measure/);
});

test('a check of something made from words alone is about the design, and one of a real part about the photos', () => {
  const now = (real) => buildPrompt({ part: twoPieces(), task: 'check', pictures: ['MODEL: the current CAD model.'], real }).split('---- NOW ----')[1];
  const design = now(false);
  assert.match(design, /asked you to check the design/);
  for (const looked of [/can be made and put together/, /pieces that meet fit/, /move as far as they have to/, /walls are thick enough/, /loose, .* left over/]) assert.match(design, looked);
  assert.match(design, /Change nothing they chose/);
  assert.doesNotMatch(design, /real part|photo|compare|\{"seen"\}|\{"empty"\}/i);
  assert.match(now(true), /matches the real part.*at least five lengths/);
});

test('a check of something made from words alone holds it against what they asked for', () => {
  const now = (real) => buildPrompt({ part: emptyPart(), task: 'check', real }).split('---- NOW ----')[1];
  const made = now(false);
  assert.match(made, /against everything they have asked for/);
  assert.match(made, /each size they gave is in the model with its value/);
  assert.match(made, /do not run into each other, going by the kernel report/);
  assert.match(made, /Fix only what is clearly wrong/);
  assert.match(made, /Keep every size that is "said", "tap" or "typed" with its value, and leave what the person hid or removed by hand/);
  assert.match(made, /or say that it does what they asked for/);
  assert.doesNotMatch(made, /photo|"seen"|"empty"|real part/);
  assert.match(now(true), /They asked whether the model matches the real part/, 'a real part is still compared with its photos');
});

const block = (id, more) => ({ id, type: 'extrude', at: [0, 0, 0], depth: 20, shape: { kind: 'rect', w: 60, h: 40 }, ...more });
const RULES = {
  several: /There are several sentences/,
  model: /the MODEL picture with the photo|The MODEL picture is what they see/,
  movement: /The MOVEMENT picture shows how a piece moves/,
  opened: /body is open or empty inside and its step is still solid/,
  misfit: /does not fit its body because the body has the wrong shape/,
  posed: /moving piece the newest picture shows at another angle.*two pieces of one group apart/,
};
const PHOTO = 'The camera as they finished saying "A MOVEMENT picture, MODEL: x".';
const MODEL = 'MODEL: the current CAD model from six sides. Not a photo.';
const MOVEMENT = 'A MOVEMENT picture, for "like this": the frames of one movement in order.';

/** The names of the rules that go along with these words. */
function rulesFor({ features = [], joints = [], says = ['make it blue'], ...more }) {
  const talk = says.map((text) => ({ who: 'person', text, fresh: true }));
  const now = buildPrompt({ part: { ...emptyPart(), features, joints }, talk, task: 'words', ...more }).split('---- NOW ----')[1];
  assert.match(now, /Do exactly what the NEW words ask, and answer at once/);
  assert.match(now, /Wishes and remarks about the app/);
  assert.match(now, /only when the words clearly ask for it/);
  assert.match(now, /with source "said".*\{"ask"\} is optional here.*send just \{"say"\}/);
  assert.doesNotMatch(now, /undefined|false|  /);
  assert.equal(/Only this counts also/.test(now), ['opened', 'misfit', 'posed'].some((r) => RULES[r].test(now)) && more.real !== false);
  return Object.keys(RULES).filter((r) => RULES[r].test(now));
}

test('new words bring along only the rules that this moment needs', () => {
  const hollow = { hollow: { t: 2, open: ['+Z'] } };
  const shut = block('body', hollow);
  assert.deepEqual(rulesFor({}), [], 'nothing there yet');
  assert.deepEqual(rulesFor({ features: [shut], pictures: [PHOTO] }), []);

  assert.deepEqual(rulesFor({ says: ['it is round', 'and flat'] }), ['several']);
  assert.deepEqual(rulesFor({ unfinished: ['the circles on the'] }), ['several'], 'what waits for its end is one more');
  assert.deepEqual(rulesFor({ pictures: [MODEL] }), ['model']);
  assert.deepEqual(rulesFor({ pictures: [PHOTO, MOVEMENT] }), ['movement']);

  assert.deepEqual(rulesFor({ features: [block('body')], pictures: [PHOTO] }), ['opened']);
  assert.deepEqual(rulesFor({ features: [{ id: 'ball', type: 'sphere', at: [0, 0, 0], d: 9 }], pictures: [PHOTO] }), ['opened']);
  assert.deepEqual(rulesFor({ features: [block('body')] }), [], 'no picture, and no word of an inside');
  assert.deepEqual(rulesFor({ features: [block('body')], pictures: [MODEL] }), ['model'], 'the model cannot show that it is wrong');
  for (const text of ['there is a spring inside', 'it is Hollow', 'the top is open', 'it is empty']) {
    assert.deepEqual(rulesFor({ features: [block('body')], says: [text] }), ['opened'], text);
    assert.deepEqual(rulesFor({ features: [shut], says: [text] }), [], text);
  }
  assert.deepEqual(rulesFor({ features: [block('body', { off: true })], pictures: [PHOTO] }), [], 'hidden');

  assert.deepEqual(rulesFor({ features: [shut, block('slot', { op: 'cut' })] }), ['misfit']);
  assert.deepEqual(rulesFor({ features: [shut, block('slot', { op: 'cut', off: true })] }), []);
  assert.deepEqual(rulesFor({ features: [shut, block('lid', { ...hollow, group: 'lid' })] }), [], 'the later step is another piece');
  assert.deepEqual(rulesFor({ features: [block('body'), { id: 'walls', type: 'shell', t: 2, open: ['+Z'] }], pictures: [PHOTO] }), ['misfit'], 'a shell makes it hollow');

  const lid = block('lid', { ...hollow, group: 'lid' });
  assert.deepEqual(rulesFor({ features: [shut, lid], pictures: [PHOTO] }), ['posed'], 'two groups');
  assert.deepEqual(rulesFor({ features: [lid], joints: [{ id: 'hinge', group: 'lid', axis: '-X', at: [0, 0, 0], min: 0, max: 90, now: 0 }], pictures: [PHOTO] }), ['posed'], 'a joint');
  assert.deepEqual(rulesFor({ features: [shut, lid], pictures: [MODEL] }), ['model'], 'no photo to see it in');
});

test('new words about something made from words alone bring along only what it needs', () => {
  assert.deepEqual(rulesFor({ features: [block('body')], real: false }), []);
  assert.deepEqual(rulesFor({ features: [block('body'), block('slot', { op: 'cut' })], pictures: [MODEL], real: false }), ['model', 'misfit']);
});

const SIDE_RULES = {
  opened: RULES.opened,
  misfit: RULES.misfit,
  held: /held at another angle than its joint/,
  apart: /two pieces of one group apart/,
  model: /the MODEL picture, side by side/,
  sides: /\{"empty"\} line\. For every photo .* \{"seen"\} line/,
};

/** The names of the rules that go along when they show the part, or ask for a comparison. */
function sideRulesFor(task, { features = [], joints = [], pictures = [PHOTO] }) {
  const now = buildPrompt({ part: { ...emptyPart(), features, joints }, task, pictures }).split('---- NOW ----')[1].split('\n\n')[1];
  assert.doesNotMatch(now, /undefined|false[^,]|  /);
  return Object.keys(SIDE_RULES).filter((r) => SIDE_RULES[r].test(now));
}

test('a new side and a comparison bring along only the rules that this moment needs', () => {
  const hollow = { hollow: { t: 2, open: ['+Z'] } };
  const shut = block('body', hollow);
  const lid = block('lid', { ...hollow, group: 'lid' });
  const hinge = { id: 'hinge', group: 'lid', axis: '-X', at: [0, 0, 0], min: 0, max: 90, now: 0 };
  const spring = { id: 'coil', type: 'spring', at: [0, 0, 0], d: 8, wire: 1, h: 20, turns: 6 };
  for (const task of ['look', 'check']) {
    const rules = (input) => sideRulesFor(task, input);
    assert.deepEqual(rules({}), ['sides'], task);
    assert.deepEqual(rules({ features: [block('plate')] }), ['opened', 'sides'], 'one solid plate');
    assert.deepEqual(rules({ features: [block('plate')], pictures: [MODEL] }), task === 'check' ? ['model'] : [], 'no photo');
    assert.deepEqual(rules({ features: [shut, block('slot', { op: 'cut' })] }), ['misfit', 'sides']);
    assert.deepEqual(rules({ features: [lid], joints: [hinge] }), ['held', 'apart', 'sides'], 'a joint');
    assert.deepEqual(rules({ features: [shut, lid] }), ['held', 'apart', 'sides'], 'two groups');
    assert.deepEqual(rules({ features: [shut], pictures: [PHOTO, MOVEMENT] }), ['held', 'apart', 'sides'], 'a movement');
    assert.deepEqual(rules({ features: [shut, block('knob', hollow)] }), ['misfit', 'apart', 'sides'], 'two bodies in one group');
    assert.deepEqual(rules({ features: [shut, spring] }), ['misfit', 'apart', 'sides'], 'a spring is a piece, too');
    assert.deepEqual(rules({ features: [shut, block('knob', { ...hollow, off: true })] }), ['sides'], 'hidden');
  }
});

test('a comparison without a MODEL picture goes by the steps and sizes', () => {
  const now = buildPrompt({ part: emptyPart(), task: 'check', pictures: [PHOTO] }).split('---- NOW ----')[1];
  assert.match(now, /Compare the pictures with the steps and sizes of the model, one feature at a time/);
  assert.doesNotMatch(now, /MODEL picture/);
});

test('work on a sketch keeps the rules on hollow bodies and joints', () => {
  assert.deepEqual(sideRulesFor('fill', { features: [block('body')] }), ['apart', 'sides']);
  assert.deepEqual(sideRulesFor('fill', { features: [block('body')], pictures: [] }), []);
  for (const pictures of [[], [PHOTO]]) {
    const now = buildPrompt({ part: emptyPart(), task: 'fill', pictures }).split('---- NOW ----')[1];
    assert.match(now, /every body whether it is a shell.*adding a \{"joint"\} line for each piece that moves/);
  }
});

const quickAsk = (input = {}) => {
  const part = emptyPart();
  applyLine(part, { rename: 'Door stop' });
  applyLine(part, { param: 'stop_w', value: 40, unit: 'mm', source: 'said', label: 'Width' });
  applyLine(part, { feature: { id: 'wedge', type: 'extrude', depth: 12, shape: { kind: 'rect', w: 'stop_w', h: 90 } } });
  applyLine(part, { note: 'The underside is ribbed.' });
  const talk = [
    ...['one', 'two', 'three', 'four', 'five'].map((word) => ({ who: 'person', text: `sentence ${word}` })),
    { who: 'claude', text: 'Made the wedge.' },
    { who: 'person', text: 'it has a hole at the thick end', fresh: true },
  ];
  const report = { box: [[-20, -45, 0], [20, 45, 12]], volume: 43200, problems: [{ level: 'warning', id: 'wedge', text: 'a long report' }] };
  return buildPrompt({ part, talk, report, task: 'quick', standIn: 'new_7', ...input });
};

test('a quick request is short and holds only what a stand-in or a new size needs', () => {
  assert.ok(QUICK_GUIDE.length < 7000, `${QUICK_GUIDE.length} letters`);
  for (const real of [true, false]) {
    const prompt = quickAsk({ real });
    assert.ok(prompt.startsWith(QUICK_GUIDE));
    assert.ok(prompt.length < 8100, `${prompt.length} letters`);
    assert.ok(!prompt.includes(GUIDE.slice(0, 80)));
    assert.match(prompt, /stop_w = 40 mm \(said\) "Width"/);
    assert.match(prompt, /"id":"wedge"/);
    assert.match(prompt, /from \[-20,-45,0\] to \[20,45,12\]/);
    assert.match(prompt, /sentence two\nsentence three\nsentence four\nsentence five\n\nNEW words, .*:\nit has a hole at the thick end\n/);
    assert.match(prompt, /new step is "new_7", and of a second and third "new_7_2" and "new_7_3"\. Use no other new id/);
    assert.doesNotMatch(prompt, /sentence one|Made the wedge|ribbed|a long report|Still solid|USUALLY MADE|PICTURES/);
  }
  assert.match(quickAsk({ units: 'in' }), /A bare number is in inches/);
});

test('the full answer to words is told the id of their stand-in, and nothing else is', () => {
  const told = /may already be in the model, with the id "new_7"\. Use that id for the main new step/;
  assert.match(quickAsk({ task: 'words' }), told);
  assert.match(quickAsk({ task: 'words', real: false }), told);
  assert.match(quickAsk({ task: 'words', standIn: ['new_7'] }), told);
  assert.match(quickAsk({ task: 'words', standIn: ['new_7', 'new_8'] }), /may already be in the model, with the ids "new_7", "new_8", each for other words.* each of its further steps, which have "_2" or "_3" after that id/);
  assert.doesNotMatch(quickAsk({ task: 'words', standIn: [] }), /stand-in with|quick stand-in/);
  for (const other of [{ task: 'words', standIn: undefined }, { task: 'repair' }, { task: 'look' }]) assert.doesNotMatch(quickAsk(other), /stand-in with|quick stand-in/);
});

test('a quick request leaves remarks about the app, chat and broken-off words alone', () => {
  const none = QUICK_GUIDE.split('\n').find((l) => l.startsWith('1. '));
  assert.match(none, /about the app, the camera, the screen, the recording or the light .*chat, praise or cut off .*Send one \{"say"\} line and nothing else/);
});

test('a quick request adds nothing to a design that is turned down, and says what is being redesigned', () => {
  const rule = QUICK_GUIDE.split('\n').find((l) => l.startsWith('2. '));
  assert.match(rule, /turn down the whole design .*another kind of thing .*also when they say what the new one should have\. Send no change and no stand-in, only one \{"say"\} line on what is being redesigned, with what they asked for/);
  assert.match(rule, /Calling one piece wrong, or naming something to add, is not this\./);
});

test('a quick request adds what is named and missing, and never announces that something is removed', () => {
  const rule = (n) => QUICK_GUIDE.split('\n').find((l) => l.startsWith(`${n}. `));
  assert.match(rule(6), /not in the model yet, also in passing .*or in words that seem to take it away .*misheard.*Add a stand-in/);
  assert.match(rule(7), /take away something that is in the model\. .*misheard.*change nothing and never say that it is or will be removed\. .*looking at it/);
  assert.doesNotMatch(rule(9), /tak(e|ing)|remov/);
});

test('a quick request hollows the body that is said to be hollow or open, in the form that can be built', async () => {
  const rule = QUICK_GUIDE.split('\n').find((l) => l.startsWith('5. '));
  assert.match(rule, /hollow, empty inside or open on a side .*own step again, with its id and everything else it had, .*wall size from the list .*Never cut an inside out/);
  assert.match(rule, /Opening, closing or lifting a lid is a movement and makes nothing hollow: that is 4\./);
  assert.match(QUICK_GUIDE, /\n9\. Anything else: /);
  const { hollow } = JSON.parse(`{${rule.match(/"hollow":\{.*?\}/)[0]}}`);
  const part = emptyPart();
  const lid = { id: 'lid', type: 'extrude', depth: 20, shape: { kind: 'rect', w: 60, h: 40 } };
  const kernel = await loadKernel();
  for (const [sent, volume] of [[lid, 48000], [{ ...lid, hollow }, 48000 - 56 * 36 * 18], [{ ...lid, hollow: { ...hollow, open: [] } }, 48000 - 56 * 36 * 16]]) {
    applyLine(part, { feature: sent });
    const built = kernel.build(part);
    assert.deepEqual(built.problems, []);
    assert.ok(Math.abs(built.volume - volume) < 1, `${built.volume}`);
  }
});

test('a quick request may move and limit the joints that are there, and lists them', () => {
  const rule = QUICK_GUIDE.split('\n').find((l) => l.startsWith('4. '));
  assert.match(rule, /how far a piece under Joints goes .*new end\. .*opened, moved or closed now .*new "now", halfway if they give no amount/);
  assert.match(QUICK_GUIDE, /\{"joint":\{"id":"\.\.\.","max":80,"now":40\}\} .*Send only those of the three that change/);
  assert.doesNotMatch(quickAsk(), /Joints, "now" being/);
  const part = emptyPart();
  applyLine(part, { feature: { id: 'tray', type: 'extrude', group: 'tray', depth: 5, shape: { kind: 'rect', w: 40, h: 30 } } });
  applyLine(part, { joint: { id: 'tray_slide', type: 'slide', group: 'tray', axis: '-Y', min: 0, max: 35, now: 10 } });
  assert.match(quickAsk({ part }), /Joints, "now" being [^\n]*:\n\{"id":"tray_slide",.*"min":0,"max":35,"now":10\}/);
});

test('a quick request may give a joint to a piece that has none, only when it is a group of its own', () => {
  const rule = QUICK_GUIDE.split('\n').find((l) => l.startsWith('4. '));
  assert.match(rule, /no joint there but its steps have a "group" of their own, send a new joint .*When they have none, this is 9/);
  const lines = QUICK_GUIDE.split('\n').filter((l) => l.startsWith('{"joint":{"') && !l.includes('"id"')).map((l) => JSON.parse(l.split('  ')[0]));
  assert.deepEqual(lines.map(({ joint }) => joint.type ?? 'hinge'), ['hinge', 'slide']);
  for (const line of lines) {
    const part = emptyPart();
    applyLine(part, { feature: { id: 'piece', type: 'extrude', group: line.joint.group, depth: 5, shape: { kind: 'rect', w: 40, h: 30 } } });
    assert.ok(firstJointLine(line, part, 'new_7_piece'), JSON.stringify(line));
  }
});

test('the full request for words hears of a joint that a quick answer guessed', () => {
  const told = /The joint "new_7_lid" is a quick guess .*Send the right joint for that group whole, under any id/;
  assert.match(quickAsk({ task: 'words', standInJoints: ['new_7_lid'] }), told);
  for (const other of [{ task: 'words' }, { task: 'repair', standInJoints: ['new_7_lid'] }]) assert.doesNotMatch(quickAsk(other), /quick guess at how a piece moves/);
});

test('a quick request changes a step they describe differently, but not a size they gave or a step they only point at', () => {
  const rule = QUICK_GUIDE.split('\n').find((l) => l.startsWith('8. '));
  assert.match(rule, /how something in the model really is: .*rounder.*deeper.*further forward\. Send its own step again, with its id and all else it had, .*about a quarter/);
  assert.match(rule, /marked guess may change instead, with "source":"guess"\. When it is marked said, ruler, tap or typed, or they only point at it or call it wrong but not how, go to 9\./);
  assert.match(QUICK_GUIDE, /\n9\. Anything else: send one \{"say"\} line/);
});

test('a quick request says how to place a cut so that it can be seen', () => {
  const cut = QUICK_GUIDE.split('\n').find((l) => l.startsWith('"op":"cut"'));
  assert.match(cut, /grooves, slots, pockets and openings\. .*outer face that no other step covers, .*axis point into the part, .*big enough to see/);
});

test('a quick request writes a name with real letters, raised or engraved', () => {
  const text = QUICK_GUIDE.split('\n').find((l) => l.includes('"kind":"text"'));
  assert.match(text, /never a plain block\. "text" is just what they said/);
  assert.match(text, /engrave, carve, etch or cut in, .*"op":"cut" .*axis turned to point into the part .*"depth":0\.5/);
  assert.match(text, /whole text fits on that face/);
  assert.match(text, /in the model already .*send its own step again with that change/);
});

test('the steps shown to a quick request can be built', async () => {
  const part = emptyPart();
  const steps = QUICK_GUIDE.split('\n').filter((l) => l.startsWith('{"id","type"')).map((l) => l.split('  ')[0]);
  assert.equal(steps.length, 4);
  steps.forEach((step, i) => {
    const feature = JSON.parse(step.replace('"id"', `"id":"s${i}"`).replaceAll('[x,y,z]', ['[0,0,0]', '[0,0,0]', '[0,0,20]', '[0,0,5]'][i]));
    assert.equal(applyLine(part, { feature }).kind, 'feature');
  });
  assert.deepEqual((await loadKernel()).build(part).problems, []);
});

test('Claude is told which step was clicked on just before the words that point at it', () => {
  const part = { ...emptyPart(), params: { rib_h: { value: 8, unit: 'mm', label: 'Rib height', source: 'said' } }, features: [{ id: 'r1', label: 'Rib', type: 'extrude', depth: 'rib_h' }] };
  const made = (words, task) => buildPrompt({ part, task, talk: [{ who: 'person', text: 'make this thicker', ...words }] });
  const line = 'The person has just clicked on the step "r1" ("Rib") in the model, with the sizes rib_h = 8 mm "Rib height". That step is what they point at in "make this thicker".';
  for (const task of ['words', 'quick']) {
    const without = made({ fresh: true }, task);
    assert.ok(made({ fresh: true, clicked: 'r1' }, task).includes(`make this thicker\n\n${line}\n`), task);
    assert.equal(made({ fresh: true, clicked: 'r1' }, task).replace(`${line}\n\n`, ''), without, task);
    assert.equal(made({ fresh: true, clicked: 'gone' }, task), without, 'the step is no longer there');
    assert.ok(!made({ clicked: 'r1' }, task).includes('clicked'), 'answered already');
  }
});

test('Claude is told what else a new sentence may have been, and nothing when there is no doubt', () => {
  const made = (task, first = {}) => buildPrompt({ part: emptyPart(), task, talk: [{ who: 'person', text: 'add a whole', fresh: true, ...first }, { who: 'person', text: 'and make it round', fresh: true }] });
  const line = 'may also have been: "add a hole" / "at a hole"';
  for (const task of ['words', 'talk', 'quick']) {
    const others = ['add a hole', 'at a hole'];
    const without = made(task);
    const unsure = made(task, { others });
    assert.ok(unsure.includes(`add a whole\n${line}\nand make it round\n`), task);
    const note = unsure.split('\n').find((l) => /go by the version that fits the part and what was said before/.test(l));
    assert.equal(unsure.replace(`${line}\n`, '').replace(`\n${note}`, ''), without, task);
    assert.doesNotMatch(without, /also have been/, task);
    assert.equal(made(task, { others: [] }), without, task);
    assert.doesNotMatch(made(task, { others, fresh: false }), /also have been/, 'answered already');
  }
});

test('Claude gets the notes on every mechanism they ask for, each under its own heading', () => {
  const headings = (name, text, task = 'fill') =>
    [...buildPrompt({ part: { ...emptyPart(), name }, talk: [{ who: 'you', text }], task }).matchAll(/^-- (.+) --$/gm)].map(([, heading]) => heading);
  const { name: unnamed } = emptyPart();
  assert.deepEqual(headings(unnamed, 'a robot arm with a gripper'), ['Robot arm', 'Gripper']);
  assert.deepEqual(headings('robot arm', 'add a gripper to the end'), ['Robot arm', 'Gripper']);
  assert.deepEqual(headings('camera mount', 'use a crank and piston'), ['Crank and piston']);
  assert.deepEqual(headings('drill', 'this is the latch'), []);
  assert.equal(headings(unnamed, 'a hinge, a padlock, a gripper and a hole punch').length, 3);
  for (const task of ['rough', 'repair']) assert.deepEqual(headings('robot arm', 'add a gripper to the end', task), [], task);
});
