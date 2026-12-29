// One bad request must not end the server, which may be saving a recording.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const home = mkdtempSync(path.join(tmpdir(), 'talk-cad-serve-'));
process.env.TALK_CAD_RECORDINGS = home;
const { serve } = await import('../scripts/serve.mjs');
const { MOST, SIPS } = await import('../scripts/to-jpeg.mjs');

const answer = async () => {};
answer.status = async () => {
  throw new Error('a mistake');
};
const server = await serve(0, answer);
const get = (where, init) => fetch(`http://localhost:${server.address().port}${where}`, init);
test.after(() => {
  server.close();
  rmSync(home, { recursive: true, force: true });
});

for (const [where, code] of [['/%', 400], ['/rec/%', 400], ['/claude', 500]]) {
  test(`${where} answers ${code} and the page is still served`, async () => {
    assert.equal((await get(where)).status, code);
    const page = await get('/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<html/i);
  });
}

test('a recording goes on being saved through bad requests', async () => {
  const post = async (where, body) => {
    const res = await get(where, { method: 'POST', body });
    assert.equal(res.status, 200, where);
    return res.json();
  };
  const { id, folder } = await post('/rec/new', '{}');
  await post(`/rec/${id}/write?file=events.ndjson&at=0`, 'before ');
  for (const where of ['/%', '/rec/%', `/rec/${id}/%`]) assert.equal((await get(where)).status, 400, where);
  await post(`/rec/${id}/write?file=events.ndjson&at=7`, 'after');
  assert.equal(readFileSync(path.join(folder, 'events.ndjson'), 'utf8'), 'before after');
});

const temporary = path.join(home, 'temporary');
mkdirSync(temporary);
process.env.TMPDIR = temporary; // where the server puts a photo while it converts it
const convert = (body, headers) => get('/jpeg', { method: 'POST', body, headers });
const sips = (...args) => execFileSync(SIPS, args, { encoding: 'utf8' });

test('an iPhone photo comes back as a JPEG of the same size', { skip: !existsSync(SIPS) && 'no sips here' }, async () => {
  const [heic, back] = ['photo.heic', 'back.jpg'].map((name) => path.join(home, name));
  sips('-s', 'format', 'heic', 'example/1.jpg', '--out', heic);
  const res = await convert(readFileSync(heic));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  writeFileSync(back, Buffer.from(await res.arrayBuffer()));
  const about = (file) => sips('-g', 'format', '-g', 'pixelWidth', '-g', 'pixelHeight', file).split('\n').slice(1);
  assert.deepEqual(about(back), about('example/1.jpg'));
  assert.deepEqual(readdirSync(temporary), []);
});

test('what cannot be converted gets an error, leaves no file behind and the page is still served', async () => {
  assert.equal((await convert('not a picture')).status, 422);
  assert.equal((await convert(Buffer.alloc(MOST + 1))).status, 413);
  assert.deepEqual(readdirSync(temporary), []);
  assert.equal((await get('/')).status, 200);
});

test('another website cannot have photos converted', async () => {
  assert.equal((await convert('not a picture', { Origin: 'http://example.com' })).status, 403);
});
