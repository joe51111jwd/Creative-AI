// The finished parts that the browser keeps besides the part on screen.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asksLast, asksLastAlone, asksList, createEarlierParts, earlierAsked } from '../src/earlier-parts.js';
import { plainWords, withoutStart } from '../src/model.js';

// A browser's storage with room for so many characters.
function storage(room = Infinity) {
  const kept = new Map();
  return {
    kept,
    get: (k) => JSON.parse(kept.get(k) ?? 'null'),
    set(k, v) {
      const text = JSON.stringify(v);
      const others = [...kept].reduce((sum, [key, t]) => sum + (key === k ? 0 : t.length), 0);
      if (others + text.length > room) return false;
      kept.set(k, text);
      return true;
    },
  };
}
const entry = (n, size = 0) => ({ name: `Part ${n}`, time: n, part: { features: [n, 'x'.repeat(size)] } });
const times = (parts) => parts.list().map((p) => p.time);

test('the last ten are kept, newest first', () => {
  const parts = createEarlierParts(storage(), 'k');
  assert.deepEqual(times(parts), []);
  for (let n = 1; n <= 12; n++) parts.add(entry(n));
  assert.deepEqual(times(parts), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
});

test('the same part again is one entry, with the newest time', () => {
  const parts = createEarlierParts(storage(), 'k');
  parts.add(entry(1));
  parts.add(entry(2));
  parts.add({ ...entry(1), time: 3 });
  assert.deepEqual(times(parts), [3, 2]);
});

test('one is removed by its time', () => {
  const parts = createEarlierParts(storage(), 'k');
  for (const n of [1, 2, 3]) parts.add(entry(n));
  parts.remove(2);
  assert.deepEqual(times(parts), [3, 1]);
});

test('one that was removed goes back to its place, whole', () => {
  const parts = createEarlierParts(storage(), 'k');
  for (let n = 1; n <= 10; n++) parts.add(entry(n));
  for (const n of [10, 5, 1]) {
    const before = parts.list();
    parts.remove(n);
    assert.equal(parts.putBack(entry(n)), true);
    assert.deepEqual(parts.list(), before);
  }
});

test('one that was removed stays away when there is no room, and costs none of the others', () => {
  const parts = createEarlierParts(storage(), 'k');
  for (let n = 1; n <= 10; n++) parts.add(entry(n));
  parts.remove(5);
  parts.add(entry(11));
  assert.equal(parts.putBack(entry(5)), false);
  assert.deepEqual(times(parts), [11, 10, 9, 8, 7, 6, 4, 3, 2, 1]);

  const small = createEarlierParts(storage(1000), 'k');
  small.add(entry(1, 350));
  assert.equal(small.putBack(entry(0, 900)), false);
  assert.deepEqual(times(small), [1]);
});

test('one that was left again since it was removed is not listed twice', () => {
  const parts = createEarlierParts(storage(), 'k');
  parts.add(entry(1));
  parts.remove(1);
  parts.add({ ...entry(1), time: 2 });
  assert.equal(parts.putBack(entry(1)), true);
  assert.deepEqual(times(parts), [2]);
});

test('without room the oldest go first, and one that never fits costs none of the others', () => {
  const parts = createEarlierParts(storage(1000), 'k');
  for (const n of [1, 2, 3]) parts.add(entry(n, 350));
  assert.deepEqual(times(parts), [3, 2]);
  assert.equal(parts.add(entry(4, 2000)), false);
  assert.deepEqual(times(parts), [3, 2]);
});

test('they make room for something else, no more than it needs, and stay when that is of no use', () => {
  const store = storage(1000);
  const parts = createEarlierParts(store, 'k');
  for (const n of [1, 2, 3]) parts.add(entry(n, 200));
  assert.equal(parts.makeRoom(() => store.set('screen', 'x'.repeat(400))), true);
  assert.deepEqual(times(parts), [3, 2]);
  assert.equal(parts.makeRoom(() => store.set('screen', 'x'.repeat(2000))), false);
  assert.deepEqual(times(parts), [3, 2]);
});

test('the part on screen is left out of those to go back to', () => {
  const parts = createEarlierParts(storage(), 'k');
  for (const n of [1, 2]) parts.add(entry(n));
  assert.deepEqual(parts.besides(entry(2).part).map((p) => p.time), [1]);
  assert.deepEqual(parts.besides(entry(3).part).map((p) => p.time), [2, 1]);
});

const LIST = [{ name: 'Door stop', time: 5 }, { name: 'Phone Stand', time: 4 }, { name: 'Lid', time: 3 }, { name: 'phone stand', time: 2 }, { name: 'The cable-clip, v1.5', time: 1 }];
const EMPTY = { features: [], joints: [] };
const asked = (words, part = EMPTY, list = LIST) => earlierAsked(words, list, part)?.time ?? null;

test('the last part is the newest one', () => {
  for (const words of ['open my last part', 'open the last part', 'open the previous part', 'open my earlier part', 'go back to my last part', 'go back to the previous part']) {
    assert.equal(asked(words), 5, words);
    assert.equal(asked(words, EMPTY, []), null, words);
    assert.ok(asksLast(words, EMPTY), words);
  }
  for (const words of ['open my last part and make it wider', 'open a part', 'the last part', 'go back']) assert.equal(asked(words), null, words);
});

test('going on with the last one opens it too', () => {
  const ones = ['the last one', 'my last part', 'the last model', 'the previous one'];
  const goOn = ['go on', 'carry on', 'continue', 'keep going'];
  const sentences = [
    ...goOn.flatMap((verb) => [...ones.map((one) => `${verb} with ${one}`), `${verb} where i left off`, `${verb} from where i left off`]),
    'open the last one', 'open my last model', 'continue my last part', 'continue working on the last one', 'pick up where we left off',
  ];
  for (const words of sentences) {
    assert.equal(asked(words), 5, words);
    assert.equal(asked(words, EMPTY, []), null, words);
    assert.ok(asksLast(words, EMPTY), words);
    for (const said of [`Okay, can you ${words} please?`, `Yeah, I want to ${words}.`, `Let's ${words} now`]) assert.equal(asked(withoutStart(plainWords(said))), 5, said);
  }
});

test('sentences about the part on screen do not open the last one', () => {
  for (const words of [
    'go on with the last hole', 'continue with the previous step', 'open the last drawer', 'go on', 'carry on', 'continue', 'keep going', 'make it like the last one', 'the last one',
    'go on with the last one and make it wider', 'make it wider and go on with the last one', 'go on with this one', 'go on the last one', 'go back to the last one', 'the wall goes on where i left off',
  ]) {
    assert.equal(asked(words), null, words);
    assert.equal(asksLast(words, EMPTY), false, words);
  }
  assert.equal(asked('go on with the last one', { features: [{ id: 'last_one' }] }), null, 'a step with that name');
});

test('after something else "the last one" may be a hole, but "my last part" is a part', () => {
  for (const words of ['go on with the last one', 'open the previous one', 'carry on where i left off']) assert.ok(asksLastAlone(words), words);
  for (const words of ['open my last part', 'go on with the last model', 'go on with the last hole']) assert.equal(asksLastAlone(words), false, words);
});

test('a part is found by its name, and of two with the same name the newest', () => {
  for (const words of ['open the phone stand', 'open the phone stand again', 'go back to the phone stand', 'open the phone-stand']) assert.equal(asked(words), 4, words);
  assert.equal(asked('open the door stop'), 5);
  assert.equal(asked('open the cable clip v1.5'), 1);
  for (const words of ['open the phone', 'open the phone stand holder', 'open a phone stand', 'move the phone stand', 'open the lamp']) assert.equal(asked(words), null, words);
  assert.equal(asked('open the box', EMPTY, [{ time: 1 }]), null, 'a part without a name');
});

test('the name of a step, a piece or a joint of the part on screen is no earlier part', () => {
  assert.equal(asked('open the lid'), 3);
  const lid = { id: 'cover', type: 'extrude', group: 'top_lid' };
  assert.equal(asked('open the lid', { features: [lid], joints: [] }), null, 'a piece');
  assert.equal(asked('open the lid', { features: [{ id: 'c', label: 'Lid' }] }), null, 'a step');
  assert.equal(asked('open the lid', { features: [{ id: 'c', group: 'cover' }], joints: [{ id: 'lid', group: 'cover' }] }), null, 'a joint');
  assert.equal(asked('open the last part', { features: [{ id: 'last_part' }] }), null);
  assert.equal(asked('open the phone stand', { features: [lid] }), 4);
  const hinged = { name: 'Phone stand', features: [lid], joints: [{ id: 'lid', group: 'top_lid', type: 'hinge', axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 0 }] };
  assert.equal(asked('go back to the phone stand', hinged), 4, 'an older one with the name of the part on screen');
});

test('the list is asked for by the whole sentence, unless the part on screen has something called that', () => {
  const sentences = ['show my earlier parts', 'show me my old parts', 'list my parts', 'list my earlier parts', 'open my earlier parts', 'what did i make before', 'show me all my previous models', 'what have i made before'];
  for (const words of sentences) {
    assert.equal(asksList(words, EMPTY), true, words);
    assert.equal(asked(words), null, words);
  }
  for (const words of ['open my last part', 'open my earlier part', 'open the phone stand', 'list the parts', 'show me the parts', 'show my earlier parts and make it wider', 'what did i make', 'what did i make before the hole']) assert.equal(asksList(words, EMPTY), false, words);
  for (const old of [{ id: 'old_part' }, { id: 'c', label: 'Old parts' }, { id: 'c', group: 'old_part' }]) {
    assert.equal(asksList('show me my old parts', { features: [old] }), false);
    assert.equal(asksList('show my earlier parts', { features: [old] }), true);
  }
});
