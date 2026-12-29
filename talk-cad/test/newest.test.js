// Which pictures of a recording come back when it is opened.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseViews, keptViews, madeFromWords, modelAfterStop, saidIn } from '../src/newest.js';

const view = (n, more) => ({ id: n * 10, t: n * 1000, type: 'view', view: n, file: `views/${n}.jpg`, ...more });
const seen = (n, side, more) => ({ type: 'seen', view: n, side, open: false, sure: true, pieces: ['body'], ...more });
const part = (n) => ({ type: 'part', file: `parts/${n}.json` });
const files = (...args) => chooseViews(...args).map((v) => v.file);

test('a side comes back once, as its best picture, from when it was first kept', () => {
  const box = [0.1, 0.2, 0.3, 0.4];
  const events = [view(1), view(2), seen(1, 'front'), view(3, { replaces: 1, box }), view(4, { replaces: 3, box }), view(2, { id: 99, again: true })];
  const views = chooseViews(events);
  assert.deepEqual(views.map((v) => [v.file, v.t]), [['views/2.jpg', 2000], ['views/4.jpg', 1000]]);
  assert.deepEqual(views[1].box, box);
  assert.equal(views[1].seen.side, 'front', 'what was seen in the one before it still holds');
});

test('the last that was seen in a picture counts', () => {
  const boxes = { body: [0, 0, 1, 1] };
  const [one, two, three] = chooseViews([
    view(1), view(2, { again: true, side: 'top' }), view(3),
    seen(1, 'back', { sure: false }), seen(null, 'left'), seen(1, 'front', { open: true, boxes }),
  ]);
  assert.deepEqual(one.seen, { side: 'front', open: true, sure: true, pieces: ['body'], boxes });
  assert.deepEqual(two.seen, { side: 'top', sure: true, pieces: [] }, 'known from the recording before it');
  assert.equal(three.seen, undefined);
});

const emptied = (numbers, cause = 50) => ({ type: 'line', cause, line: { empty: numbers } });
const request = { id: 50, type: 'request', file: 'requests/001.json' };
const requests = { 'requests/001.json': { pictures: [{ taken: null }, { taken: 10 }, { taken: 20 }] } };

test('pictures without the part stay away, also the better one of the same scene', () => {
  const events = [view(1), view(2), view(3), request, view(4, { replaces: 2 })];
  assert.deepEqual(files([...events, emptied([1, 2])], requests), ['views/3.jpg', 'views/4.jpg']);
  assert.deepEqual(files([...events, emptied([3, 9])], requests), ['views/1.jpg', 'views/3.jpg']);
  assert.deepEqual(files([...events, emptied([2], 51)], requests), ['views/1.jpg', 'views/3.jpg', 'views/4.jpg'], 'of a request that is not there');
  assert.deepEqual(files([...events, emptied([2])], { 'requests/001.json': null }), ['views/1.jpg', 'views/3.jpg', 'views/4.jpg']);
});

test('each part has only its own pictures', () => {
  const events = [view(1), part(1), view(2), view(3), part(2), view(4)];
  assert.deepEqual(files(events, {}, '1'), ['views/1.jpg']);
  assert.deepEqual(files(events, {}, '2'), ['views/2.jpg', 'views/3.jpg']);
  assert.deepEqual(files(events, {}, '3'), []);
  assert.deepEqual(files(events), ['views/4.jpg']);
});

test('what was said about the last part comes back without the commands', () => {
  const heard = (id, text) => ({ id, type: 'heard', text });
  const events = [heard(1, 'a cup'), part(1), heard(2, 'a hinge'), heard(3, 'show me the back'), { id: 4, type: 'command', cause: 3 }, heard(5, '')];
  assert.deepEqual(saidIn(events), [{ who: 'person', text: 'a hinge' }]);
  assert.deepEqual(saidIn([view(1)]), []);
});

test('a part is made from words alone when only the model was filmed', () => {
  const film = (name) => ({ type: 'film-start', film: name, file: `${name}-1.webm` });
  assert.equal(madeFromWords([film('model'), film('model')]), true);
  assert.equal(madeFromWords([film('model'), film('camera')]), false);
  assert.equal(madeFromWords([film('model'), view(1)]), false, 'a side of a real part was kept');
  assert.equal(madeFromWords([{ type: 'heard', text: 'a cup' }]), false, 'nothing is known without a film');
});

test('the newest 12 are fetched, and one that is missing is skipped', async (t) => {
  const started = '2026-01-02T03:04:05.000Z';
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const name = url.split('/file/')[1];
    asked.push(name);
    if (name === 'session.json') return Response.json({ started });
    if (name === 'requests/001.json') return Response.json(requests[name]);
    return name === 'views/9.jpg' ? new Response('', { status: 404 }) : new Response(name);
  });
  const events = [...Array.from({ length: 15 }, (_, i) => view(i + 1)), request, emptied([2])];
  const views = await keptViews('a', events);
  assert.deepEqual(await Promise.all(views.map((v) => v.blob.text())), [4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15].map((n) => `views/${n}.jpg`));
  assert.equal(views[0].kept, Date.parse(started) + 4000);
  assert.equal(asked.filter((name) => name.startsWith('views/')).length, 12);
});

test('a page closed after Stop gives the model that was finished after it, and a finished recording its own', async (t) => {
  const events = [{ type: 'model', part: 'models/001.json' }, { type: 'stop' }, { type: 'model', part: 'models/002.json' }];
  const files = { 'session.json': { finished: false }, 'models/001.json': { features: [1] }, 'models/002.json': { features: [1, 2] } };
  t.mock.method(globalThis, 'fetch', async (url) => Response.json(files[url.split('/file/')[1]]));
  assert.deepEqual(await modelAfterStop('x', events), files['models/002.json']);
  assert.equal(await modelAfterStop('x', events.slice(0, 2)), null);
  assert.equal(await modelAfterStop('x', events.slice(0, 1)), null);
  files['session.json'] = { finished: true };
  assert.equal(await modelAfterStop('x', events), null);
});
