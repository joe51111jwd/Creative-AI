import { test } from './part.js';
import assert from 'node:assert/strict';
import { getOC } from 'replicad';
import { wrongFields } from '../src/fields.js';
import { layOut, unknownChars } from '../src/letters.js';
import { paramsUsed, scaleWhole } from '../src/model.js';
import { piecesOf } from '../src/pieces.js';
import { loadKernel } from './load-kernel.js';

const EVERY = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.,/&+#:()!?\'"%@=*_°';
const kernel = await loadKernel();
const part = (features, params = {}) => ({ name: 't', params, features, notes: [] });
const near = (got, want) => assert.ok(Math.abs(got - want) < 1e-3 * Math.max(1, Math.abs(want)), `got ${got}, wanted ${want}`);
const plate = { id: 'plate', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 80, h: 30 } };
const words = (text, more = {}, h = 10) => ({ id: 'words', type: 'extrude', at: [0, 0, 5], depth: 1, shape: { kind: 'text', text, h }, ...more });
const areaOf = (loop) => Math.abs(loop.reduce((sum, [x, y], i) => sum + x * loop[(i + 1) % loop.length][1] - loop[(i + 1) % loop.length][0] * y, 0) / 2);
const inkOf = (text, h = 10) => layOut(text, h).letters.flatMap(({ outer, inner }) => [...outer.map(areaOf), ...inner.map((l) => -areaOf(l))]).reduce((a, b) => a + b, 0);
const build = (...features) => {
  const out = kernel.build(part(features));
  // Letters that stand alone are said to be separate pieces, which they are.
  assert.deepEqual(out.problems.filter(({ text }) => !text.includes('separate pieces')), []);
  return out;
};

test('a name is raised on a plate and cut into it', () => {
  const raised = build(plate, words('JAMES'));
  near(raised.volume, 80 * 30 * 5 + inkOf('JAMES'));
  near(raised.box[1][2], 6);
  near(build(plate, words('JAMES', { op: 'cut', axis: '-Z' })).volume, 80 * 30 * 5 - inkOf('JAMES'));
  const { box } = build(words('James', { at: [0, 0, 0] }));
  near(box[1][1] - box[0][1], 10);
  near(box[1][0] - box[0][0], layOut('JAMES', 10).width);
  near(box[1][0], -box[0][0]);
});

test('every character is drawn with its holes open', () => {
  for (const char of EVERY) near(build(words(char)).volume, inkOf(char));
  assert.deepEqual(['A', 'B', '8', 'C'].map((char) => layOut(char, 10).letters[0].inner.length), [1, 2, 2, 0]);
  assert.deepEqual(unknownChars(`${EVERY} ${EVERY.toLowerCase()}`), []);
});

const small = (text, more = {}, h = 10) => words(text, { ...more, shape: { kind: 'text', text, h, case: 'as written' } });
const inkAsWritten = (text, h = 10) => layOut(text, h, 'as written').letters.flatMap(({ outer, inner }) => [...outer.map(areaOf), ...inner.map((l) => -areaOf(l))]).reduce((a, b) => a + b, 0);

test('a name has small letters only when its shape asks for them', () => {
  const heights = (how) => layOut('James', 10, how).letters.map(({ char, outer }) => [char, Math.max(...outer.flat().map(([, y]) => y)) + 5]);
  assert.deepEqual(heights('as written'), [['J', 10], ['a', 7], ['m', 7], ['e', 7], ['s', 7]]);
  assert.deepEqual(heights(), [...'JAMES'].map((char) => [char, 10]));
  assert.deepEqual(layOut('James', 10), layOut('JAMES', 10));

  const { volume, box } = build(small('James', { at: [0, 0, 0] }));
  near(volume, inkAsWritten('James'));
  near(box[1][0] - box[0][0], layOut('James', 10, 'as written').width);
  near(build(plate, small('James')).volume, 80 * 30 * 5 + inkAsWritten('James'));
  near(build(plate, small('James', { op: 'cut', axis: '-Z' })).volume, 80 * 30 * 5 - inkAsWritten('James'));
  near(build(plate, words('James')).volume, 80 * 30 * 5 + inkOf('JAMES'));
});

test('every small letter is drawn, with its holes open and tails below the line', () => {
  const every = 'abcdefghijklmnopqrstuvwxyz';
  for (const char of every) near(build(small(char)).volume, inkAsWritten(char));
  const { letters } = layOut(every, 10, 'as written');
  assert.deepEqual(letters.map(({ char }) => char).join(''), every);
  assert.deepEqual(letters.filter(({ inner }) => inner.length).map(({ char }) => char).join(''), 'abdegopq');
  assert.deepEqual(letters.filter(({ outer }) => outer.flat().some(([, y]) => y < -5)).map(({ char }) => char).join(''), 'gjpqy');
});

test('an accented small letter does what it does in capitals', () => {
  for (const text of ['José', 'Jose\u0301']) assert.deepEqual(layOut(text, 10, 'as written').letters.map(({ char }) => char), ['J', 'o', 's', 'É']);
  for (const char of ['é', 'ß', 'ø']) assert.deepEqual(layOut(char, 10, 'as written'), layOut(char, 10));
  assert.deepEqual(unknownChars('José 한', 'as written'), unknownChars('José 한'));
  near(build(plate, small('José')).volume, 80 * 30 * 5 + inkAsWritten('José'));
});

// The least distance between two loops that do not cross: from a corner of one to a side of the other.
const apart = (a, b) => Math.min(...[[a, b], [b, a]].flatMap(([from, to]) => from.flatMap(([x, y]) => to.map(([x1, y1], i) => {
  const [x2, y2] = to[(i + 1) % to.length];
  const t = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)));
  return Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1));
}))));

test('names with accents are raised and cut in with every mark', () => {
  // The number of separate bodies: each letter, and each piece of a mark.
  const names = { JOSÉ: 5, MÜLLER: 8, ZOË: 5, FRANÇOIS: 9, ØRSTED: 6, 'Åsa Nuñez': 10, 'Łukasz Dvořák': 14, 'Bjørn Þór': 9, 'Đặng Nguyễn': 14, 'Żółć Ąę': 11, 'Őrsi Ğül İnci Țară': 23 };
  for (const [name, count] of Object.entries(names)) {
    assert.deepEqual(unknownChars(name), []);
    const loops = layOut(name, 10).letters.flatMap(({ outer }) => outer);
    assert.equal(loops.length, count, name);
    loops.forEach((loop, i) => loops.slice(i + 1).forEach((other) => assert.ok(apart(loop, other) > 1.3, `${name}: ${apart(loop, other)}`)));
  }
  const board = { ...plate, shape: { kind: 'rect', w: 200, h: 40 } };
  for (const name of ['JOSÉ', 'MÜLLER', 'ZOË', 'FRANÇOIS', 'ØRSTED', 'ÅỄĐ']) {
    near(build(board, words(name)).volume, 200 * 40 * 5 + inkOf(name));
    near(build(board, words(name, { op: 'cut', axis: '-Z' })).volume, 200 * 40 * 5 - inkOf(name));
  }
});

test('a mark is drawn however it was typed, and leaves the letters where they are', () => {
  assert.deepEqual(layOut('Jose\u0301', 10), layOut('JOSÉ', 10));
  assert.deepEqual(layOut('Weiß', 10), layOut('WEISS', 10));
  assert.deepEqual(layOut('ẞ', 10), layOut('SS', 10));
  const [plain, marked] = ['MULLER, JOSE', 'MÜLLER, JOSÉ'].map((text) => layOut(text, 10));
  assert.equal(marked.width, plain.width);
  assert.deepEqual(marked.letters.map(({ outer }) => outer[0]), plain.letters.map(({ outer }) => outer[0]));
  assert.deepEqual(unknownChars('É\u20DD e\u20DD 한'), ['É\u20DD', 'E\u20DD', '한']);
});

test('names and notes with signs are raised and engraved without a warning', () => {
  for (const text of ["DAD'S", '50%', 'HI!', 'WHY?']) {
    near(build(plate, words(text)).volume, 80 * 30 * 5 + inkOf(text));
    near(build(plate, words(text, { op: 'cut', axis: '-Z' })).volume, 80 * 30 * 5 - inkOf(text));
  }
  assert.deepEqual(kernel.build(part([plate, words('50% @?', { round: 0.2 })])).problems, []);
});

test('curly quotes and long dashes are written as the straight signs', () => {
  assert.equal(build(plate, words('Dad’s')).volume, build(plate, words("Dad's")).volume);
  assert.deepEqual(layOut('‘A’ “B” 1–2—3', 10), layOut('\'A\' "B" 1-2-3', 10));
});

test('the loops of a character keep clear of each other', () => {
  const sides = (loop) => loop.map((a, i) => [a, loop[(i + 1) % loop.length]]);
  const away = ([x, y], [[ax, ay], [bx, by]]) => {
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  };
  for (const char of EVERY) {
    const [{ outer, inner }] = layOut(char, 10).letters;
    const all = [...outer, ...inner];
    for (const loop of all) {
      const others = all.filter((l) => l !== loop).flatMap(sides);
      const gap = Math.min(...loop.flatMap((corner) => others.map((side) => away(corner, side))));
      assert.ok(gap > 1, `${char}: ${gap}`);
    }
  }
});

test('text reads the right way round from outside on every face, raised and cut in', () => {
  // The "I" is on the left and has twice the material of the "-" on the right.
  const cube = { id: 'cube', type: 'extrude', at: [0, 0, -20], depth: 40, shape: { kind: 'rect', w: 40, h: 40 } };
  const right = { '-Y': [1, 0], '+Y': [-1, 0], '+X': [0, 1], '-X': [0, -1], '+Z': [1, 0], '-Z': [-1, 0] };
  for (const [face, [x, y]] of Object.entries(right)) {
    const [side, letter] = face;
    const spot = (v) => ['X', 'Y', 'Z'].map((name) => (name === letter ? v * (side === '+' ? 1 : -1) : 0));
    const into = `${side === '+' ? '-' : '+'}${letter}`;
    const half = { id: 'half', type: 'extrude', op: 'intersect', at: [x * 50, y * 50, -50], depth: 100, shape: { kind: 'rect', w: 100, h: 100 } };
    const seen = (step) => build(cube, step, half).volume - 40 * 40 * 20;
    const ways = [
      [1, { axis: face, at: spot(20) }],
      [1, { axis: into, at: spot(21) }],
      [-1, { op: 'cut', axis: into, at: spot(20) }],
      [-1, { op: 'cut', axis: face, at: spot(19) }],
      [-1, { op: 'cut', axis: into, at: spot(20), both: true, depth: 2 }],
    ];
    for (const [sign, way] of ways) {
      const got = seen(words('I-', way));
      // Less than the whole "I" lies on the right only when it is the "-" that is there.
      assert.ok(got * sign > 5 && got * sign < 15, `${face} ${JSON.stringify(way)}: ${got}`);
    }
  }
});

test('a raised letter can be hollow on every face, with the space inside turned as the letter is', () => {
  const cube = { id: 'cube', type: 'extrude', at: [0, 0, -20], depth: 40, shape: { kind: 'rect', w: 40, h: 40 } };
  const letter = (axis, more) => {
    const at = ['X', 'Y', 'Z'].map((name) => (name === axis[1] ? 20 * (axis[0] === '+' ? 1 : -1) : 0));
    return build(cube, words('L', { axis, at, depth: 6, hollow: { t: 1, open: [] }, ...more }, 20)).volume - 40 ** 3;
  };
  const ink = inkOf('L', 20);
  const space = 18 * 2 + 10 * 2 + (1 - Math.PI / 4); // walls of 1 leave 2 of its strokes, which are 4 wide; around the inner corner the wall is round
  for (const axis of ['+X', '-X', '+Y', '-Y', '+Z', '-Z']) {
    near(letter(axis), ink * 6 - space * 4);
    near(letter(axis, { within: { axis, shape: { kind: 'rect', w: 60, h: 60 } } }), ink * 6 - space * 4);
  }
});

test('a character that is not drawn is left out with one warning', () => {
  const { volume, problems } = kernel.build(part([plate, words('J$M$S~', { at: [[-20, 0, 5], [20, 0, 5]] }, 5)]));
  assert.deepEqual(problems, [{ id: 'words', level: 'warning', text: '"$", "~" cannot be drawn, so they were left out of the text' }]);
  near(volume, 80 * 30 * 5 + 2 * inkOf('JMS', 5));
  const wrong = (shape) => kernel.build(part([plate, words('', { shape })])).problems.filter((p) => p.level === 'error').map((p) => p.text);
  assert.deepEqual(wrong({ kind: 'text', text: '$', h: 5 }), ['its "text" has no letters or numbers that can be drawn']);
  assert.deepEqual(wrong({ kind: 'text', h: 5 }), ['"text" in "shape" is missing']);
  assert.deepEqual(wrong({ kind: 'text', text: 'A' }), ['"h" in "shape" is missing']);
});

test('text is only refused where it cannot work', () => {
  const sections = [0, 5].map((h) => ({ h, shape: { kind: 'text', text: 'A', h: 5 } }));
  assert.deepEqual(kernel.build(part([{ id: 'a', type: 'loft', sections }])).problems.map((p) => p.text), ['text only works in an extrude, not in a loft']);
  const stencil = build({ ...plate, shape: { ...plate.shape, holes: [{ kind: 'text', text: 'AB 8', h: 10 }] } });
  near(stencil.volume, 5 * (80 * 30 - inkOf('AB 8')));
});

test('words are not taken for sizes when a part is scaled or its sizes are looked up', () => {
  const p = part([words('length 10', { shape: { kind: 'text', text: 'length 10', h: 'length/4' } }), words(24, {}, 8)], { length: { label: 'Length', value: 40, unit: 'mm', source: 'said' } });
  scaleWhole(p, 2);
  assert.deepEqual(p.features.map((f) => f.shape.text), ['length 10', 24]);
  assert.equal(p.features[1].shape.h, 16);
  assert.equal(p.params.length.value, 80);
  assert.deepEqual([...paramsUsed(words('length'), p)], []);
  assert.deepEqual([...paramsUsed(small('x'), part([], { written: { label: 'Written', value: 4, unit: 'mm', source: 'said' } }))], []);
  assert.equal(wrongFields(words('x', {}, true), true), '"h" in "shape" is not a size: true');
  assert.equal(piecesOf(p).length, 1);
});

// A cup, and the name around it: along Z, and lying along X with the open end at +X.
const cup = (more) => ({ id: 'cup', type: 'cylinder', d: 80, h: 95, hollow: { t: 3, open: ['+Z'] }, ...more });
const name = (more, text = 'JAMES 24') => ({ id: 'name', type: 'extrude', axis: '-Y', at: [0, -39, 50], depth: 2, wrap: 80, shape: { kind: 'text', text, h: 12 }, ...more });
const lying = { shape: { kind: 'text', text: 'JAMES 24', h: 12, angle: 90 }, at: [50, -39, 0] };
const cylinder = (more) => ({ id: 'body', type: 'cylinder', d: 80, h: 95, ...more });
const all = (...features) => {
  const out = kernel.build(part(features));
  assert.deepEqual(out.problems, []);
  return out;
};

test.slow('a name with "wrap" stands on the wall of a cup with all its letters', () => {
  for (const [body, words] of [[cup(), name()], [cup({ axis: '+X', hollow: { t: 3, open: ['+X'] } }), name(lying)]]) {
    const { volume, box } = all(body, words);
    const added = volume - all(body).volume;
    assert.ok(Math.abs(added / (inkOf('JAMES 24', 12) * 2) - 1) < 0.05, `${added}`);
    near(box[0][1], -42);
    // Every letter reaches just as far from the axis: beyond 41.9 lies the last 0.1 mm of all of them, and no more.
    const inner = { id: 'inner', type: 'cylinder', op: 'intersect', axis: body.axis, at: [0, 0, 0], d: 83.8, h: 95 };
    const top = volume - all(body, words, inner).volume;
    assert.ok(Math.abs(top / (inkOf('JAMES 24', 12) * 0.1) - 1) < 0.05, `${top}`);
  }
});

test('a name with accents goes around the wall of a cup', () => {
  const added = all(cup(), name({}, 'ZOË Å')).volume - all(cup()).volume;
  assert.ok(Math.abs(added / (inkOf('ZOË Å', 12) * 2) - 1) < 0.05, `${added}`);
});

test.slow('a name with "wrap" is cut into a round body on each axis', () => {
  const ink = inkOf('JAMES 24', 12) * 2;
  const ways = [
    [cylinder(), name()],
    [cylinder(), name({ axis: '+Y', at: [0, -40, 50] })], // the way a cut points
    [cylinder({ axis: '+Y' }), name({ axis: '+Z', at: [0, 50, 40] })],
    [cylinder({ axis: '+X' }), name(lying)],
    [cylinder({ axis: '+X', at: [0, 200, 30] }), name({ ...lying, axis: '+Z', at: [50, 200, 70] })],
  ];
  for (const [body, words] of ways) {
    const { volume } = all(body, { ...words, op: 'cut' });
    const gone = Math.PI * 40 ** 2 * 95 - volume;
    assert.ok(Math.abs(gone / ink - 1) < 0.05, `${JSON.stringify(words)}: ${gone}, letters ${ink}`);
  }
});

test('a text with "wrap" reads the right way round from every side', () => {
  // The "I" is on the left and has twice the material of the "-" on the right.
  const right = { '-Y': [1, 0], '+Y': [-1, 0], '+X': [0, 1], '-X': [0, -1] };
  for (const [axis, [x, y]] of Object.entries(right)) {
    const at = ['X', 'Y'].map((letter) => (letter === axis[1] ? Number(`${axis[0]}40`) : 0));
    const half = { id: 'half', type: 'extrude', op: 'intersect', at: [x * 50, y * 50, 0], depth: 95, shape: { kind: 'rect', w: 100, h: 100 } };
    const got = all(cylinder(), name({ axis, at: [...at, 50] }, 'I-'), half).volume - Math.PI * 40 ** 2 * 95 / 2;
    const [whole, dash] = [inkOf('I-', 12) * 2, inkOf('-', 12) * 2];
    assert.ok(got > 0 && got < whole / 2 && Math.abs(got - dash) < dash / 2, `${axis}: ${got} of ${whole}`);
  }
});

test('a name in small letters goes around a cylinder, raised and cut in', () => {
  const ink = inkAsWritten('Jimmy', 12) * 2;
  for (const op of ['add', 'cut']) {
    const step = name({ op, at: [0, -40, 50], shape: { kind: 'text', text: 'Jimmy', h: 12, case: 'as written' } });
    const change = Math.abs(all(cylinder(), step).volume - Math.PI * 40 ** 2 * 95);
    assert.ok(Math.abs(change / ink - 1) < 0.05, `${op}: ${change}, letters ${ink}`);
  }
});

test.slow('the wall is found on a neck, and beside a handle', () => {
  const neck = { id: 'neck', type: 'cylinder', at: [0, 0, 95], d: 40, h: 30 };
  const { volume } = all(cylinder(), neck);
  const onNeck = all(cylinder(), neck, name({ at: [0, -19, 110], wrap: 40 }, 'JAMES'));
  assert.ok(Math.abs((onNeck.volume - volume) / (inkOf('JAMES', 12) * 2) - 1) < 0.08);
  const handle = { id: 'handle', type: 'extrude', axis: '+Y', at: [0, 30, 50], depth: 40, shape: { kind: 'rect', w: 10, h: 40 } };
  near(all(cylinder(), handle, name()).box[0][1], -42);
});

// The handle and the foot make the box around the cup tell nothing of where its wall is.
const opposite = { id: 'handle', type: 'extrude', axis: '+Y', at: [0, 38, 50], depth: 30, shape: { kind: 'rect', w: 10, h: 40 } };
const reaches = (y, before, words, op) => {
  const plain = kernel.build(part(before));
  const { box, volume, problems } = kernel.build(part([...before, ...words]));
  assert.deepEqual(problems, plain.problems); // a foot is said to stick out of the cup, with or without a text
  const change = Math.abs(volume - plain.volume);
  const ink = inkOf('JAMES', 12) * 2 * words.length;
  assert.ok(Math.abs(change / ink - 1) < 0.05, `${op}: ${change}, letters ${ink}`);
  near(box[0][1], y);
};

test.slow('two lines of text opposite a handle go around the same wall, raised and cut in', () => {
  // One of them starts on the wall, and the other 1 mm in.
  const [first, second] = [[-40, 65], [-39, 35]].map(([y, z]) => name({ id: `line${z}`, at: [0, y, z] }, 'JAMES'));
  reaches(-42, [cup(), opposite], [first, second], 'add');
  reaches(-42, [cup(), opposite, first], [{ ...second, op: 'cut' }], 'cut');
});

test.slow('a text goes around the wall of a cup that has a foot and a handle', () => {
  for (const [y, d] of [[-40, 84], [-39, 86]]) {
    const foot = { id: 'foot', type: 'cylinder', d, h: 5 };
    reaches(-Math.max(42, d / 2), [cup(), foot, opposite], [name({ at: [0, y, 50] }, 'JAMES')], 'add');
  }
});

test.slow('a text on a cone and on a body without circles stays where "at" says', () => {
  const cone = { id: 'cone', type: 'cylinder', d: 84, d2: 76, h: 100 };
  near(all(cone, opposite, name({ at: [0, -39, 50] }, 'I')).box[0][1], -42);
  const block = { id: 'block', type: 'extrude', at: [0, 5, 0], depth: 95, shape: { kind: 'rect', w: 80, h: 90 } };
  near(all(block, name({ at: [0, -40, 50] }, 'I')).box[0][1], -42);
});

// A bottle: its wall bulges, narrows to a neck, and has a space inside.
const bottle = (more) => ({
  id: 'bottle', type: 'revolve', profile: [[0, 0], [30, 0], { curve: [[34, 30], [28, 70], [14, 95]] }, [14, 110], [0, 110]], round: 1.5, hollow: { t: 2, open: ['+Z'] }, ...more,
});
const WATER = { depth: 1, shape: { kind: 'text', text: 'WATER', h: 10 } };
const raised = name({ ...WATER, at: [0, -34, 35], wrap: 68 });
const engraved = name({ ...WATER, op: 'cut', at: [0, -34.2, 35], wrap: 68.4 });

test.slow('a name goes on the bulging wall of a hollow bottle, and costs less than twice what the bottle does', () => {
  const timed = (...features) => {
    const start = process.cpuUsage();
    const { volume } = all(...features);
    const { user, system } = process.cpuUsage(start);
    return { volume, time: user + system };
  };
  const plain = timed(bottle());
  for (const [text, want] of [[raised, 42917], [engraved, 42449]]) {
    const { volume, time } = timed(bottle(), text);
    near(volume, want);
    assert.ok(time < plain.time * 2, `${time / 1e6} s, and the bottle ${plain.time / 1e6} s`);
    assert.ok(new (getOC().BRepCheck_Analyzer)(kernel.body().wrapped, true).IsValid());
  }
});

test.slow('a name on a bulging wall is the same on every side, also where the wall closes', () => {
  for (const text of [raised, engraved]) {
    const far = -text.at[1];
    const [front, right, left] = [['-Y', [0, -far, 35]], ['+X', [far, 0, 35]], ['-X', [-far, 0, 35]]].map(([axis, at]) => all(bottle(), { ...text, axis, at }).volume);
    for (const side of [right, left]) assert.ok(Math.abs(side - front) < 0.01, `${side}, in front ${front}`);
  }
});

test.slow('letters that miss a bulging wall are named, and the others are put on it', () => {
  // The wall leans in, so these start in the air in front of it.
  const high = [0, -34, 60];
  const texts = (...features) => kernel.build(part(features)).problems.map((p) => p.text);
  assert.ok(texts(bottle(), { ...raised, at: high }).includes(missing('"W", "A", "T", "E" and "R"')));
  assert.ok(texts(bottle(), { ...engraved, at: high }).includes('it removes nothing: it does not touch the solid'));
  const window = { id: 'window', type: 'extrude', op: 'cut', axis: '-Y', at: [-18.3, 0, 35], depth: 50, shape: { kind: 'rect', w: 11.5, h: 20 } };
  assert.deepEqual(texts(bottle(), window, engraved), [missing('"W"', false)]);
});

test('a "wrap" that cannot work is refused or left out with the reason', () => {
  const texts = (step) => kernel.build(part([cylinder(), step])).problems.map((p) => p.text);
  const [long] = texts(name({}, 'JAMES 24 JAMES 24 JAMES 24 JAMES 24'));
  assert.match(long, /^the text is [\d.]+ mm long and does not fit around a round wall 80 mm across, which is 251\.33 mm around: make its "h" at most [\d.]+ mm or the text shorter$/);
  const h = Number(/at most ([\d.]+)/.exec(long)[1]);
  assert.ok(layOut('JAMES 24 JAMES 24 JAMES 24 JAMES 24', h).width <= Math.PI * 80);
  assert.match(texts(name({ op: 'cut', depth: 40 }))[0], /goes past the middle/);
  assert.match(texts(name({ shape: { ...name().shape, angle: 30 } }))[0], /"angle"/);
  assert.match(texts(name({ wrap: 0 }))[0], /"wrap" must be more than 0/);
  assert.match(texts(name({ wrap: 8, at: [0, -39, 50] }, 'W'))[0], /too large|does not fit/);
  assert.deepEqual(texts(name({ hollow: { t: 1 } })), ['"hollow" was left out: it does not work with "wrap"']);
  assert.deepEqual(texts(name({ shape: { kind: 'rect', w: 10, h: 10 } })), ['"wrap" was left out: it only works on a shape of kind "text"']);
});

test('twenty letters are put on a plate in under a second', () => {
  // The best of three, as the first is slower and other work on the machine counts too.
  const times = ['ABDOPQR8960ABDOPQR89', 'QUICK BROWN FOX 1234', 'AAAAABBBBB8888800000'].map((text) => {
    const start = process.cpuUsage();
    build(plate, words(text, {}, 4));
    const { user, system } = process.cpuUsage(start);
    return (user + system) / 1e3;
  });
  assert.ok(Math.min(...times) < 1000, `${times} ms`);
});

const sign = { id: 'sign', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 200, h: 40 } };
const soft = (text, round, more = {}, h = 8) => words(text, { at: [0, 0, 4], round, ...more }, h);

test('a long text gets round edges in under two seconds, with one radius that fits all its letters', () => {
  const times = [8, 8.1, 7.9].map((h) => {
    const start = process.cpuUsage();
    const { volume, problems } = kernel.build(part([sign, soft('MADE IN NEW YORK 2026', 0.3, {}, h)]));
    const { user, system } = process.cpuUsage(start);
    assert.deepEqual(problems.map(({ text }) => text), ['rounded by 0.22 mm, because 0.3 mm does not fit']);
    if (h === 8) assert.ok(Math.abs(volume / 32523.8317 - 1) < 1e-3, `${volume}`); // with 0.15 mm, found by halving
    return (user + system) / 1e3;
  });
  assert.ok(Math.min(...times) < 2000, `${times} ms`);
});

test('letters with straight sides are rounded just as a fillet does it, on any face, raised and cut in', () => {
  // The volumes are those of a fillet of the whole text.
  const block = { id: 'block', type: 'extrude', at: [0, 0, -30], depth: 60, shape: { kind: 'rect', w: 60, h: 60 } };
  const on = (text, more, shape = {}) => {
    const step = words(text, { at: [0, 0, 30], depth: 2, round: 0.3, ...more });
    return build(block, { ...step, shape: { ...step.shape, ...shape } }).volume;
  };
  const same = (got, want) => assert.ok(Math.abs(got - want) < 1e-3, `got ${got}, wanted ${want}`);
  same(on('ABA', { axis: '-X', at: [-30, 0, 0] }), 216327.5395);
  same(on('ABA', { axis: '-Y', op: 'cut', at: [0, 30, 0] }), 215669.3567);
  same(on('ROAR', {}, { angle: 33, c: [2, 3], h: 8 }), 216265.0216);
  same(on('AA', { round: { r: 0.3, edges: { face: '+Z' } } }), 216209.9726);
  same(on('AA', {}, { also: [{ kind: 'circle', d: 5, c: [0, -12] }] }), 216246.7121);
});

test('a rounded text leaves one sound solid', () => {
  for (const more of [{}, { op: 'cut', axis: '-Z' }]) {
    assert.deepEqual(kernel.build(part([sign, soft('NOON 26', 0.2, more)])).problems, []);
    const body = kernel.body();
    assert.equal(body.solids.length, 1);
    assert.ok(new (getOC().BRepCheck_Analyzer)(body.wrapped, true).IsValid());
  }
});

test.slow('a text with "wrap" gets round edges, raised and cut in, and none where it goes into the wall', () => {
  const at = { at: [0, -40, 50] };
  for (const op of ['add', 'cut']) {
    const change = (...texts) => texts.map((step) => Math.abs(all(cylinder(), { ...step, op }).volume - Math.PI * 40 ** 2 * 95));
    const [sharp, round, one, sharpOne] = change(name(at, 'ANNA'), name({ ...at, round: 0.4 }, 'ANNA'), name({ ...at, round: 0.4 }, 'A'), name(at, 'A'));
    assert.ok(round < sharp - 2 && round > sharp * 0.93, `${op}: ${round} of ${sharp}`);
    assert.ok(sharpOne - one > 0.5 && one > sharpOne * 0.93, `${op}: ${one} of ${sharpOne}`);
  }
  const [less] = kernel.build(part([cylinder(), name({ ...at, round: 1.5 }, 'ANNA')])).problems;
  assert.match(less.text, /^rounded by [\d.]+ mm, because 1\.5 mm does not fit$/);
});

const missing = (names, many = true) => `the letter${many ? 's' : ''} ${names} ${many ? 'miss' : 'misses'} the surface: make the text smaller or place it where the body is flat`;
const said = (...features) => kernel.build(part(features)).problems.map(({ id, text }) => [id, text]);
const slab = (w, h, depth = 5) => ({ id: 'plate', type: 'extrude', depth, shape: { kind: 'rect', w, h } });
const hole = { id: 'hole', type: 'hole', at: [0, -12, 5], d: 2 };

test('letters that miss the round body they are cut into are named in one warning', () => {
  const rod = { id: 'rod', type: 'cylinder', d: 80, h: 100 };
  const name = words('JAMES 24', { op: 'cut', axis: '+Y', at: [0, -40, 50] }, 12);
  const found = [['words', missing('"J", "A", "M", "S", "2" and "4"')]];
  assert.deepEqual(said(rod, name), found);
  assert.deepEqual(said(rod, name, { ...hole, op: 'cut', at: [0, 0, 100] }), found, 'also when it goes in together with the next cut');
  assert.deepEqual(said(rod, { ...name, axis: '-Y', at: [0, 0, 50], rot: { axis: 'Z', deg: 90, about: [0, 0, 0] }, depth: 100 }).filter(([id]) => id), [], 'turned, and cut right through');
  const tilted = { ...name, at: [0, -40, 50], rot: { axis: 'Z', deg: 30, about: [0, 0, 0] }, repeat: { circle: { count: 2, axis: 'Z' } } };
  assert.deepEqual(said(rod, tilted), found, 'on two sides at a slant');
  assert.deepEqual(said({ ...rod, d: 4000 }, { ...name, at: [0, -2000, 50] }), []);
  kernel.build(part([rod, name]), { later: true });
  const look = kernel.check();
  let step = look.next();
  while (!step.done) step = look.next();
  assert.deepEqual(step.value.map(({ text }) => text), [found[0][1]]);
});

test('raised letters beside the plate are named, and none when all are on it', () => {
  const loose = said(slab(60, 30), words('HELLO WORLD', {}, 12));
  assert.deepEqual(loose.filter(([id]) => id), [['words', missing('"H", "E", "L" and "D"')]]);
  assert.deepEqual(said(slab(100, 30), words('HELLO WORLD')), []);
  const beside = { ...slab(60, 30), id: 'beside', at: [0, 100, 0] };
  assert.deepEqual(said(slab(100, 30), beside, words('HELLO WORLD')).filter(([id]) => id), [], 'another piece is loose, and no letter');
  assert.deepEqual(said(slab(60, 30), beside, words('HELLO WORLD', {}, 12)).filter(([id]) => id), loose.filter(([id]) => id));
  assert.deepEqual(said(words('AB', { at: [0, 0, 0] })).filter(([id]) => id), [], 'there is no body to miss');
});

test('a text cut into a flat face gives no warning, however deep it goes and whatever comes next', () => {
  const cut = (more) => words('HELLO WORLD', { op: 'cut', axis: '-Z', ...more });
  for (const more of [{}, { both: true }, { at: [0, 0, 5.5] }, { depth: 20 }, { at: [0, 0, 4], axis: '+Z' }, { at: [[0, 7, 5], [0, -7, 5]] }]) {
    // Cut right through, the insides of "O", "R" and "D" come loose, which is told of the whole part.
    for (const next of [[], [hole]]) assert.deepEqual(said(slab(100, 30), cut(more), ...next).filter(([id]) => id), [], JSON.stringify(more));
  }
  // Cut right through a wedge, the letters at the thin end take less and are there all the same.
  const wedge = { id: 'wedge', type: 'extrude', axis: '-Y', at: [0, 15, 0], depth: 30, shape: { kind: 'path', points: [[-50, 0], [50, 0], [50, 30], [-50, 2]] } };
  assert.deepEqual(said(wedge, cut({ at: [0, 0, 40], depth: 50 })).filter(([id]) => id), []);
});

test('letters beside a narrow plate are named, for one copy and for a text beside another shape', () => {
  const cut = (more) => words('AIB', { op: 'cut', axis: '-Z', ...more });
  assert.deepEqual(said(slab(16, 30), cut()), []);
  assert.deepEqual(said(slab(6, 30), cut()), [['words', missing('"A" and "B"')]]);
  assert.deepEqual(said(slab(80, 30), cut({ at: [[0, 0, 5], [37, 0, 5]] })), [['words', missing('"B"', false)]]);
  assert.deepEqual(said(slab(80, 30), cut({ shape: { kind: 'circle', d: 5, also: [{ kind: 'text', text: 'A', h: 5, c: [60, 0] }] } })), [['words', missing('"A"', false)]]);
});

const tub = { id: 'tub', type: 'extrude', depth: 40, shape: { kind: 'rect', w: 120, h: 50 }, round: 3, hollow: { t: 2, open: ['-Z'] } };
const brand = (more, text = 'BRAND 80') => ({ id: 'brand', type: 'extrude', axis: '-Y', at: [0, -25, 20], depth: 0.4, shape: { kind: 'text', text, h: 5 }, ...more });
const isValid = () => new (getOC().BRepCheck_Analyzer)(kernel.body().wrapped, true).IsValid();
/** How often the whole body is joined with something or cut while `run` runs. */
const joins = (run) => {
  const oc = getOC();
  const names = ['BRepAlgoAPI_Fuse', 'BRepAlgoAPI_Cut'];
  const own = names.map((name) => oc[name]);
  let count = 0;
  names.forEach((name, i) => {
    oc[name] = new Proxy(own[i], { construct: (Maker, args) => (count++, new Maker(...args)) });
  });
  try {
    run();
  } finally {
    names.forEach((name, i) => { oc[name] = own[i]; });
  }
  return count;
};

test('a name on a flat side of a hollow, rounded box only changes that side', () => {
  const ink = inkOf('BRAND 80', 5);
  const plain = build(tub).volume;
  const ways = [
    [brand(), 0.4], // from the side outwards
    [brand({ axis: '+Y', at: [0, 25, 20] }), 0.4],
    [brand({ axis: '+Z', at: [0, 0, 40] }), 0.4],
    [brand({ at: [0, -24.5, 20], depth: 1 }), 0.5], // from inside the wall
    [brand({ op: 'cut', axis: '+Y' }), -0.4],
    [brand({ op: 'cut', at: [0, -24.5, 20], depth: 3 }), -0.5], // from inside the wall and on through the air
    [brand({ at: [[0, -25, 13], [0, -25, 27]] }), 0.8], // two lines
  ];
  for (const [text, deep] of ways) {
    let volume;
    build(tub);
    assert.equal(joins(() => { ({ volume } = build(tub, text)); }), 0, JSON.stringify(text));
    near(volume - plain, ink * deep);
    assert.equal(kernel.body().solids.length, 1);
    assert.ok(isValid(), JSON.stringify(text));
  }
  // What comes after it finds a body like any other.
  const after = build(tub, brand(), { id: 'slot', type: 'extrude', op: 'cut', axis: '+Y', at: [0, -30, 20], depth: 10, shape: { kind: 'rect', w: 60, h: 10 } });
  near(after.volume, plain - 60 * 10 * 2);
  assert.ok(isValid());
});

test('a name that does not stay on one flat side is joined to the whole body as before', () => {
  const plain = build(tub).volume;
  const joined = (body, text) => {
    kernel.build(part(body));
    let out;
    assert.ok(joins(() => { out = kernel.build(part([...body, text])); }) > 0, JSON.stringify(text));
    assert.ok(isValid());
    return out.volume;
  };
  // Over the edge at the top, right through the wall, and over a hole.
  near(joined([tub], brand({ at: [0, -25, 38] })) - plain, inkOf('BRAND 80', 5) * 0.4);
  near(plain - joined([tub], brand({ op: 'cut', axis: '+Y', at: [0, -25, 20], depth: 5 }, 'IT')), inkOf('IT', 5) * 2);
  const peep = { id: 'peep', type: 'hole', axis: '+Y', at: [0, -25, 20], d: 4, depth: 5 };
  joined([tub, peep], brand({}, 'I'));
});

test('a name that floats in front of the side is told of, also next to one that is cut in', () => {
  const cut = (id, text, at) => brand({ id, op: 'cut', axis: '+Y', at }, text);
  const floats = cut('model', 'MODEL', [0, -26, 12]);
  const sits = cut('brand', 'BRAND', [0, -25, 28]);
  const want = build(tub).volume - inkOf('BRAND', 5) * 0.4;
  for (const steps of [[floats, sits], [sits, floats]]) {
    const { problems, volume } = kernel.build(part([tub, ...steps]));
    assert.deepEqual(problems.map(({ id, level, text }) => [id, level, text]), [['model', 'error', 'it removes nothing: it does not touch the solid']]);
    near(volume, want);
  }
  // Two that are both cut in still go in together.
  build(tub);
  assert.equal(joins(() => build(tub, cut('model', 'MODEL', [0, -25, 12]), sits)), 0);
});
