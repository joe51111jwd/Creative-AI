// Whether a finished machine works when it is moved, calculated from the part alone, with no true part to compare it with.
//   node scripts/machine-check.mjs <project.json of a recording, or a part> [--wants wants.json] [--json]
// Prints a table, or the same as JSON with --json. Ends with 1 when the machine fails and 2 when it could not be checked.
// The wants are a list of what the machine was asked to do, in words that fit any design of it:
//   [{ "joints": 5 }, { "ratio": 3 }, { "stroke": 40 }, { "swing": 80 }]
//   joints  at least so many joints that can move
//   ratio   two joints turn at this ratio to each other all the way, either way round, within 2 percent
//   stroke  a slide goes this far, in mm, within 5 percent, when another joint is driven
//   swing   a hinge goes back and forth over this many degrees, within 5 percent, when another joint is driven; one that
//           keeps turning the same way, such as a gear or a wheel, does not count
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { beltProblems } from '../src/belt-check.js';
import { camProblems } from '../src/cam-check.js';
import { finish } from '../src/kernel.js';
import { carrierProblems, chainOf, drive, linkageProblems, mechanismOf, SLACK } from '../src/linkage.js';
import { isBody, isBought, isFixed, leadersOf, movedBy, scopeOf, workingJoints } from '../src/model.js';
import { meshingProblems } from '../src/meshing.js';
import { driversIn, restOf } from '../src/motion.js';
import { rackProblems } from '../src/rack-check.js';
import { ringProblems } from '../src/ring-check.js';
import { screwProblems } from '../src/screw-check.js';
import { shaftProblems, shaftsOf } from '../src/shaft-check.js';
import { wormProblems } from '../src/worm.js';
import { loadKernel } from '../test/load-kernel.js';
import { readPart } from './build-time.mjs';

const FINE = 4; // degrees between two places on the way of a hinge, so that the far end of a crank's stroke is not missed
const [FEWEST, MOST] = [90, 5000]; // places on one way, and at most as many again for the tables of cams and escapements
const PARTS = 8; // steps between the two nearest pairs of a table that is led through gears
const STILL = 1e-3; // mm or degrees: less than this is no movement
const CLEAR = 0.1; // degrees between two places from which a ratio can be told
const WITHIN = { ratio: 0.02, stroke: 0.05, swing: 0.05 };

let engine; // one for all machines, as it keeps the steps that stay the same

const hinged = (j) => j.type !== 'slide';
const show = (v) => String(+v.toFixed(2) || 0);
const size = (j, v) => `${show(v)} ${hinged(j) ? 'degrees' : 'mm'}`;
const line = (check, passed, reason, joint) => ({ check, ...(joint && { joint }), passed, reason });
const allOf = (check, wrong, right) => line(check, wrong.length === 0, wrong.map((p) => (p.id ? `${p.id}: ${p.text}` : p.text)).join('; ') || right);

// How far each joint goes for each unit of the joint `id`, where ties with a fixed ratio join them: a map by id.
function ratesOf(ties, id) {
  const rates = new Map([[id, 1]]);
  const add = (joint, rate) => rates.has(joint) || !rate || rates.set(joint, rate);
  const fixed = ties.filter((t) => t.joints && !t.follows);
  for (const [from, rate] of rates) { // also goes over those that are added on the way
    for (const tie of fixed) {
      const [moved, leaders, ratios] = [movedBy(tie), leadersOf(tie), tie.ratios ?? [tie.ratio]];
      if (leaders.includes(from)) add(moved, rate * ratios[leaders.indexOf(from)]);
      else if (moved === from && leaders.length === 1 && ratios[0]) add(leaders[0], rate / ratios[0]);
    }
  }
  return rates;
}

// The places between `from` and `end` of the joint `id` where the tables that it leads change: each pair and halfway to the
// next in every repeat, or small even steps where it leads the table through gears. When there are too many, those nearest to
// `from` are kept, close together, as steps that are too wide would miss the same part of every repeat.
function placesOfTables({ ties }, id, from, end) {
  const far = Math.abs(end - from);
  const way = Math.sign(end - from);
  const rates = ratesOf(ties, id);
  const places = ties.filter((t) => t.follows && rates.has(leadersOf(t)[0])).flatMap((tie) => {
    const table = tie.follows;
    const [leader] = leadersOf(tie);
    if (leader !== id) {
      const nearest = Math.min(...table.slice(1).map(([at], i) => at - table[i][0]));
      const step = nearest / PARTS / Math.abs(rates.get(leader));
      return Array.from({ length: Math.min(Math.floor(far / step), MOST) }, (_, k) => from + way * step * (k + 1));
    }
    const first = table[0][0];
    const wide = table.at(-1)[0] - first;
    const round = Math.floor((from - first) / wide);
    const stops = table.slice(1).flatMap(([at], i) => [(table[i][0] + at) / 2, at]);
    const repeats = Math.ceil(Math.min(far / wide, MOST / stops.length)) + 1;
    return Array.from({ length: repeats }, (_, k) => stops.map((at) => at + (round + way * k) * wide)).flat();
  });
  const off = (at) => (at - from) * way;
  return places.filter((at) => off(at) > 0 && off(at) < far).sort((a, b) => off(a) - off(b)).slice(0, MOST);
}

// Drives a joint from `start` to both its ends. Gives every place on each way, as the values of all joints, those of them
// that are `even` steps apart, and what stopped it.
function travel(mechanism, start, { id, min, max, type }) {
  // A limit of the others is often rounded, and must not stop this one a hair before its end.
  const loose = { ...mechanism, joints: mechanism.joints.map((j) => (j.id === id ? j : { ...j, min: j.min - SLACK, max: j.max + SLACK })) };
  return [min, max].map((end) => {
    const from = start[id];
    const far = end - from;
    const count = type === 'slide' ? FEWEST : Math.min(Math.max(Math.ceil(Math.abs(far) / FINE), FEWEST), MOST);
    const stops = [
      ...Array.from({ length: count }, (_, k) => ({ at: k + 1 === count ? end : from + (far * (k + 1)) / count, isEven: true })),
      ...placesOfTables(mechanism, id, from, end).map((at) => ({ at })),
    ].sort((a, b) => Math.abs(a.at - from) - Math.abs(b.at - from));
    const places = [start];
    const even = [start];
    for (const { at, isEven } of stops) {
      const { values, stuck } = drive(loose, places.at(-1), id, at);
      places.push(values);
      if (isEven || stuck) even.push(values);
      if (stuck) return { end, places, even, stuck };
    }
    return { end, places, even, stuck: null };
  });
}

// How the joints of a part move: `joints` are those with something to move, `drivers` the ids of those a hand or motor
// would move, and `trips` where each joint gets, by id.
function movementOf(part) {
  const mechanism = mechanismOf(part);
  const shown = workingJoints(part).map((j) => j.group);
  const carrying = new Set(shown.flatMap((group) => chainOf(mechanism.joints, group)));
  const start = restOf(mechanism);
  const trips = new Map(mechanism.joints.map((j) => [j.id, travel(mechanism, start, j)]));
  return { joints: mechanism.joints.filter((j) => carrying.has(j) && j.max > j.min), drivers: driversIn(mechanism, shown).map((j) => j.id), trips };
}

function rangeOf(ways, id) {
  const all = ways.flatMap(({ places }) => places.map((values) => values[id]));
  return [all.reduce((a, b) => Math.min(a, b)), all.reduce((a, b) => Math.max(a, b))];
}

const goes = ([low, high]) => high - low > STILL;

// The joint that is driven when this one moves: itself, or the one that takes it along. Undefined when nothing does.
const leaderOf = ({ drivers, trips }, id) => (drivers.includes(id) ? id : drivers.find((driver) => goes(rangeOf(trips.get(driver), id))));

// Only a joint that is driven has to get to its limits: those of one that is taken along just leave it room.
function reachLine(movement, { id }) {
  const check = 'reaches both its ends';
  const j = movement.joints.find((x) => x.id === id);
  if (!j) return line(check, false, 'it has nothing to move, or no way to go', id);
  const leader = leaderOf(movement, id);
  if (!leader) return line(check, false, 'no joint that is driven takes it along', id);
  if (leader !== id) {
    const [low, high] = rangeOf(movement.trips.get(leader), id);
    return line(check, true, `is taken along by ${leader}, from ${show(low)} to ${size(j, high)}`, id);
  }
  const stops = movement.trips.get(id).filter((way) => way.stuck).map(({ end, places, stuck }) => (
    `stops at ${size(j, places.at(-1)[id])} on its way to ${show(end)}, ${stuck === id ? 'where the pieces lock' : `because ${stuck} is at its end`}`));
  return line(check, !stops.length, stops.join('; ') || `goes from ${show(j.min)} to ${size(j, j.max)}`, id);
}

function hitLine(movement, { id }, hits) {
  const check = 'hits nothing on its way';
  const leader = leaderOf(movement, id);
  if (!leader) return line(check, false, 'it could not be moved', id);
  const hit = hits.find((p) => p.id === leader);
  const along = leader === id ? '' : `moves with ${leader}: `;
  return line(check, !hit, `${along}${hit?.text ?? 'nothing in the way'}`, id);
}

// Passes too where it can't be told, as when a step is hidden: only a hinge that the build report warns of fails.
function heldLine({ id }, problems) {
  const loose = problems.find((p) => p.kind === 'unheld' && p.joint === id);
  return line('is held on its pivot', !loose, loose?.text ?? 'nothing shows that it would come off', id);
}

// Every two joints that turn at one ratio all the way: [{ ids, ratio }], with the ratio as 1 or more.
function ratiosOf({ joints, trips }) {
  const hinges = joints.filter(hinged);
  return hinges.flatMap((a) => hinges.filter((b) => b !== a).flatMap((b) => {
    // The places of a table can be too close together to tell a ratio from, so the even ones are looked at by themselves, too.
    const each = trips.get(a.id).flatMap(({ places, even }) => [places, even]).flatMap((list) => list.slice(1).flatMap((now, i) => {
      const [by, its] = [a, b].map(({ id }) => Math.abs(now[id] - list[i][id]));
      return by > CLEAR ? [its / by] : [];
    }));
    if (!each.length) return [];
    const [low, high] = [Math.min(...each), Math.max(...each)];
    if (low < 1e-6 || high > low * (1 + WITHIN.ratio)) return [];
    const ratio = (low + high) / 2;
    return [{ ids: [a.id, b.id], ratio: Math.max(ratio, 1 / ratio) }];
  }));
}

// How far each slide goes when another joint is driven: [{ id, by, far }].
const strokesOf = ({ joints, trips }) => joints.filter((j) => !hinged(j)).flatMap(({ id }) => joints.filter((j) => j.id !== id).flatMap((by) => {
  const range = rangeOf(trips.get(by.id), id);
  return goes(range) ? [{ id, by: by.id, far: range[1] - range[0] }] : [];
}));

// Whether a joint goes both up and down on its way from one end of a trip to the other. The two ways of a trip both begin
// at its start, so the first is taken backwards.
function turnsBack([down, up], id) {
  const values = [...down.places.toReversed(), ...up.places.slice(1)].map((place) => place[id]);
  let [low, high] = [values[0], values[0]];
  let [rises, falls] = [false, false];
  for (const v of values) {
    [low, high] = [Math.min(low, v), Math.max(high, v)];
    rises ||= goes([low, v]);
    falls ||= goes([v, high]);
  }
  return rises && falls;
}

// How far each hinge swings back and forth when another joint is driven: [{ id, by, far }]. One that gets a whole turn round
// goes round, also when it is unsteady and turns back a little on its way, as a rod does on its crank.
const swingsOf = ({ joints, trips }) => joints.filter(hinged).flatMap(({ id }) => joints.filter((j) => j.id !== id).flatMap((by) => {
  const [low, high] = rangeOf(trips.get(by.id), id);
  return high - low < 360 - STILL && turnsBack(trips.get(by.id), id) ? [{ id, by: by.id, far: high - low }] : [];
}));

const listed = (texts, none) => [...new Set(texts)].join(', ') || none;

const WANTS = {
  joints({ joints }, least) {
    return [joints.length >= least, `${joints.length} can move`];
  },
  ratio(movement, wanted) {
    const goal = Math.max(wanted, 1 / wanted);
    const all = ratiosOf(movement);
    const right = all.filter(({ ratio }) => Math.abs(ratio - goal) <= goal * WITHIN.ratio);
    return [right.length > 0, listed((right.length ? right : all).map(({ ids, ratio }) => `${ids.toSorted().join(' and ')} turn at ${show(ratio)}`), 'no two joints turn at a fixed ratio')];
  },
  stroke(movement, wanted) {
    const all = strokesOf(movement);
    const right = all.filter(({ far }) => Math.abs(far - wanted) <= wanted * WITHIN.stroke);
    return [right.length > 0, listed((right.length ? right : all).map(({ id, by, far }) => `${id} goes ${show(far)} mm with ${by}`), 'no slide goes along with another joint')];
  },
  swing(movement, wanted) {
    const all = swingsOf(movement);
    const right = all.filter(({ far }) => Math.abs(far - wanted) <= wanted * WITHIN.swing);
    return [right.length > 0, listed((right.length ? right : all).map(({ id, by, far }) => `${id} swings ${show(far)} degrees with ${by}`), 'no hinge swings back and forth with another joint')];
  },
};

// A mistake in the wants says nothing about the machine, so it is not counted as a failure of that.
function readWants(wants) {
  if (!Array.isArray(wants)) throw new Error('The wants must be a list, such as [{"joints": 5}]');
  return wants.flatMap((want) => {
    const entries = Object.entries(want ?? {});
    if (!entries.length || entries.some(([kind, value]) => !Object.hasOwn(WANTS, kind) || !(Number.isFinite(value) && value > 0))) {
      throw new Error(`${JSON.stringify(want)} is not a want: give ${Object.keys(WANTS).join(', ')} with a number above 0`);
    }
    return entries;
  });
}

/**
 * Checks a part, as JSON, or a recording's project.json that holds one: { name, passed, lines }, with each line as
 * { check, joint, passed, reason }. A line without `joint` is about the whole machine.
 */
export async function machineCheck(project, wants = []) {
  const part = project.part ?? project;
  const asked = readWants(wants);
  engine ??= loadKernel();
  const kernel = await engine;
  const { problems, empty } = kernel.build(part);
  const joints = part.joints ?? [];

  let movement;
  let fault; // why no joint can be moved
  try {
    movement = movementOf(part);
  } catch (err) {
    fault = linkageProblems(part)[0]?.text ?? err.message;
  }
  let hits = problems.filter((p) => p.meets);
  let unseen; // why the ways could not be looked at
  try {
    hits = [...hits, ...finish(kernel.touch())];
  } catch (err) {
    unseen = `the way could not be looked at: ${err.message}`;
  }

  const steps = part.features.filter((f) => !f.off);
  const errors = problems.filter((p) => p.level === 'error');
  const ofJoint = (p) => joints.some((j) => j.id === p.id) && !steps.some((f) => f.id === p.id);
  const broken = errors.filter((p) => !ofJoint(p));
  const hasMotor = () => steps.some((f) => isBought(f) && shaftsOf(f, scopeOf(part)).some((s) => !s.rod));
  const lines = [
    allOf('every step is built', empty && !broken.length ? [{ text: 'there is nothing to see of it' }] : broken, `${steps.length} steps`),
    allOf('every group is in one piece', problems.filter((p) => p.kind === 'loose'), 'nothing is loose'),
    allOf('nothing floats in the air', problems.filter((p) => p.kind === 'floating'), 'everything is held'),
    allOf('moving pieces have room', problems.filter((p) => p.kind === 'tight'), 'nothing is too tight to move'),
    allOf('no groups run through each other', problems.filter((p) => p.kind === 'overlap' || p.through), 'as modelled'),
    ...(part.ties?.some((t) => t.joints) ? [
      allOf('gears that are tied fit each other', [...meshingProblems(part), ...wormProblems(part)], 'no gears that miss each other or turn at a wrong ratio'),
      allOf('belts turn their pulleys at the right ratio', beltProblems(part), 'no pulleys that turn at a wrong ratio or are left behind'),
      allOf('racks fit their gears', rackProblems(part), 'no racks that miss their gear, move at a wrong ratio or are too short for their way'),
      allOf('ring gears fit the gears inside', ringProblems(part), 'no gears that miss the teeth of their ring or turn at a wrong ratio'),
    ] : []),
    ...(part.ties?.some((t) => t.joints) || joints.some((j) => j.rise !== undefined) ? [
      allOf('screws move as their thread does', screwProblems(part), 'no screws that move at another pitch than their thread or run out of their nut'),
    ] : []),
    ...(steps.some((f) => f.type === 'cam') ? [allOf('followers rest on their cams', camProblems(part), 'no followers that miss their cam')] : []),
    ...(steps.some((f) => f.type === 'gear' && isBody(f) && f.bore) && hasMotor() ? [
      allOf('gears fit the shaft of their motor', shaftProblems(part), 'no gears that spin loose on a shaft or do not go on'),
    ] : []),
    ...(joints.length ? [allOf('every joint is carried by a piece that exists', carrierProblems(part), 'no joint is on a piece that is missing')] : []),
    ...(joints.some((j) => !isFixed(j)) ? [] : [line('it moves', false, 'it has no joints that move')]),
    ...joints.flatMap((j) => {
      const wrong = errors.find((p) => ofJoint(p) && p.id === j.id)?.text ?? fault;
      if (isFixed(j) && !wrong) return []; // it only goes along
      return [
        wrong ? line('reaches both its ends', false, wrong, j.id) : reachLine(movement, j),
        wrong ?? unseen ? line('hits nothing on its way', false, wrong ?? unseen, j.id) : hitLine(movement, j, hits),
        ...(hinged(j) && !isFixed(j) ? [heldLine(j, problems)] : []),
      ];
    }),
    ...asked.map(([kind, value]) => line(`wanted: ${kind} ${value}`, ...(movement ? WANTS[kind](movement, value) : [false, fault]))),
  ];
  return { name: part.name ?? '', passed: lines.every((l) => l.passed), lines };
}

/** The result as a table to read. */
export function describe({ name, passed, lines }) {
  const rows = lines.map((l) => [l.passed ? 'passed' : 'FAILED', l.joint ? `${l.joint} ${l.check}` : l.check, l.reason]);
  const wide = Math.max(...rows.map(([, check]) => check.length));
  return [name || 'Part', ...rows.map(([result, check, reason]) => `${result}  ${check.padEnd(wide)}  ${reason}`), '', passed ? 'passed' : 'FAILED'].join('\n');
}

async function main() {
  const { values: opt, positionals: files } = parseArgs({ allowPositionals: true, options: { wants: { type: 'string' }, json: { type: 'boolean' } } });
  if (files.length !== 1) throw new Error('Give one file: the project.json of a recording, or a part');
  const result = await machineCheck(readPart(files[0]), opt.wants ? JSON.parse(readFileSync(opt.wants, 'utf8')) : []);
  console.log(opt.json ? JSON.stringify(result, null, 2) : describe(result));
  process.exitCode = result.passed ? 0 : 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 2;
  });
}
