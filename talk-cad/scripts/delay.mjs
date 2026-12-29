// How long each sentence of a recording took to change the model, and how much of that
// went to Claude and to the rebuild. Several recordings stand side by side.
//   node scripts/delay.mjs recordings/<id> [recordings/<another>] [--list]
// With --list also every sentence, whether it asks for a change, its seconds and what made its first change.
// The recording is only read: events.ndjson, and requests/ for the length of the prompts.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { answersYesNo, lineReader, onlyFiller, readSizes } from '../src/model.js';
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

// Words that only point at something or announce showing it. "It", "again" and "back to that" are left out, as they may ask for something.
const POINTING = new RegExp(`\\b(?:${[
  "(?:i'm|i am|we're|we are) (?:just )?(?:trying to|going to|gonna) show(?: you)?", "(?:let me|let's|i'll|i will|i can|we can|you can|you'll) (?:just |now |also )?(?:see|show|look at)",
  '(?:going )?back to (?:this|that) (?:view|angle)', '(?:look at|see|show(?:ing)?) (?:it|you)', 'look(?:ing)? at', 'right (?:here|there)', '(?:this|that) (?:view|angle)',
  "(?:this|that|here|there)(?:'s| is)", '(?:these|those|here|there) are', '(?:here )?(?:we|you) have', 'like (?:this|that)', 'this', 'that', 'these', 'those', 'here', 'there', 'look', 'see', 'watch', 'showing',
].join('|')})(?![\\w'])`, 'g');

function onlyPoints(text) {
  const said = text.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
  const rest = said.replace(POINTING, ' ').trim();
  return rest !== said && (!rest || onlyFiller(rest));
}

// An answer in words only does not mean that nothing was asked for: "make it rounder" may get "How round?".
const NAMES_CHANGE = /\b(?:make|set|change|add|put|give|move|turn|remove|delete|get rid|take|cut|round|fix|need|needs|want|should|must|too|wrong|\w+er)\b/i;

/** Why a sentence asks for no change, or null when it asks for one or may do so. `ask` is Claude's last question before it. */
function asksNothing(heard, ask, events) {
  const { id, text } = heard;
  if (onlyFiller(text) && !answersYesNo(text, ask)) return 'remark';
  if (onlyPoints(text)) return 'pointing';
  const from = (e) => e.cause === id || Boolean(e.causes?.includes(id));
  const requests = events.filter((e) => e.type === 'request' && from(e));
  const led = (type) => events.some((e) => e.type === type && e.cause === id);
  if (led('command') && !led('edit') && !requests.length) return 'command';
  const sentences = new Set(events.filter((e) => e.type === 'heard').map((e) => e.id));
  const alone = ({ cause, causes = [] }) => [cause, ...causes].every((c) => c === id || !sentences.has(c));
  const inWords = (request) => {
    const lines = events.filter((e) => e.type === 'line' && e.cause === request.id);
    return lines.length > 0 && lines.every((l) => ['say', 'ask'].includes(l.result)) && events.some((e) => e.type === 'reply' && e.cause === request.id);
  };
  const named = NAMES_CHANGE.test(text) || readSizes(text).sizes.length > 0;
  return !named && requests.some(alone) && requests.every(inWords) ? 'answered in words' : null;
}

/** What made a build: the task of a request, or an edit or a command that needed none. */
function madeBy(build, byId) {
  for (let e = byId.get(build.cause); e; e = byId.get(e.cause)) {
    if (e.type === 'request') return e.task;
    if (e.type === 'edit' || e.type === 'command') return e.type;
  }
  return null;
}

const CHANGES_MODEL = ['param', 'feature', 'joint', 'tie', 'motion', 'remove', 'rename'];

function changesModel(text) {
  let found = false;
  lineReader((line) => (found ||= CHANGES_MODEL.some((key) => key in line))).push(text, true);
  return found;
}

/**
 * How long the finished answers to one task that were put aside waited before they went into the model, or null when none was.
 * One that began beside another request has no `overtaken`, only `landed`. An `overtaken` with another task than
 * its request is about the rebuild after the answer, which holds nothing back.
 */
function waiting(answers, events) {
  const waits = [];
  let never = 0;
  let notNeeded = 0;
  for (const { reply, request } of answers) {
    const about = (type) => events.find((e) => e.type === type && e.cause === request.id);
    const landed = about('landed');
    const overtaken = events.find((e) => e.type === 'overtaken' && e.cause === request.id && e.task === request.task);
    if (landed) waits.push(Math.max(0, landed.t - reply.t));
    else if (overtaken) {
      const replaced = about('dropped') || events.some((e) => e.type === 'request' && e.task === request.task && e.t > overtaken.t);
      if (replaced || !changesModel(reply.text ?? '')) notNeeded++;
      else never++;
    }
  }
  const all = waits.length + never + notNeeded;
  return all ? { all, wait: spread(waits), never, notNeeded } : null;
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
    for (const h of heard) if (!waits.has(h.id) && build.t > h.t && led.has(h.id)) waits.set(h.id, { wait: build.t - h.t, by: madeBy(build, byId) });
  }
  let ask = '';
  const sentences = events.flatMap((e) => {
    if (e.type === 'shown' && e.where === 'ask') ask = e.text;
    return e.type === 'heard' ? [{ text: e.text, nothing: asksNothing(e, ask, events), wait: null, by: null, ...waits.get(e.id) }] : [];
  });
  const asking = sentences.filter((s) => !s.nothing);
  const waited = (some) => some.map((s) => s.wait).filter((wait) => wait !== null);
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
    aside: waiting(all, events),
  }]);
  return {
    first: builds.find((e) => e.steps)?.t ?? null,
    change: spread(waited(sentences)),
    heard: heard.length,
    unchanged: heard.length - waits.size,
    asking: { change: spread(waited(asking)), heard: asking.length, unchanged: asking.length - waited(asking).length },
    askingNothing: heard.length - asking.length,
    sentences,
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
    row('asks for a change: to change', (d) => both(d.asking.change, ' s', seconds)),
    row('asks for a change: changed nothing', (d) => `${d.asking.unchanged} of ${d.asking.heard}`),
    row('asks for no change', (d) => `${d.askingNothing} of ${d.heard}`),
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
    if (!all.some((d) => d.tasks[task]?.aside)) continue;
    const put = (label, cell) => about(label, ({ aside }) => (aside ? cell(aside) : '-'));
    rows.push(
      put('  finished, then waited', (a) => both(a.wait, ' s', seconds)),
      put('  finished, never went in', (a) => `${a.never} of ${a.all}`),
      put('  finished, not needed', (a) => `${a.notNeeded} of ${a.all}`),
    );
  }
  return aligned(rows);
}

/** Every sentence of one recording, to check by eye which ones were taken to ask for a change. */
export function list(sentences) {
  return aligned([
    ['asks for', 'seconds', 'changed by', 'sentence'],
    ...sentences.map((s) => [s.nothing ? `none: ${s.nothing}` : 'change', s.wait === null ? '-' : seconds(s.wait), s.by ?? '-', s.text]),
  ]);
}

function aligned(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((cell, i) => cell.padEnd(widths[i])).join('   ').trimEnd()).join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { list: { type: 'boolean' } } });
  const dirs = positionals.map((d) => path.resolve(d));
  if (!dirs.length) throw new Error('Name a recording: node scripts/delay.mjs recordings/<id> [recordings/<another>] [--list]');
  const found = await Promise.all(dirs.map(async (dir) => {
    const events = await readEvents(dir);
    if (!events.length) throw new Error(`There are no events in ${dir}`);
    return [path.basename(dir), delays(events, await promptLengths(dir, events))];
  }));
  console.log(table(found));
  if (values.list) for (const [name, { sentences }] of found) console.log(`\n${name}\n${list(sentences)}`);
}
