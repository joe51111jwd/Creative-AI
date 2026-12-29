// A recording is moved to the Trash whole, or stays exactly where it is.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const base = mkdtempSync(path.join(tmpdir(), 'talk-cad-trash-'));
const [home, trash] = ['recordings', 'trash'].map((name) => path.join(base, name));
for (const dir of [home, trash]) mkdirSync(dir);
process.env.TALK_CAD_RECORDINGS = home;
process.env.TALK_CAD_TRASH = trash;
const { serve } = await import('../scripts/serve.mjs');
const server = await serve(0, async () => {});
test.after(() => {
  server.close();
  rmSync(base, { recursive: true, force: true });
});

const ID = '20261201-101500';
const post = (where, body = '') => fetch(`http://localhost:${server.address().port}/rec/${where}`, { method: 'POST', body });
const film = (dir, id) => readFileSync(path.join(dir, id, 'views/001.jpg'), 'utf8');
function make(id, what) {
  mkdirSync(path.join(home, id, 'views'), { recursive: true });
  writeFileSync(path.join(home, id, 'views/001.jpg'), what);
}

test('the folder arrives whole, and one of the same name does not overwrite it', async () => {
  make(ID, 'first');
  assert.equal((await post(`${ID}/trash`)).status, 200);
  assert.ok(!existsSync(path.join(home, ID)));
  assert.equal(film(trash, ID), 'first');
  make(ID, 'second');
  make(`${ID}-2`, 'another recording'); // its name is not given away
  assert.equal((await post(`${ID}/trash`)).status, 200);
  assert.deepEqual(readdirSync(trash).sort(), [ID, `${ID}-3`]);
  assert.deepEqual([film(trash, ID), film(trash, `${ID}-3`), film(home, `${ID}-2`)], ['first', 'second', 'another recording']);
});

test('a bad id, an unknown one and a mere look move nothing', async () => {
  const before = readdirSync(trash);
  for (const id of ['..', '%2e%2e', '..%2Ftrash', 'notes', '20200101-000000']) assert.notEqual((await post(`${id}/trash`)).status, 200, id);
  assert.equal((await fetch(`http://localhost:${server.address().port}/rec/${ID}-2/trash`)).status, 404);
  assert.deepEqual(readdirSync(trash), before);
  assert.ok(existsSync(path.join(home, `${ID}-2`)));
});

test('a recording under way is refused until it is finished, or quiet for 30 seconds', async (t) => {
  const begin = async () => (await (await post('new', '{}')).json()).id;
  const [done, cut] = [await begin(), await begin()];
  for (const id of [done, cut]) {
    assert.equal((await post(`${id}/trash`)).status, 409, 'just begun');
    await post(`${id}/write?file=events.ndjson&at=0`, '{}\n');
    const r = await post(`${id}/trash`);
    assert.equal(r.status, 409);
    assert.match((await r.json()).error, /still being written/);
    assert.ok(existsSync(path.join(home, id, 'events.ndjson')));
  }
  await post(`${done}/finish`, '{"seconds":1}');
  assert.equal((await post(`${done}/trash`)).status, 200);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 31000 });
  assert.equal((await post(`${cut}/trash`)).status, 200);
});

test('when the Trash cannot be used, everything stays and the answer says so', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.after(() => (process.env.TALK_CAD_TRASH = trash));
  writeFileSync(path.join(base, 'a-file'), '');
  make(ID, 'kept');
  for (const place of ['missing', 'a-file']) {
    process.env.TALK_CAD_TRASH = path.join(base, place);
    const r = await post(`${ID}/trash`);
    assert.equal(r.status, 500, place);
    assert.match((await r.json()).error, /^The Trash cannot be used: .+ Nothing was moved\.$/);
    assert.equal(film(home, ID), 'kept');
  }
  assert.ok(!existsSync(path.join(base, 'missing')));
});
