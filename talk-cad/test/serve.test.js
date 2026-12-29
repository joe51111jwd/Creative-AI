// One bad request must not end the server, which may be saving a recording.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const home = mkdtempSync(path.join(tmpdir(), 'talk-cad-serve-'));
process.env.TALK_CAD_RECORDINGS = home;
const { serve } = await import('../scripts/serve.mjs');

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
