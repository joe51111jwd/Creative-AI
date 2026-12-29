// Turns a session's raw events into SUMMARY.md (for people and agents) and
// summary.json (for programs). Works on unfinished recordings too.
//   node scripts/summary.mjs recordings/<id>
import { open, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const clock = (ms) => `${Math.floor(ms / 60000)}:${(ms / 1000 % 60).toFixed(1).padStart(4, '0')}`;
const short = (s, n = 110) => (String(s ?? '').length > n ? `${String(s).slice(0, n)}…` : String(s ?? '')).replace(/\s+/g, ' ');

// The pictures and seconds really in a film, counted from the file itself (MP4 only).
async function countFrames(file) {
  if (!file.endsWith('.mp4')) return null;
  const f = await open(file).catch(() => null);
  if (!f) return null;
  const at = async (pos, n) => {
    const b = Buffer.alloc(n);
    const { bytesRead } = await f.read(b, 0, n, pos);
    return b.subarray(0, bytesRead);
  };
  const boxes = function* (b, from = 0) {
    for (let p = from; p + 8 <= b.length; ) {
      const size = b.readUInt32BE(p);
      if (size < 8) return;
      yield [b.toString('latin1', p + 4, p + 8), b.subarray(p + 8, p + size)];
      p += size;
    }
  };
  try {
    const frames = {};
    let video = null;
    for (let pos = 0; ; ) {
      const head = await at(pos, 16);
      if (head.length < 8) break;
      const kind = head.toString('latin1', 4, 8);
      const size = head.readUInt32BE(0) === 1 && head.length === 16 ? Number(head.readBigUInt64BE(8)) : head.readUInt32BE(0);
      if (size < 8) break;
      if (kind === 'moov' || kind === 'moof') {
        for (const [name, box] of boxes(await at(pos, size), 8)) {
          const inside = Object.fromEntries([...boxes(box)].filter(([k]) => k !== 'trun'));
          if (name === 'trak' && box.includes('vide')) video = inside.tkhd.readUInt32BE(inside.tkhd[0] === 1 ? 20 : 12);
          if (name === 'traf') for (const [k, run] of boxes(box)) if (k === 'trun') frames[inside.tfhd.readUInt32BE(4)] = (frames[inside.tfhd.readUInt32BE(4)] ?? 0) + run.readUInt32BE(4);
        }
      }
      pos += size;
    }
    return frames[video] ?? null;
  } finally {
    await f.close();
  }
}

// What session.json says. When it is missing or damaged, the folder's name still tells when the recording began.
export async function readSession(dir) {
  const [, ...when] = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(path.basename(dir)) ?? [];
  const [year, month, ...rest] = when.map(Number);
  const known = when.length ? { id: path.basename(dir), started: new Date(year, month - 1, ...rest).toISOString() } : {};
  try {
    return { ...known, ...JSON.parse(await readFile(path.join(dir, 'session.json'), 'utf8')) };
  } catch {
    return known;
  }
}

export const readEvents = async (dir) => (await readFile(path.join(dir, 'events.ndjson'), 'utf8').catch(() => '')).split('\n').flatMap((l) => {
  try {
    return l ? [JSON.parse(l)] : [];
  } catch {
    return []; // the last line of a recording that was cut off
  }
});

// `views` has the file of each kept picture by its number.
export const describe = (e, replaced = null, views = new Map()) => ({
  heard: () => `${e.via === 'typed' ? 'Typed' : 'Heard'} "${short(e.text)}"`,
  mark: () => 'PROBLEM MARKED',
  side: () => `${e.by === 'earlier' ? 'Seen before this recording' : 'Showing'}: ${e.side}`,
  view: () => (e.again ? `Went on with a side kept before this recording (${e.file})` : `Kept a picture of a new side (${e.file})`),
  seen: () => `Claude saw the ${e.side} in picture ${e.picture}${views.has(e.view) ? ` (${views.get(e.view)})` : ''}, ${e.open ? 'open' : 'closed'}${e.sure ? '' : ', not sure'}`,
  request: () => `${e.sent ? 'Asked Claude' : 'Would have asked Claude'} to ${e.task}${e.piece ? ` ${e.piece}` : ''}, with ${e.pictures} pictures (${e.file})`,
  reply: () => `Claude finished in ${(e.ms / 1000).toFixed(1)} s`,
  line: () => `Claude: ${short(JSON.stringify(e.line))}${e.result === 'error' ? ` REJECTED: ${e.error}` : e.result === 'outdated' ? ' LEFT OUT: a later sentence has changed that' : ''}`,
  build: () => `Model rebuilt in ${Math.round(e.ms)} ms: ${e.steps} steps${e.problems?.length ? `, PROBLEMS: ${short(JSON.stringify(e.problems))}` : ''}`,
  check: () => `Looked for parts that stick out in ${Math.round(e.ms)} ms${e.problems.length ? `, PROBLEMS: ${short(JSON.stringify(e.problems))}` : ''}`,
  model: () => `Model after this answer (${e.file})${replaced === null ? '' : `, but this picture was replaced at \`${clock(replaced)}\``}`,
  touch: () => `Looked for pieces that run into each other in ${Math.round(e.ms)} ms${e.problems.length ? `, PROBLEMS: ${short(JSON.stringify(e.problems))}` : ''}`,
  kept: () => `Kept the earlier model: ${e.before.errors} errors and ${e.before.warnings} warnings before the check, ${e.after.errors} and ${e.after.warnings} after`,
  judged: () => `Claude judged which model matches the pictures better: ${e.better}${e.kept ? ', so the earlier one was kept' : ''}`,
  overtaken: () => `Put aside for new words: ${e.task}`,
  dropped: () => `Dropped the late ${e.task}: ${e.why}`,
  edit: () => `Changed on the spot: ${short(JSON.stringify(e.line))}`,
  command: () => `Command: ${e.text}`,
  shown: () => `Page ${e.where === 'ask' ? 'asked' : 'said'} "${short(e.text)}"`,
  press: () => `Pressed ${e.label || e.control}`,
  error: () => `ERROR in ${e.where}: ${short(e.text)}`,
}[e.type]?.());

export async function summarize(dir) {
  const session = await readSession(dir);
  const events = await readEvents(dir);
  const of = (type) => events.filter((e) => e.type === type);
  // The first second holds start-up, the last may be cut short.
  const stats = of('stats').slice(1);
  const names = [...new Set(stats.flatMap((e) => Object.keys(e.per_second)))];
  const seconds = session.seconds ?? (events.at(-1)?.t ?? 0) / 1000;
  const fps = stats.map((e) => e.camera_fps ?? 0);
  const ends = Object.fromEntries(of('film-end').map((e) => [e.file, e.t]));
  // When the page drew each camera frame, to hold against what reached the disk.
  const drawn = (await readFile(path.join(dir, 'frames.csv'), 'utf8').catch(() => '')).split('\n').slice(1).filter(Boolean).map((l) => Number(l.split(',')[1]));
  const filmed = !of('film-start').length || of('film-start').some((e) => e.film === 'camera');
  const films = await Promise.all(of('film-start').map(async (e) => {
    const frames = await countFrames(path.join(dir, e.file));
    const end = ends[e.file] ?? seconds * 1000;
    const long = (end - e.t) / 1000;
    const shown = e.film === 'camera' ? drawn.filter((t) => t >= e.t && t <= end).length : null;
    return { file: e.file, starts_ms: e.t, size: [e.width, e.height], seconds: +long.toFixed(1), frames, fps: frames && long > 0 ? +(frames / long).toFixed(1) : null, shown };
  }));
  const stills = of('still');
  const near = (t) => stills.reduce((a, b) => (Math.abs(b.taken - t) < Math.abs((a?.taken ?? Infinity) - t) ? b : a), null)?.file ?? null;
  // In older recordings two answers could share a file, and the later one won.
  const replaced = (file, t) => of('model').findLast((e) => e.t > t && e.file === file)?.t ?? null;
  // What was said around each mark, and what the person was looking at.
  const marks = of('mark').map((m) => {
    const before = (type) => of(type).findLast((e) => e.t <= m.t);
    const model = before('model');
    const request = before('request');
    const build = before('build');
    const check = before('check'); // its warnings are about the build before it
    return {
      t: m.t,
      still: near(m.t),
      words: of('heard').filter((e) => e.t >= m.t - 15000 && e.t <= m.t + 5000).map((e) => ({ t: e.t, text: e.text })),
      model: model?.file ?? null,
      model_replaced: model ? replaced(model.file, m.t) : null,
      request: request ? { file: request.file, task: request.task, sent: request.sent, answered: of('reply').some((e) => e.cause === request.id && e.t <= m.t) } : null,
      problems: [...(build?.problems ?? []), ...(check?.t >= build?.t ? check.problems : [])],
    };
  });
  // Which sides Claude recognised, and which kept pictures it never named.
  const views = new Map(of('view').map((e) => [e.view, e.file]));
  const seen = of('seen').map((e) => ({ t: e.t, side: e.side, sure: e.sure, picture: e.picture, file: views.get(e.view) ?? null }));
  const named = new Set(seen.map((e) => e.file));
  const sides = {
    seen: Object.values(Object.groupBy(seen, (e) => e.side)).map((all) => all.find((e) => e.sure) ?? all[0]),
    unnamed: of('view').filter((e) => !e.side && !named.has(e.file)).map((e) => ({ t: e.t, file: e.file, replaced_by: of('view').find((v) => v.replaces !== undefined && v.replaces === e.view)?.file ?? null })),
  };
  const files = {};
  for (const f of await readdir(dir, { recursive: true })) {
    const s = await stat(path.join(dir, f)).catch(() => null); // session.json's stand-in may be gone again
    if (!s?.isFile()) continue;
    const key = f.includes(path.sep) ? `${f.split(path.sep)[0]}/` : f;
    files[key] = { count: (files[key]?.count ?? 0) + 1, bytes: (files[key]?.bytes ?? 0) + s.size };
  }
  const sharpest = Object.values(Object.groupBy(stills, (e) => Math.floor(e.taken / 5000))).map((g) => g.toSorted((a, b) => b.sharp - a.sharp)[0]);
  const last = stats.at(-1) ?? {};
  const out = {
    id: path.basename(dir), name: session.name ?? '', seconds: +seconds.toFixed(1),
    camera: { size: last.size ?? null, fps: +mean(fps).toFixed(1), slowest_second: fps.length ? Math.min(...fps) : null, discarded: last.camera?.discarded ?? null },
    per_second: Object.fromEntries(names.map((n) => [n, +mean(stats.map((e) => e.per_second[n] ?? 0)).toFixed(2)])),
    screen_fps: +mean(stats.map((e) => e.screen_fps)).toFixed(1),
    silent_seconds: stats.filter((e) => e.mic !== null && e.mic < 0.002).length,
    events: Object.fromEntries(Object.entries(Object.groupBy(events, (e) => e.type)).map(([k, v]) => [k, v.length])),
    films,
    marks,
    sides,
    files,
  };
  await writeFile(path.join(dir, 'summary.json'), `${JSON.stringify(out, null, 2)}\n`);

  // What led to what, indented under its cause.
  const kids = Map.groupBy(events.filter((e) => e.cause), (e) => e.cause);
  const known = new Set(events.map((e) => e.id));
  const story = [];
  const tell = (e, depth) => {
    const text = describe(e, e.type === 'model' ? replaced(e.file, e.t) : null, views);
    if (text) story.push(`${'  '.repeat(depth)}- \`${clock(e.t)}\` #${e.id} ${text}`);
    for (const k of kids.get(e.id) ?? []) tell(k, depth + (text ? 1 : 0));
  };
  events.filter((e) => !e.cause || !known.has(e.cause)).forEach((e) => tell(e, 0));
  const list = (items) => (items.length ? items.map((x) => `- ${x}`).join('\n') : '- none');
  const aboutMark = (m) => [
    `\`${clock(m.t)}\` see ${m.still ?? 'no still'}`,
    m.words.length && `Words: ${m.words.map((w) => `\`${clock(w.t)}\` "${short(w.text, 300)}"`).join(', ')}`,
    `Model: ${m.model ?? 'nothing built yet'}${m.model_replaced ? ` (this picture was replaced at \`${clock(m.model_replaced)}\`, after the mark)` : ''}`,
    m.request && `Last request: ${m.request.task} (${m.request.file}), ${!m.request.sent ? 'written down but not sent' : m.request.answered ? 'answered by then' : 'not answered by then'}`,
    m.problems.length && `Build problems: ${m.problems.map((p) => `${p.id ?? 'whole part'}: ${short(p.text)}`).join('; ')}`,
  ].filter(Boolean).join('\n  - ');
  await writeFile(path.join(dir, 'SUMMARY.md'), `# ${out.name || 'Recording'} ${out.id}

${session.finished ? '' : 'This recording was cut off; everything up to the last second is here.\n\n'}${session.notes ? `**What the person said afterwards:** ${session.notes}\n\n` : ''}- Length: ${out.seconds} s
- Camera: ${filmed ? `${out.camera.size?.join(' × ') ?? 'unknown'} at ${out.camera.fps} frames a second (slowest second ${out.camera.slowest_second})` : 'none was filmed'}
${films.map((f) => `- ${f.file}: ${f.size.join(' × ')}, ${f.seconds} s${f.frames ? `, ${f.frames} frames on disk, ${f.fps} a second` : ''}${f.frames !== null && f.frames < f.shown * 2 / 3 ? `\n  - **PROBLEM: this film is jerky.** It holds only ${f.frames} of the ${f.shown} camera frames the page showed, so quick movements are missing` : ''}`).join('\n')}
- Each second: ${Object.entries(out.per_second).map(([k, v]) => `${v} ${k}`).join(', ') || 'nothing counted'}
- Seconds with no sound at all: ${out.silent_seconds}
- App version: ${session.app?.commit ?? 'unknown'}${session.app?.edited ? ' with local edits' : ''}

## Problems the person marked
${list(marks.map(aboutMark))}

## Sides Claude saw
${list(sides.seen.map((e) => `${e.side}: ${e.sure ? 'first seen for sure' : 'never for sure, first guessed'} at \`${clock(e.t)}\` in ${e.file ?? `picture ${e.picture}, which was not kept`}`))}

Kept pictures it named no side for:
${list(sides.unnamed.map((e) => `\`${clock(e.t)}\` ${e.file}${e.replaced_by ? `, replaced by ${e.replaced_by}` : ''}`))}
${seen.length || !filmed ? '' : '\nThis recording notes no side at all. Recordings from before the app noted them look the same.\n'}
## Errors
${list(of('error').map((e) => `\`${clock(e.t)}\` ${e.where}: ${short(e.text)}`))}

## Sharpest still in each five seconds
${list(sharpest.map((e) => `\`${clock(e.taken)}\` ${e.file}`))}

## What led to what
${story.join('\n') || '- nothing'}

## Files
${list(Object.entries(files).map(([k, v]) => `${k} ${v.count > 1 ? `${v.count} files, ` : ''}${(v.bytes / 1e6).toFixed(2)} MB`))}

RECORDINGS.md in the app's folder explains every file.
`);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await summarize(path.resolve(process.argv[2])), null, 2));
