// What the build report says of a bought screw that ends in the first piece it goes through.
import assert from 'node:assert/strict';
import { finish } from '../src/kernel.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const kernel = await loadKernel();
const block = (id, group, at, [w, h, depth], more) => ({ id, type: 'extrude', ...(group && { group }), at, depth, shape: { kind: 'rect', w, h }, ...more });
const bought = (id, group, part, at, more) => ({ id, type: 'bought', ...(group && { group }), part, at, axis: '+Z', ...more });
const cutFor = (f, group) => ({ ...f, id: `${f.id}_in_${group || 'base'}`, group: group || undefined, op: 'cut', gap: 0.2 });
const partOf = (features, joints = []) => ({ name: 'x', params: {}, features, joints });
const short = (problems) => problems.filter((p) => p.kind === 'short');
function said(...given) {
  const { problems } = kernel.build(partOf(...given));
  assert.deepEqual(problems.filter((p) => p.level === 'error'), []);
  return short(problems).map((p) => [p.id, p.short.in, p.short.misses, p.short.len]);
}

const base = block('base', '', [0, 0, 0], [40, 40, 10]);
const lid = block('lid', 'lid', [0, 0, 10], [40, 40, 8]);
const screw = (len, more) => bought('screw', 'screws', 'screw M3', [10, 10, 18], { len, ...more });
const lidded = (one, ...more) => [base, lid, one, cutFor(one, 'lid'), ...more];
const told = [['screw', 'lid', '', 14]];

test('a screw that ends in the lid is told with the length that holds, also in the later checks', () => {
  const part = partOf(lidded(screw(6)));
  const { problems } = kernel.build(part);
  assert.deepEqual(short(problems), [{
    id: 'screw', level: 'warning', kind: 'short', groups: ['lid', ''], short: { in: 'lid', misses: '', len: 14 },
    text: 'screw "screw" is too short: it ends in "lid" and does not reach the fixed body behind it, so it holds nothing: send "len":14, and make its cut in both as long',
  }]);
  assert.deepEqual(short(kernel.build(part, { later: true }).problems), []);
  assert.deepEqual(short(finish(kernel.check())), short(problems));
  assert.deepEqual(said(lidded(screw(8))), told, 'one that ends flush with the lid');
  assert.deepEqual(said(lidded(screw(6), bought('washer', 'washers', 'washer M3', [10, 10, 17.5]))), told, 'a washer is no piece');
});

test('a screw that goes into the base says nothing', () => {
  const one = screw(14);
  assert.deepEqual(said(lidded(one, cutFor(one, ''))), []);
  assert.deepEqual(said(lidded(one)), [], 'without a hole in the base');
});

test('a screw with a nut or an insert within reach says nothing', () => {
  const [plate, far] = [block('lid', 'lid', [0, 0, 10], [40, 40, 4]), block('base', '', [0, 0, 0], [40, 40, 7])];
  const one = bought('screw', 'screws', 'screw M3', [10, 10, 14], { len: 7 });
  const nut = bought('nut', 'nuts', 'nut M3', [10, 10, 10], { axis: '-Z' });
  assert.equal(said([far, plate, one, cutFor(one, 'lid')]).length, 1);
  assert.deepEqual(said([far, plate, one, cutFor(one, 'lid'), nut]), []);
  const insert = bought('insert', 'inserts', 'heat-set insert M3', [10, 10, 10]);
  const long = screw(12);
  assert.deepEqual(said(lidded(long, cutFor(long, ''), insert, cutFor(insert, ''))), []);
  assert.deepEqual(said(lidded(screw(6), insert, cutFor(insert, ''))), told, 'an insert that the screw does not reach');
});

test('a hinge pin and a screw with nothing behind it say nothing', () => {
  const pin = bought('pin', 'pin', 'screw M3', [0, 0, 18], { len: 20 });
  const arm = block('arm', 'arm', [10, 0, 10], [40, 12, 8]);
  const turn = [{ id: 'arm_turn', group: 'arm', axis: '+Z', at: [0, 0, 0], min: 0, max: 90, now: 0 }];
  assert.deepEqual(said([base, arm, pin, cutFor(pin, 'arm'), cutFor(pin, '')], turn), []);
  const one = screw(6);
  assert.deepEqual(said([lid, one, cutFor(one, 'lid')]), []);
  assert.deepEqual(said([{ ...base, at: [0, 0, -30] }, lid, one, cutFor(one, 'lid')]), [], 'a floor far below');
});

test('a screw into the threaded hole of a motor says nothing, and one that does not get there is told', () => {
  const motor = bought('motor', 'motor', 'stepper nema17', [0, 0, 0]);
  const plate = block('plate', '', [0, 0, 0], [50, 50, 5]);
  const one = (len) => bought('screw', 'screws', 'screw M3', [15.5, 15.5, 5], { len });
  const all = (len) => [plate, motor, cutFor(motor, ''), one(len)];
  assert.deepEqual(said(all(8)), []);
  assert.deepEqual(said(all(4)), [['screw', '', 'motor', 10]]);
});

test('a set screw on a shaft and a clamp screw that moves say nothing', () => {
  const hub = { id: 'hub', type: 'cylinder', group: 'hub', at: [0, 0, 0], d: 24, h: 10 };
  const rod = bought('rod', 'rod', 'rod 5mm', [0, 0, -10], { len: 40 });
  const set = bought('set', 'screws', 'screw M3', [13, 0, 5], { axis: '+X', len: 10 });
  assert.deepEqual(said([hub, rod, cutFor(rod, 'hub'), set, cutFor(set, 'hub')]), []);
  const slide = { id: 'clamp', type: 'slide', group: 'screws', on: 'lid', axis: '+Z', min: 0, max: 5, now: 0 };
  assert.deepEqual(said(lidded(screw(8)), [slide]), []);
});

test('a carriage that slides over what lies behind its screw says nothing', () => {
  assert.deepEqual(said(lidded(screw(6)), [{ id: 'lid_slide', type: 'slide', group: 'lid', axis: '+X', min: 0, max: 5, now: 0 }]), []);
});

test('slanted, sideways, repeated and copied screws work the same', () => {
  const rot = { axis: 'Y', deg: 30, about: [0, 0, 0] };
  const tilted = (len) => lidded(screw(len)).map((f) => ({ ...f, rot }));
  assert.deepEqual(said(tilted(6)), told);
  assert.deepEqual(said(tilted(14)), []);
  const side = (len) => {
    const one = bought('screw', 'screws', 'screw M3', [18, 0, 0], { axis: '+X', len });
    return [block('base', '', [0, 0, 0], [40, 40, 10], { axis: '+X' }), block('lid', 'lid', [10, 0, 0], [40, 40, 8], { axis: '+X' }), one, cutFor(one, 'lid')];
  };
  assert.deepEqual(said(side(6)), told);
  assert.deepEqual(said(side(14)), []);
  assert.deepEqual(said(lidded(screw(6, { repeat: { mirror: 'X' } }))), told, 'once for all of a step');
  const under = { mirror: 'Z', rot: { axis: 'Z', deg: 90 }, move: [100, 0, 0] };
  const copy = (id, of) => ({ id, type: 'copy', group: id, of, ...under });
  const good = screw(14);
  const other = block('other', '', [100, 0, -10], [40, 40, 10]);
  assert.deepEqual(said([other, lid, good, cutFor(good, 'lid'), copy('lid_2', 'lid'), copy('screws_2', 'screws')]), []);
  const bad = screw(6);
  assert.deepEqual(said([other, lid, bad, cutFor(bad, 'lid'), copy('lid_2', 'lid'), copy('screws_2', 'screws')]), [['screw', 'lid_2', '', 14]]);
});

test('nothing is said while a step is hidden', () => {
  assert.deepEqual(said(lidded(screw(6), block('spacer', 'spacer', [0, 0, 30], [5, 5, 5], { off: true }))), []);
});
