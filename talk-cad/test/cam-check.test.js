// What the build report says of a cam and the follower tied to it when the roller does not rest on the cam.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { camProblems } from '../src/cam-check.js';
import { camOutline } from '../src/cam.js';

const size = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
const LIFT = [[0, 0], [90, 12], [180, 12], [300, 0], [360, 0]];

// Two cams with different axes: where each stands, the way its follower slides, and the third direction, to the side.
const WAYS = [
  { axis: '+Z', at: [0, 0, 0], dir: [0, 0, 1], slides: '+X', out: [1, 0, 0], side: [0, 1, 0] },
  { axis: '-Y', at: [5, 3, 40], dir: [0, -1, 0], slides: '+Z', out: [0, 0, 1], side: [1, 0, 0] },
];

// A cam 30 across and 6 thick with a roller of 10 and as thick, moved from its right place by `far`, `aside` and `beside`.
function camPart({ way = WAYS[0], follows = LIFT, right = 20, far = 0, aside = 0, beside = 0, cam, roller, slide, extra = [], joints = [] } = {}) {
  const { axis, at, dir, slides, out, side } = way;
  const spot = at.map((v, k) => v + out[k] * (right + far) + side[k] * aside + dir[k] * beside);
  return {
    params: { wheel: size(1, 'cm') },
    features: [
      { id: 'disc', type: 'cam', group: 'cam', tie: 'lift', axis, at, d: 30, h: 6, roller: 10, ...cam },
      { id: 'wheel', type: 'cylinder', group: 'follower', axis, at: spot, d: 10, h: 6, ...roller },
      { id: 'stem', type: 'cylinder', group: 'follower', axis: slides, at: spot, d: 10, h: 60 },
      ...extra,
    ],
    joints: [
      { id: 'turn', group: 'cam', type: 'hinge', axis, at, min: 0, max: 360, now: 0 },
      { id: 'push', group: 'follower', type: 'slide', axis: slides, min: 0, max: 12, now: 0, ...slide },
      ...joints,
    ],
    ties: [{ id: 'lift', joints: ['turn', 'push'], follows }],
  };
}
const quiet = (part, why) => assert.deepEqual(camProblems(part), [], why);
function one(part, ...texts) {
  const problems = camProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], ['disc', 'warning']);
  for (const text of texts) assert.ok(problems[0].text.includes(text), `${problems[0].text} has no ${text}`);
}
const by = (dir, far) => `move "follower" by [${dir.map((v) => v * far || 0).join(', ')}]`;

test('a right cam and follower is quiet, also with sizes by name and a drawn roller', () => {
  for (const way of WAYS) quiet(camPart({ way }));
  quiet(camPart({ far: 0.05 }), 'a hair off');
  quiet(camPart({ cam: { roller: 'wheel' }, roller: { d: 'wheel' } }));
  quiet(camPart({ roller: { type: 'extrude', d: undefined, h: undefined, depth: 6, shape: { kind: 'circle', d: 10 } } }));
});

test('a roller too far out, too near or off to the side tells how to move it', () => {
  for (const way of WAYS) {
    one(camPart({ way, far: 3 }), 'is 3 mm from where it rests', 'has to be 20 mm from', by(way.out, -3));
    one(camPart({ way, far: -2 }), 'is 2 mm from', by(way.out, 2));
    one(camPart({ way, aside: 4 }), 'is 4 mm from', by(way.side, -4));
    one(camPart({ way, far: -40 }), 'is 40 mm from', by(way.out, 40));
  }
  one(camPart({ far: 3, roller: { type: 'extrude', d: undefined, h: undefined, depth: 6, shape: { kind: 'circle', d: 10 } } }), by([1, 0, 0], -3));
});

test('a roller beside the cam tells how to move it level', () => {
  for (const way of WAYS) {
    one(camPart({ way, beside: 8 }), 'lies beside the cam, 8 mm', by(way.dir, -8));
    one(camPart({ way, beside: -6 }), by(way.dir, 6));
    quiet(camPart({ way, beside: 4 }), 'partly on it');
  }
  assert.equal(camProblems(camPart({ far: 3, beside: 8 })).length, 2);
});

test('the place counts from the lowest one in the table, wherever the joints stand now', () => {
  const follows = [[0, 0], [90, 4], [200, -6], [360, 0]];
  quiet(camPart({ follows, right: 26, slide: { now: 3 } }));
  one(camPart({ follows }), 'has to be 20 mm from', by([1, 0, 0], 6));
});

test('a table that is too steep is judged with the cam as it is made', () => {
  const follows = [[0, 0], [30, 12], [60, 0], [360, 0]];
  const { d } = camOutline({ table: follows, d: 10, roller: 10 });
  assert.ok(d > 10);
  quiet(camPart({ follows, cam: { d: 10 }, right: (d + 10) / 2 }));
  one(camPart({ follows, cam: { d: 10 }, right: 10 }), 'move "follower" by [');
});

test('what has no cam, no single roller or no known size gives nothing', () => {
  const wrong = { far: 3 };
  quiet({ params: {}, features: [] });
  quiet(camPart({ ...wrong, cam: { type: 'cylinder' } }), 'no cam');
  quiet(camPart({ ...wrong, cam: { off: true } }), 'a cam that is off');
  quiet(camPart({ ...wrong, roller: { d: 8 } }), 'no roller of that size');
  quiet(camPart({ ...wrong, roller: { off: true } }), 'a roller that is off');
  quiet(camPart({ ...wrong, roller: { op: 'cut' } }), 'a hole');
  quiet(camPart({ ...wrong, roller: { repeat: { linear: { count: 2, step: [0, 0, 20] } } } }), 'two rollers');
  quiet(camPart({ ...wrong, extra: [{ id: 'twin', type: 'copy', of: 'follower', group: 'follower' }] }), 'a copy');
  quiet(camPart({ ...wrong, cam: { roller: 'gone' } }), 'a size that is missing');
  quiet(camPart({ ...wrong, roller: { h: 'gone' } }), 'a length that is missing');
  quiet(camPart({ ...wrong, cam: { tie: 'gone' } }), 'no tie');
  quiet(camPart({ ...wrong, slide: { on: 'arm' }, joints: [{ id: 'arm_turn', group: 'arm', type: 'hinge', axis: '+Z', at: [0, 0, 0], min: 0, max: 90, now: 0 }] }), 'carried by different pieces');
});
