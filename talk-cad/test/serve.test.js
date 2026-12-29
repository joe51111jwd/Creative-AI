// One bad request must not end the server, which may be saving a recording.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { request } from 'node:http';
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
// sips() below holds up this whole process, on a busy machine for longer than an idle connection is kept.
// The server would then drop the one that the next request has just been sent on.
server.keepAliveTimeout = 0;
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

test('the list of recordings names the part of each one whose project can be read', async () => {
  const block = { name: 'Stapler', features: [{ id: 'body' }] };
  const projects = {
    '20261201-100000': JSON.stringify({ part: block }),
    '20261201-110000': null,
    '20261201-120000': '{ "part": { "name": "Sta',
    '20261201-130000': JSON.stringify({ part: { ...block, features: [] } }),
    '20261201-140000': 'null',
  };
  const session = (id) => JSON.stringify({ id, started: '2026-12-01T10:00:00.000Z', finished: true });
  for (const [id, project] of Object.entries(projects)) {
    mkdirSync(path.join(home, id));
    writeFileSync(path.join(home, id, 'session.json'), session(id));
    if (project !== null) writeFileSync(path.join(home, id, 'project.json'), project);
  }
  const res = await get('/rec/list');
  assert.equal(res.status, 200);
  const listed = (await res.json()).filter(({ id }) => id in projects).map(({ id, part }) => [id, part]);
  assert.deepEqual(listed.reverse(), Object.keys(projects).map((id, i) => [id, i ? undefined : 'Stapler']));
  for (const id of Object.keys(projects)) assert.equal(readFileSync(path.join(home, id, 'session.json'), 'utf8'), session(id));
});

test('what the page says about the session reaches those started ahead, and nothing else does', async () => {
  const warmed = [];
  const own = await serve(0, Object.assign(async () => {}, { warm: (given) => warmed.push(given) }));
  try {
    for (const query of ['', '?real=0', '?real=1', '?real=no', '?ahead=5']) await fetch(`http://localhost:${own.address().port}/claude${query}`);
    assert.deepEqual(warmed.map(({ ready, real }) => [ready, real]), [[undefined, undefined], [undefined, false], [undefined, true], [undefined, undefined], [5, undefined]]);
  } finally {
    own.close();
  }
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

// A server whose answers are made up here: `refusals` holds an error code for each model that has none to give.
async function asked(body, refusals = {}, begun = '') {
  const models = [];
  const own = await serve(0, async ({ model, onText }) => {
    models.push(model);
    if (begun) onText(begun);
    if (refusals[model]) throw Object.assign(new Error(`no ${model}`), { code: refusals[model] });
    onText('done');
  });
  try {
    const res = await fetch(`http://localhost:${own.address().port}/ask`, { method: 'POST', body: JSON.stringify({ prompt: 'compare', images: [], effort: 'medium', ...body }) });
    return { models, status: res.status, by: res.headers.get('X-Model'), text: await res.text() };
  } catch (err) {
    return { models, err }; // the connection was cut
  } finally {
    own.close();
  }
}

test('a request goes to the model it names, and to the usual one when it names none', async () => {
  assert.deepEqual(await asked({ model: 'opus' }), { models: ['opus'], status: 200, by: 'opus', text: 'done' });
  assert.deepEqual(await asked({}), { models: ['sonnet'], status: 200, by: 'sonnet', text: 'done' });
});

test('a character split between two pieces of a request arrives whole', async () => {
  const prompt = 'a hole of Ø 8 mm';
  let got;
  const own = await serve(0, async (request) => {
    got = request.prompt;
    request.onText('done');
  });
  try {
    const body = Buffer.from(JSON.stringify({ prompt, images: [], effort: 'low' }));
    const middle = body.indexOf('Ø') + 1;
    await new Promise((resolve, reject) => {
      const req = request(`http://localhost:${own.address().port}/ask`, { method: 'POST' }, (res) => res.resume().on('end', resolve));
      req.on('error', reject);
      req.write(body.subarray(0, middle));
      setTimeout(() => req.end(body.subarray(middle)), 200); // or the two are read as one
    });
    assert.equal(got, prompt);
  } finally {
    own.close();
  }
});

test('a model that is not on the list is refused before anything is asked', async () => {
  for (const model of ['gpt', '--help', '', null, ['opus']]) {
    const { models, status, text } = await asked({ model });
    assert.deepEqual([models, status, JSON.parse(text).code], [[], 400, 'unknown_model'], String(model));
  }
});

for (const code of ['no_model', 'usage_limit']) {
  test(`the usual model answers when the chosen one fails with ${code}`, async () => {
    assert.deepEqual(await asked({ model: 'opus' }, { opus: code }), { models: ['opus', 'sonnet'], status: 200, by: 'sonnet', text: 'done' });
  });
}

test('there is only one more try, and only for a model that is not to be had', async () => {
  const both = await asked({ model: 'opus' }, { opus: 'usage_limit', sonnet: 'usage_limit' });
  assert.deepEqual([both.models, both.status, JSON.parse(both.text).code], [['opus', 'sonnet'], 502, 'usage_limit']);
  assert.deepEqual((await asked({ model: 'opus' }, { opus: 'signed_out' })).models, ['opus']);
  assert.deepEqual((await asked({}, { sonnet: 'usage_limit' })).models, ['sonnet']);
  const half = await asked({ model: 'opus' }, { opus: 'usage_limit' }, 'half');
  assert.deepEqual(half.models, ['opus'], 'part of an answer was already sent');
  assert.ok(half.err);
});
