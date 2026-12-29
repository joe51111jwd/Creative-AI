// How long each sentence of a recording took to change the model, and how much of that
// went to Claude and to the rebuild. Several recordings stand side by side.
//   node scripts/delay.mjs recordings/<id> [recordings/<another>]
// The recording is only read: events.ndjson, and requests/ for the length of the prompts.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEvents } from './summary.mjs';

/** The middle and the worst of some numbers, or null when there are none. */
function spread(numbers) {
  if (!numbers.length) return null;
  const a = numbers.toSorted((x, y) => x - y);
  return { middle: (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2, worst: a.at(-1) };
}

/** Everything that led to an event, over any number of steps. */
function behind(event, byId) {
  const found = new Set();
  const todo = [event];
  while (todo.length) {
    const { cause, causes = [] } = todo.pop();
    for (const id of [cause, ...causes]) {
      if (found.has(id) || !byId.has(id)) continue;
      found.add(id);
      todo.push(byId.get(id));
    }
  }
  return found;
}

/** `prompts` has the length of each prompt by the `file` of its request. All times are in milliseconds. */
export function delays(events, prompts = new Map()) {
  const of = (type) => events.filter((e) => e.type === type);
  const byId = new Map(events.map((e) => [e.id, e]));
  const heard = of('heard');
  const builds = of('build');
  const waits = new Map();
  for (const build of builds) {
    const led = behind(build, byId);
    for (const h of heard) if (!waits.has(h.id) && build.t > h.t && led.has(h.id)) waits.set(h.id, build.t - h.t);
  }
  const answers = of('reply').flatMap((reply) => {
    const request = byId.get(reply.cause);
    return request?.type === 'request' ? [{ reply, request }] : [];
  });
  const tasks = Object.entries(Object.groupBy(answers, (a) => a.request.task)).map(([task, all]) => [task, {
    answers: all.length,
    first: spread(all.map((a) => a.reply.first_ms).filter(Boolean)), // 0 when no word ever came
    end: spread(all.map((a) => a.reply.ms)),
    prompt: spread(all.map((a) => prompts.get(a.request.file)).filter((n) => n !== undefined)),
    answer: spread(all.map((a) => (a.reply.text ?? '').length)),
  }]);
  return {
    first: builds.find((e) => e.steps)?.t ?? null,
    change: spread([...waits.values()]),
    heard: heard.length,
    unchanged: heard.length - waits.size,
    rebuild: spread(builds.map((e) => e.ms)),
    tasks: Object.fromEntries(tasks),
  };
}

async function promptLengths(dir, events) {
  const files = events.filter((e) => e.type === 'request' && e.file).map((e) => e.file);
  const read = await Promise.all(files.map(async (file) => {
    try {
      return [[file, JSON.parse(await readFile(path.join(dir, file), 'utf8')).prompt.length]];
    } catch {
      return []; // not kept, or cut off
    }
  }));
  return new Map(read.flat());
}

const seconds = (ms) => (ms / 1000).toFixed(1);
const both = (s, unit, show = Math.round) => (s ? `${show(s.middle)} / ${show(s.worst)}${unit}` : '-');

/** One column for each recording, given as [name, what `delays` found]. */
export function table(recordings) {
  const all = recordings.map(([, d]) => d);
  const row = (label, cell) => [label, ...all.map(cell)];
  const rows = [
    ['middle / worst', ...recordings.map(([name]) => name)],
    row('first model', (d) => (d.first === null ? '-' : `${seconds(d.first)} s`)),
    row('sentence to change', (d) => both(d.change, ' s', seconds)),
    row('sentences that changed nothing', (d) => `${d.unchanged} of ${d.heard}`),
    row('rebuild', (d) => both(d.rebuild, ' ms')),
  ];
  for (const task of new Set(all.flatMap((d) => Object.keys(d.tasks)))) {
    const about = (label, cell) => row(label, (d) => (d.tasks[task] ? cell(d.tasks[task]) : '-'));
    rows.push(
      about(`${task}: answers`, (a) => String(a.answers)),
      about('  first word', (a) => both(a.first, ' s', seconds)),
      about('  end of the answer', (a) => both(a.end, ' s', seconds)),
      about('  letters of the prompt', (a) => both(a.prompt, '')),
      about('  letters of the answer', (a) => both(a.answer, '')),
    );
  }
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((cell, i) => cell.padEnd(widths[i])).join('   ').trimEnd()).join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2).map((d) => path.resolve(d));
  if (!dirs.length) throw new Error('Name a recording: node scripts/delay.mjs recordings/<id> [recordings/<another>]');
  const found = await Promise.all(dirs.map(async (dir) => {
    const events = await readEvents(dir);
    if (!events.length) throw new Error(`There are no events in ${dir}`);
    return [path.basename(dir), delays(events, await promptLengths(dir, events))];
  }));
  console.log(table(found));
}
