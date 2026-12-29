// What the build report says of a gear and the rack tied to it when they do not fit each other.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rackProblems } from '../src/rack-check.js';

const size = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
const RIGHT = (Math.PI * 2 * 20) / 360; // mm per degree for 20 teeth of module 2, which mesh 20 mm from the pitch line

// How a rack is drawn for each axis of the gear, and which way it goes at a plus ratio: teeth up along the second direction, gear above.
const WAYS = { '+X': ['+Y', [0, 0, 1], 1], '+Y': ['+X', [0, 0, 1], -1], '+Z': ['+X', [0, 1, 0], 1] };

// A gear above a rack along the axes of its outline, or below it with the rack turned half round.
function pinion({ axis = '+Z', below = false, apart = 20, ratio, gear, rack, shape, hinge, slide, extra = [], joints = [], reversed = false } = {}) {
  const [along, up, sign] = WAYS[axis];
  const at = up.map((v) => (typeof apart === 'string' ? (v ? apart : 0) : v * apart * (below ? -1 : 1)));
  const right = RIGHT * sign * (below ? -1 : 1);
  return {
    params: { m: size(2), away: size(2, 'cm') },
    features: [
      { id: 'wheel', type: 'gear', group: 'pinion', axis, at, teeth: 20, module: 2, h: 8, bore: 5, ...gear },
      { id: 'bar', type: 'extrude', group: 'rack', axis, at: [0, 0, 0], depth: 8, shape: { kind: 'rack', teeth: 11, module: 2, h: 8, ...(below && { angle: 180 }), ...shape }, ...rack },
      ...extra,
    ],
    joints: [
      { id: 'turn', group: 'pinion', type: 'hinge', axis, at, min: -90, max: 90, now: 0, ...hinge },
      { id: 'push', group: 'rack', type: 'slide', axis: along, min: -30, max: 30, now: 0, ...slide },
      ...joints,
    ],
    ties: [{ id: 'mesh', joints: reversed ? ['push', 'turn'] : ['turn', 'push'], ratio: ratio ?? (reversed ? 1 / right : right) }],
  };
}
const quiet = (part, why) => assert.deepEqual(rackProblems(part), [], why);
function one(part, text, id = 'turn') {
  const problems = rackProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], [id, 'warning']);
  assert.match(problems[0].text, text);
}
const everyWay = Object.keys(WAYS).flatMap((axis) => [false, true].map((below) => ({ axis, below })));

test('a right rack and pinion is quiet along every axis and on either side', () => {
  for (const way of everyWay) {
    quiet(pinion(way), JSON.stringify(way));
    quiet(pinion({ ...way, reversed: true }), `${JSON.stringify(way)} from the slide`);
  }
  quiet(pinion({ apart: 20.15 }), 'within a tenth of a module');
  quiet(pinion({ apart: 'away', ratio: 'pi*m*20/360', gear: { module: 'm' }, shape: { module: 'm' } }), 'sizes by name');
});

test('a wrong size of the ratio tells the right one', () => {
  one(pinion({ ratio: 3 }), /^gear "pinion" and rack "rack" are tied by "mesh" with a ratio of 3 but 20 teeth of module 2 need 0\.3491 mm per degree$/);
  one(pinion({ ratio: RIGHT * 1.02 }), /need 0\.3491 mm/);
  quiet(pinion({ ratio: RIGHT * 1.005 }));
  one(pinion({ reversed: true, ratio: RIGHT }), /need 2\.865 degrees per mm$/, 'push');
});

test('a wrong sign tells the right one along every axis and on either side', () => {
  for (const { axis, below } of everyWay) {
    const right = RIGHT * WAYS[axis][2] * (below ? -1 : 1);
    one(pinion({ axis, below, ratio: -right }), new RegExp(`need ${right < 0 ? '-' : ''}0\\.3491 mm`));
  }
  one(pinion({ hinge: { axis: '-Z' } }), /need -0\.3491/);
  one(pinion({ slide: { axis: '-X' } }), /need -0\.3491/);
  quiet(pinion({ hinge: { axis: '-Z' }, slide: { axis: [-2, 0, 0] } }), 'both the other way round');
});

test('a different module gives one warning, with the one that fits the distance', () => {
  one(pinion({ shape: { module: 3 } }), /have modules 2 and 3 but .* which is 2 for a gear whose axis is 20 mm from/);
  one(pinion({ gear: { module: 1.5 } }), /have modules 1\.5 and 2 but .* which is 2 for/);
});

test('a wrong distance tells the right one', () => {
  for (const way of everyWay) one(pinion({ ...way, apart: 23 }), /^the axis of gear "pinion" is 23 mm from the pitch line of rack "rack" but they mesh at 20 mm$/);
  one(pinion({ apart: 17 }), /is 17 mm .* mesh at 20 mm$/);
  one(pinion({ apart: 60 }), /is 60 mm .* mesh at 20 mm$/);
  one(pinion({ shape: { angle: 180 } }), /^the teeth of rack "rack" point away from gear "pinion": .* pitch line 20 mm from/);
});

test('a rack that is turned or moved in its outline is judged where it stands', () => {
  quiet(pinion({ shape: { c: [6, 5] }, apart: 25, slide: { max: 28 } }));
  one(pinion({ shape: { c: [6, 5] } }), /is 15 mm/);
  const aside = { gear: { at: [-20, 0, 0] }, hinge: { at: [-20, 0, 0] }, slide: { axis: '+Y' } };
  quiet(pinion({ ...aside, shape: { angle: 90 } }));
  quiet(pinion({ ...aside, rack: { rot: { axis: '+Z', deg: 90 } } }));
  one(pinion({ ...aside, shape: { angle: 90 }, ratio: -RIGHT }), /need 0\.3491/);
});

test('a drawn gear and the step "rack" are judged the same way', () => {
  const step = (more) => ({ rack: { type: 'rack', axis: '+X', face: '+Y', at: [0, 0, 4], shape: undefined, depth: undefined, teeth: 18, module: 2, w: 8, back: 6 }, ...more });
  quiet(pinion(step()));
  one(pinion(step({ ratio: -RIGHT })), /need 0\.3491/);
  one(pinion(step({ apart: 22 })), /mesh at 20 mm$/);
  const drawn = { type: 'extrude', depth: 8, shape: { kind: 'gear', teeth: 20, module: 2 } };
  quiet(pinion({ gear: drawn }));
  one(pinion({ gear: drawn, ratio: 3 }), /need 0\.3491/);
});

const HALF = (11 * Math.PI * 2) / 2; // mm from the middle of the rack to the end of its teeth
const FREE = { min: -360, max: 360 };

test('a rack that is moved off its gear tells the end, how far and the teeth it needs', () => {
  quiet(pinion({ hinge: FREE, slide: { min: -HALF, max: HALF } }), 'just long enough');
  one(pinion({ hinge: FREE, slide: { max: HALF + 10 } }), /^gear "pinion" runs 10 mm off the -X end of the teeth of rack "rack" with "push" at 44\.56: the rack needs 13 teeth, which is 81\.68 mm, and its "at" moved by \[-6\.28, 0, 0\]/, 'push');
  one(pinion({ hinge: FREE, slide: { min: -HALF - 10 } }), /runs 10 mm off the \+X end .* at -44\.56: .* 13 teeth.* by \[6\.28, 0, 0\]/, 'push');
  one(pinion({ hinge: FREE, slide: { min: -HALF - 10, max: HALF + 10 } }), /10 mm off the -X end .* at 44\.56 and 10 mm off the \+X end .* at -44\.56: the rack needs 15 teeth, which is 94\.25 mm$/, 'push');
  one(pinion({ hinge: FREE, reversed: true, slide: { axis: '-X', max: HALF + 10 }, ratio: -1 / RIGHT }), /10 mm off the \+X end/, 'push');
  for (const way of everyWay) one(pinion({ ...way, hinge: FREE, slide: { max: HALF + 10 } }), new RegExp(`10 mm off the -${WAYS[way.axis][0][1]} end`), 'push');
});

test('a gear that moves along a rack which stays is told in the same way', () => {
  const rolling = (max, more) => pinion({ hinge: { ...FREE, on: 'cart' }, slide: { group: 'cart', max }, ratio: -RIGHT, ...more });
  quiet(rolling(HALF));
  one(rolling(HALF + 10), /^gear "pinion" runs 10 mm off the \+X end of the teeth of rack "rack" with "push" at 44\.56: .* 13 teeth/, 'push');
  one(rolling(HALF + 10, { rack: { group: undefined } }), /10 mm off the \+X end of the teeth of the rack with/, 'push');
  quiet(rolling(HALF + 10, { hinge: { on: 'cart' } }), 'the gear stops it sooner');
  quiet(rolling(HALF + 10, { apart: 60 }), 'a rack that it does not touch');
});

test('a rack that is long enough but lies aside is told to move by whole teeth', () => {
  const aside = { hinge: FREE, slide: { min: 0, max: HALF + 10 } };
  one(pinion(aside), /10 mm off the -X end .*: the rack is long enough, so move it by \[-12\.57, 0, 0\]$/, 'push');
  quiet(pinion({ ...aside, rack: { at: [-4 * Math.PI, 0, 0] } }), 'once it is moved');
});

test('the teeth and the place that are told are enough, for both kinds of rack', () => {
  const step = { type: 'rack', axis: '+X', face: '+Y', at: [0, 0, 4], shape: undefined, depth: undefined, teeth: 11, module: 2, w: 8, back: 6 };
  for (const teeth of [10, 11]) {
    for (const max of [38, 41, 48]) {
      for (const kind of ['drawn', 'step']) {
        const made = (count, at) => pinion({ hinge: FREE, slide: { max }, ...(kind === 'step' ? { rack: { ...step, teeth: count, at } } : { shape: { teeth: count }, rack: { at } }) });
        const at = [0, 0, kind === 'step' ? 4 : 0];
        const [{ text }] = rackProblems(made(teeth, at));
        const x = Number(text.match(/moved by \[([-\d.]+)/)?.[1] ?? 0);
        quiet(made(Number(text.match(/needs (\d+) teeth/)[1]), [x, 0, at[2]]), `${kind} ${teeth} ${max}: ${text}`);
      }
    }
  }
});

test('only the way that the joints can really go counts', () => {
  quiet(pinion({ slide: { min: -100, max: 100 } }), 'the gear stops after 31.4 mm');
  const lock = { id: 'lock', group: 'lock', type: 'slide', axis: '+Z', min: -10, max: 10, now: 0 };
  const held = pinion({ hinge: FREE, slide: { min: -60, max: 60 }, joints: [lock] });
  assert.equal(rackProblems(held).length, 1);
  held.ties.push({ id: 'stop', joints: ['push', 'lock'], ratio: 0.5 });
  quiet(held, 'a third joint stops both after 20 mm');
  quiet(pinion({ hinge: FREE, slide: { min: undefined, max: undefined } }), 'no limits');
  quiet(pinion({ hinge: { min: undefined, max: undefined }, slide: { max: 60 } }), 'no limits of the gear');
});

test('what is no plain gear and rack gives nothing', () => {
  const wrong = { apart: 22, ratio: 3 };
  assert.equal(rackProblems(pinion(wrong)).length, 2);
  quiet(pinion({ ...wrong, hinge: { on: 'arm' }, joints: [{ id: 'arm_turn', group: 'arm', type: 'hinge', axis: '+Z', at: [0, 0, 0], min: 0, max: 90, now: 0 }] }), 'carried by different pieces');
  quiet(pinion({ ...wrong, rack: { repeat: { linear: { count: 2, step: [0, 0, 20] } } } }), 'one step that makes two racks');
  quiet(pinion({ ...wrong, extra: [{ id: 'twin', type: 'copy', of: 'rack', group: 'rack' }] }), 'a copy');
  quiet(pinion({ ...wrong, gear: { module: 'gone' } }), 'a size that is missing');
  quiet(pinion({ ...wrong, shape: { module: 'gone' } }), 'a size of the rack that is missing');
  quiet(pinion({ ...wrong, slide: { axis: '+Y' } }), 'a slide that takes the rack off the gear');
  quiet(pinion({ ...wrong, hinge: { axis: '+X' } }), 'an axis along the rack');
  quiet(pinion({ ...wrong, gear: { inside: true, od: 60 } }), 'a ring');
  const between = { id: 'idler', type: 'gear', group: 'idler', at: [0, 20, 0], teeth: 20, module: 2, h: 8 };
  quiet(pinion({ apart: 60, ratio: -RIGHT, extra: [between] }), 'by way of another gear');
  quiet({ params: {}, features: [] });
});
