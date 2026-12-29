// What can be read back from a recording: the pictures of its part, and the model of one that was cut
// off. Only stopping writes project.json, but the model after each request is on disk by then.

const MOST_PICTURES = 12; // as many as are opened with a recording

export const recordingFile = (id, name) => `/rec/${encodeURIComponent(id)}/file/${name}`;
/** What is in this file of a recording, or null when it is missing or damaged. */
export const readJson = (id, name) => fetch(recordingFile(id, name)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
/** What a recording in the list is called: as the person typed it, else as the app named its part. */
export const nameOf = (session) => session.name || session.part || '';
export const hasSteps = (part) => part?.features?.length > 0;

/** Everything that happened, without the lines that were only half written. */
export async function readEvents(id) {
  const r = await fetch(recordingFile(id, 'events.ndjson'));
  return (r.ok ? await r.text() : '').split('\n').flatMap((l) => {
    try {
      return l ? [JSON.parse(l)] : [];
    } catch {
      return [];
    }
  });
}

/** The newest model in these events that can be read and has steps, or null. */
export async function newestModel(id, events) {
  const files = new Set(events.filter((e) => e.type === 'model' && typeof e.part === 'string').map((e) => e.part).reverse());
  for (const file of files) {
    const part = await readJson(id, file);
    if (hasSteps(part)) return part;
  }
  return null;
}

/** The model that was finished after Stop, when the page was closed before project.json was written again. */
export async function modelAfterStop(id, reading) {
  if ((await readJson(id, 'session.json'))?.finished !== false) return null;
  const events = await reading;
  const stop = events.findIndex((e) => e.type === 'stop');
  return stop < 0 ? null : newestModel(id, events.slice(stop));
}

const emptyLines = (events) => events.filter((e) => e.type === 'line' && Array.isArray(e.line?.empty));
const requestOf = (events, line) => events.find((e) => e.type === 'request' && e.id === line.cause)?.file;

/**
 * The kept sides that were still there at the end, in the order they were kept: { file, box, seen, t }.
 * `t` is when the side was first kept. `requests` holds what is in the request files, by name.
 * With `part`, those of the part that was finished as that number, and otherwise those of the last one.
 */
export function chooseViews(events, requests = {}, part = null) {
  const end = part ? events.findIndex((e) => e.type === 'part' && e.file === `parts/${part}.json`) : events.length;
  if (end < 0) return [];
  const begin = events.slice(0, end).findLastIndex((e) => e.type === 'part') + 1;
  const views = new Map(); // by number, so one that is listed again is there once
  const better = new Map(); // the number of a picture -> that of the one which took its place
  const numbers = new Map(); // the id of an event -> the number of its picture
  for (const { id, t, type, view, file, box, replaces, again, side } of events.slice(begin, end)) {
    if (type !== 'view' || typeof file !== 'string') continue;
    numbers.set(id, view);
    if (replaces < view) better.set(replaces, view);
    const before = views.get(view) ?? views.get(replaces);
    const known = again && side ? { side, sure: true, pieces: [] } : before?.seen; // what was seen in it is in an earlier recording
    views.set(view, { file, box, seen: known, t: before?.t ?? t });
  }
  // What was found in a picture holds for the one that took its place, as in the camera.
  const current = (view) => {
    while (better.has(view)) view = better.get(view);
    return view;
  };
  for (const { type, view, side, open, sure, pieces, boxes } of events) {
    const shot = type === 'seen' && views.get(current(view));
    if (shot) shot.seen = { side, open, sure, pieces: pieces ?? [], ...(boxes && { boxes }) };
  }
  for (const line of emptyLines(events)) {
    const pictures = requests[requestOf(events, line)]?.pictures ?? [];
    for (const n of line.line.empty) views.delete(current(numbers.get(pictures[n - 1]?.taken)));
  }
  return [...views].filter(([view]) => !better.has(view)).map(([, shot]) => shot);
}

/** The same, with what is in the request files read from that recording. */
export async function viewsOf(id, events, part) {
  const files = [...new Set(emptyLines(events).map((line) => requestOf(events, line)).filter(Boolean))];
  const requests = Object.fromEntries(await Promise.all(files.map(async (file) => [file, await readJson(id, file)])));
  return chooseViews(events, requests, part);
}

/** What was said about the last part, as talk. Commands to the app say nothing about the part. */
export function saidIn(events) {
  const commands = new Set(events.filter((e) => e.type === 'command').map((e) => e.cause));
  return events.slice(events.findLastIndex((e) => e.type === 'part') + 1)
    .filter((e) => e.type === 'heard' && e.text && !commands.has(e.id)).map(({ text }) => ({ who: 'person', text }));
}

/** Whether the part was made from words alone: the model was filmed, and no camera or kept side showed a real one. */
export function madeFromWords(events) {
  const films = events.filter((e) => e.type === 'film-start');
  return films.length > 0 && !films.some((e) => e.film === 'camera') && !events.some((e) => e.type === 'view');
}

/** The newest of those with their pictures, oldest side first: { blob, box, seen, kept }. One that is not on disk is left out. */
export async function keptViews(id, events, part) {
  const views = (await viewsOf(id, events, part)).slice(-MOST_PICTURES);
  if (!views.length) return [];
  const started = Date.parse((await readJson(id, 'session.json'))?.started) || Date.now() - events.at(-1).t;
  const found = await Promise.all(views.map(async ({ file, box, seen, t }) => {
    const blob = await fetch(recordingFile(id, file)).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
    return { blob, box, seen, kept: started + t };
  }));
  return found.filter((v) => v.blob).sort((a, b) => a.kept - b.kept);
}
