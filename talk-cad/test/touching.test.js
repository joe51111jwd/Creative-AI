// The look for pieces that run into each other on their way, with the real CAD worker behind the
// page's side of it. The worker runs in a thread of Node, which gets what a browser would give it.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Worker as Thread } from 'node:worker_threads';
import { createEngine } from '../src/engine.js';
import { buildPrompt } from '../src/prompt.js';

const BROWSER = `
  const { parentPort } = require('node:worker_threads');
  const { readFile } = require('node:fs/promises');
  globalThis.fetch = async (url) => new Response(await readFile(url));
  globalThis.postMessage = (data, move) => parentPort.postMessage(data, move);
  globalThis.onmessage = null;
  const early = [];
  const take = (data) => (globalThis.onmessage ? globalThis.onmessage({ data }) : early.push(data));
  parentPort.on('message', (list) => list.forEach(take));
  import(process.env.WORKER).then(() => early.forEach((data) => globalThis.onmessage({ data })));
`;

const log = []; // what the worker was asked, and what it answered
const threads = [];
globalThis.Worker = class {
  constructor(url) {
    const types = new Map();
    this.thread = new Thread(BROWSER, { eval: true, env: { ...process.env, WORKER: String(url) } });
    this.thread.on('message', (data) => {
      if (data.type === 'reply') log.push(`${types.get(data.id)} ${data.error ?? (data.out.stopped ? 'stopped' : 'done')}`);
      this.onmessage({ data });
    });
    this.thread.on('error', (err) => this.onerror(err));
    this.types = types;
    this.held = [];
    threads.push(this);
  }
  postMessage(msg) {
    this.types.set(msg.id, msg.type);
    log.push(msg.type);
    this.held.push(msg);
    // The newer build goes along with the look it is to end, or a busy machine may finish the look before it is sent.
    if (msg.type === 'touch' && this.onTouch) return this.onTouch();
    this.thread.postMessage(this.held.splice(0));
  }
  terminate() {
    return this.thread.terminate();
  }
};
after(() => Promise.all(threads.map((t) => t.terminate())));

const box = (id, group, at, [w, h], depth) => ({ id, type: 'extrude', ...(group && { group }), at, depth, shape: { kind: 'rect', w, h } });
const lid = (more = {}) => ({ id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 170, now: 0, ...more });
// Upright, the lid is free of the post behind it, which it meets a good way further on.
const part = (joint, features = []) => ({
  name: 'Case', params: {}, notes: [], joints: [joint],
  features: [box('case', '', [0, 0, 0], [60, 40], 20), box('top', 'lid', [0, 0, 20], [60, 40], 4), box('foot', '', [0, 45, 0], [10, 60], 5), box('stand', 'post', [0, 45, 5], [10, 6], 35), ...features],
});

const events = [];
let report;
const engine = createEngine({
  onBuilt(out) {
    report = { ...out };
    events.push(['built', out.problems.filter((p) => p.meets).length]);
  },
  onChecked(problems) {
    report.problems = [...report.problems, ...problems];
    events.push(['checked', problems.filter((p) => p.meets).length]);
  },
  onStatus: (m) => m.type === 'failed' && assert.fail(m.text),
});
const looked = async () => {
  for (const until = Date.now() + 60000; log.at(-1) !== 'touch done'; ) {
    assert.ok(Date.now() < until, log.join());
    await new Promise((ok) => setTimeout(ok, 5));
  }
};
const meets = () => report.problems.filter((p) => p.meets);

test('a newer build ends the look at once, and the next look gives the warning once, after the model shows', async () => {
  threads[0].onTouch = () => {
    threads[0].onTouch = null;
    engine.build(part(lid({ now: 10 })));
  };
  await engine.build(part(lid()));
  await engine.checked();
  await looked();
  assert.deepEqual(log, ['build', 'build done', 'check', 'check done', 'touch', 'build', 'touch stopped', 'build done', 'check', 'check done', 'pose', 'pose done', 'touch', 'touch done']);
  assert.deepEqual(events, [['built', 0], ['checked', 0], ['built', 0], ['checked', 0], ['checked', 1]]);
  assert.equal(meets().length, 1);
  assert.match(meets()[0].text, /^The lid runs into the post at \d+ degrees, its joint allows 170$/);
});

test('whoever waits for the whole look has the warning of the joint', async () => {
  engine.build(part(lid({ max: 169 })));
  await engine.lookedOver();
  assert.equal(log.at(-1), 'touch done');
  assert.equal(meets().length, 1);
  engine.build(part(lid()));
  await engine.lookedOver();
});

test('the warning is in the next request', () => {
  const line = JSON.stringify(buildPrompt({ part: part(lid()), report })).split('\\n').find((l) => l.startsWith('warning in '));
  assert.match(line ?? '', /lid_hinge.*: The lid runs into the post at \d+ degrees/);
});

test('moving the slider keeps the warning, and only a change to the way of the joint looks again', async () => {
  const text = meets()[0].text;
  const at = Number(/at (\d+)/.exec(text)[1]);
  for (const now of [40, 80]) {
    events.length = log.length = 0;
    await engine.build(part(lid({ now })));
    await engine.checked();
    await looked();
    assert.deepEqual(events, [['built', 1], ['checked', 0], ['checked', 0]]);
    assert.deepEqual(meets().map((p) => p.text), [text]);
  }
  events.length = log.length = 0;
  await engine.build(part(lid({ max: at })));
  await looked();
  assert.deepEqual(events[0], ['built', 0], 'the old answer no longer holds');
  assert.deepEqual(meets(), [], 'with its limit at that place the lid stays free');
});

test('pieces are tried in the order in which they move, and another order looks again', async () => {
  const unpack = (...moves) => ({
    ...part(),
    features: [box('case', '', [0, 0, -5], [60, 40], 5), box('tray', 'tray', [-5, 0, 0], [50, 36], 18), box('top', 'lid', [0, 0, 20], [60, 40], 4), box('front', 'lid', [28, 0, 0], [4, 40], 20)],
    joints: [lid({ at: [-30, 0, 24], axis: '-Y', max: 110 }), { id: 'tray_slide', type: 'slide', group: 'tray', axis: '+X', min: 0, max: 40, now: 0 }],
    ...(moves.length && { motion: { id: 'unpack', moves } }),
  });
  const [open, pull] = [{ joint: 'lid_hinge', to: 110, s: 1 }, { joint: 'tray_slide', to: 40, s: 1 }];
  const told = async (...moves) => {
    engine.build(unpack(...moves));
    await engine.lookedOver();
    assert.equal(log.at(-1), 'touch done');
    return meets().map((p) => p.text);
  };
  const hit = ['The tray runs into the lid at 6 mm, its joint allows 40'];
  assert.deepEqual(await told(), hit);
  assert.deepEqual(await told(open, pull), []);
  assert.deepEqual(await told(pull, open), hit);
});
