// The pictures in a project file come back as they were, and a damaged one is left out.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { picturesFromText, picturesToText } from '../src/project-pictures.js';

const SIG = 1200;
const anyPicture = async () => {};
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
const jpeg = (size) => new Blob([Uint8Array.from({ length: size }, (_, i) => (i * 7) % 256)], { type: 'image/jpeg' });
const shot = (id, more) => ({
  id, blob: jpeg(50), close: null, sig: Float32Array.from({ length: SIG }, (_, i) => i / 7 - 80), box: null,
  width: 1280, height: 960, sent: true, kept: 1000 + id, url: 'blob:here', ...more,
});
const inFile = async (views) => JSON.parse(JSON.stringify(await picturesToText(views)));

test('a large picture, its close-up and its signature come back the same', async () => {
  const seen = { side: 'front', open: false, sure: true, pieces: ['peg'] };
  const views = [shot(2, { blob: jpeg(3_000_001), close: jpeg(70_000), at: { x: 0.25, y: 0.5 }, seen }), shot(3, { sent: false, added: true })];
  const saved = await inFile(views);
  assert.ok(!('url' in saved[0]));
  const back = await picturesFromText(saved, SIG, anyPicture);
  assert.deepEqual(back.map((v) => v.id), [2, 3]);
  for (const [i, v] of back.entries()) {
    assert.ok(v.sig instanceof Float32Array);
    assert.deepEqual(v.sig, views[i].sig);
    assert.equal(v.blob.type, 'image/jpeg');
    assert.ok(Buffer.from(await bytesOf(v.blob)).equals(await bytesOf(views[i].blob)));
  }
  assert.ok(Buffer.from(await bytesOf(back[0].close)).equals(await bytesOf(views[0].close)));
  assert.equal(back[1].close, null);
  assert.deepEqual([back[0].seen, back[0].at, back[0].sent, back[1].sent, back[1].added], [seen, { x: 0.25, y: 0.5 }, true, false, true]);
});

test('damaged pictures are left out, and the others stay', async () => {
  const [good, other] = await inFile([shot(1), shot(2)]);
  const damaged = [
    null, 'text', {}, { ...other, blob: '%%%' }, { ...other, blob: undefined }, { ...other, sig: good.blob }, { ...other, sig: undefined },
    { ...other, id: 'x' }, { ...other, kept: null }, { ...good },
  ];
  const back = await picturesFromText([good, ...damaged, other], SIG, anyPicture);
  assert.deepEqual(back.map((v) => v.id), [1, 2]);
  const unreadable = async () => { throw new Error('no picture'); };
  assert.deepEqual(await picturesFromText([good], SIG, unreadable), []);
  for (const none of [undefined, 'text', {}]) assert.deepEqual(await picturesFromText(none, SIG, anyPicture), []);
});
