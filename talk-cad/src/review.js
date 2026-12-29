// Plays a recording back: camera and screen in step, every event on a timeline,
// and for any event, what caused it and what it caused.
import { fileName } from './model.js';
import { hasSteps, nameOf, newestModel, readEvents, readJson, recordingFile, viewsOf } from './newest.js';
import { keepNotes } from './notes.js';

const $ = (id) => document.getElementById(id);
const make = (tag, text) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text });
const date = (s) => new Date(s.started).toLocaleString();
const title = (s) => [nameOf(s), date(s)].filter(Boolean).join(' · ');

const NONE = 'There are no recordings yet.';
const GONE = 'That recording is not here any more. Pick another one above.';
const STOPPED = 'Talk CAD has stopped on this computer. Open start.command again, then reload this page.';
/** Shows this sentence in place of the recording, and never returns: nothing below it can work without one. */
function stop(why) {
  $('missing').replaceChildren(`${why} `, Object.assign(make('a', 'Back to Talk CAD'), { href: './' }));
  $('missing').hidden = false;
  $('which').hidden = why !== GONE;
  $('which').selectedIndex = -1; // with none chosen, picking the first one is a change too
  for (const part of document.querySelectorAll('.films, .transport, #track, .below')) part.hidden = true;
  return new Promise(() => {});
}
const list = await fetch('/rec/list').then((r) => (r.ok ? r.json() : null)).catch(() => null) ?? await stop(STOPPED);
if (!list.length) await stop(NONE);
const id = new URLSearchParams(location.search).get('id') ?? list[0].id;
$('which').replaceChildren(...list.map((s) => new Option(title(s), s.id, false, s.id === id)));
$('which').onchange = () => (location.search = `?id=${$('which').value}`);
const session = list.find((s) => s.id === id) ?? await stop(GONE); // the list also knows a recording whose session.json is damaged
const file = (name) => recordingFile(id, name);
const clock = (ms) => `${Math.floor(ms / 60000)}:${((ms / 1000) % 60).toFixed(1).padStart(4, '0')}`;

const LANES = [
  ['Words', ['heard']], ['You pressed or showed', ['press', 'side', 'mark']], ['Stills, taller is sharper', ['still']], ['New sides kept', ['view', 'seen']],
  ['Asked of Claude', ['request', 'reply']], ['Claude’s lines', ['line', 'edit']], ['Model rebuilt', ['build', 'check', 'pose', 'touch', 'model', 'kept', 'judged']], ['Errors', ['error']],
];
const WORDS = {
  words: (e) => `Speech recognised: ${e.text}`,
  heard: (e) => `${e.via === 'typed' ? 'Typed' : 'Heard'}: ${e.text}`,
  mark: () => 'Problem marked',
  side: (e) => `${e.by === 'earlier' ? 'Seen before this recording' : 'Showing'}: ${e.side}`,
  press: (e) => `Pressed ${e.label || e.control}`,
  view: (e) => `${e.again ? 'Side kept before this recording' : 'New side kept'}, ${e.width} × ${e.height}`,
  seen: (e) => `Claude saw the ${e.side} in picture ${e.picture}${views.has(e.view) ? ` (${views.get(e.view)})` : ''}, ${e.open ? 'open' : 'closed'}${e.sure ? '' : ', not sure'}`,
  request: (e) => `${e.sent ? 'Asked Claude' : 'Would have asked Claude'} to ${{ rough: 'rough out a first shape', words: 'act on the words', quick: 'put in a quick stand-in', fill: 'work the pictures in', look: 'model what it sees', talk: 'act on the words', check: 'compare with the part', repair: 'repair a step', judge: 'say which model matches better', piece: `work out one piece (${e.piece})` }[e.task] ?? e.task}, ${e.pictures} pictures`,
  reply: (e) => `Claude finished in ${(e.ms / 1000).toFixed(1)} s`,
  line: (e) => `Claude: ${JSON.stringify(e.line)}`,
  edit: (e) => `Changed on the spot: ${JSON.stringify(e.line)}`,
  command: (e) => `Command: ${e.text}`,
  build: (e) => `Model rebuilt in ${Math.round(e.ms)} ms, ${e.steps} steps${e.problems?.length ? `, ${e.problems.length} problems` : ''}`,
  check: (e) => `Looked for parts that stick out in ${Math.round(e.ms)} ms${e.problems.length ? `, ${e.problems.length} problems` : ''}`,
  model: (e) => {
    // In older recordings two answers can share a file, and the later one wins.
    const later = events.findLast((x) => x.type === 'model' && x.t > e.t && x.file === e.file);
    return `Model after this answer${later ? `, but this picture was replaced at ${clock(later.t)}` : ''}`;
  },
  pose: (e) => `Looked for pieces that are in each other as they stand in ${Math.round(e.ms)} ms${e.problems.length ? `, ${e.problems.map((p) => p.text).join(' ')}` : ''}`,
  touch: (e) => `Looked for pieces that run into each other in ${Math.round(e.ms)} ms${e.problems.length ? `, ${e.problems.length} problems` : ''}`,
  kept: (e) => `Kept the earlier model: ${e.before.errors} errors and ${e.before.warnings} warnings before the check, ${e.after.errors} and ${e.after.warnings} after`,
  judged: (e) => `Claude judged which model matches the pictures better: ${e.better}${e.kept ? ', so the earlier one was kept' : ''}`,
  overtaken: (e) => `Put aside for ${e.by ?? 'new words'}: ${e.task}`,
  dropped: (e) => `Dropped the late ${e.task}: ${e.why}`,
  shown: (e) => `Page showed: ${e.text}`,
  error: (e) => `Error in ${e.where}: ${e.text}`,
  mic: (e) => `Mic ${e.state}${e.reason ? ` (${e.reason})` : ''}`,
};

// ---------- the notes ----------

// Before the rest is read, so that nothing typed meanwhile is written over.
$('name').value = session.name ?? '';
$('notes').value = session.notes ?? '';
const { save, follow, leave } = keepNotes(id, {
  form: $('about'), name: $('name'), notes: $('notes'), said: $('noted'),
  onSaved(about) {
    Object.assign(session, about);
    entitle();
    const entry = [...$('which').options].find((o) => o.value === id);
    if (entry) entry.text = title(session);
  },
});
$('which').onchange = async () => {
  const next = $('which').value;
  if (await save()) location.search = `?id=${next}`;
  else $('which').value = id;
};
document.querySelector('header').addEventListener('click', (e) => {
  const link = e.target.closest('a');
  if (link && !link.download) follow(e, link);
});
addEventListener('pagehide', leave);

// ---------- the recording ----------

// The folder can be removed, or the server stopped, after the list was read.
const [summary, events] = await Promise.all([
  fetch(`/rec/${id}/summary`).then((r) => (r.ok ? r.json() : stop(r.status === 404 ? GONE : STOPPED))),
  readEvents(id),
]).catch(() => stop(STOPPED));
const byId = new Map(events.map((e) => [e.id, e]));
const views = new Map(events.filter((e) => e.type === 'view').map((e) => [e.view, e.file]));
const length = Math.max(1, summary.seconds * 1000);
function entitle() {
  const name = nameOf(session);
  $('title').replaceChildren(name || date(session), ...(name ? [' ', make('small', date(session))] : []));
  document.title = `${title(session)} · Talk CAD`;
}
entitle();
const filmed = events.some((e) => e.type === 'film-start' && e.film === 'camera');
$('facts').textContent = [
  ...(filmed ? [`Camera ${summary.camera.size?.join(' × ') ?? ''} at ${summary.camera.fps} frames a second`, `${summary.per_second.stills ?? 0} stills a second`, `${summary.events.view ?? 0} sides kept`] : ['No camera']),
  `${summary.events.request ?? 0} requests`,
  ...(session.finished ? [] : ['cut off early']),
].join(' · ');

// A recording that ended without a shape has a project.json too, with no steps in it.
const project = summary.files['project.json'] && await readJson(id, 'project.json');
$('open-model').href = `./?open=${id}`;
$('open-model').hidden = !hasSteps(project?.part) && !await newestModel(id, events);
$('build-model').href = `./?build=${id}`;
$('build-model').hidden = !$('open-model').hidden || !(await viewsOf(id, events)).length;
$('open-model').after(...events.filter((e) => e.type === 'part').map((e) => Object.assign(document.createElement('a'), {
  className: 'button', href: `./?open=${id}&part=${/\d+/.exec(e.file)[0]}`, textContent: `Open ${e.name}`,
})));
for (const format of ['step', 'stl']) {
  const a = $(`save-${format}`);
  a.href = file(`model.${format}`);
  a.download = fileName(project?.part, format);
  a.hidden = !summary.files[`model.${format}`];
}

// ---------- playing ----------

const films = (name) => events.filter((e) => e.type === 'film-start' && e.film === name);
const players = [[$('camera'), films('camera')], [$('screen'), [...films('screen'), ...films('model')]]];
// Made from words alone: the sound is with the 3D view then.
$('camera').hidden = !filmed;
$('screen').muted = filmed;
let now = 0;
let playing = false;
let picked = null;

function place() {
  for (const [video, all] of players) {
    const film = all.findLast((f) => f.t <= now) ?? all[0];
    if (!film) continue;
    if (video.dataset.file !== film.file) {
      video.dataset.file = film.file;
      video.src = file(film.file);
    }
    const at = Math.max(0, (now - film.t) / 1000);
    if (Math.abs(video.currentTime - at) > (playing ? 0.25 : 0.004)) video.currentTime = at;
    video.playbackRate = Number($('speed').value);
    if (playing && video.paused && !video.ended) video.play().catch(() => {});
    if (!playing && !video.paused) video.pause();
  }
}
function go(ms) {
  now = Math.min(length, Math.max(0, ms));
  place();
  show();
}
let before = performance.now();
function tick(t) {
  const step = t - before;
  before = t;
  if (playing) {
    if (!$('camera').seeking || !players[0][1].length) now = Math.min(length, now + step * Number($('speed').value));
    if (now >= length) toggle();
    place();
    show();
  }
  requestAnimationFrame(tick);
}
function toggle() {
  playing = !playing;
  if (playing && now >= length) go(0);
  $('play').textContent = playing ? 'Pause' : 'Play';
  place();
}

// ---------- the timeline ----------

const track = $('track');
const LEFT = 170;
const laneOf = new Map(LANES.flatMap(([, types], i) => types.map((t) => [t, i])));
const sharpest = Math.max(1, ...events.filter((e) => e.type === 'still').map((e) => e.sharp));
let drawn = null;
function backdrop() {
  const [w, h] = [track.clientWidth, track.clientHeight];
  const c = document.createElement('canvas');
  c.width = track.width = w * devicePixelRatio;
  c.height = track.height = h * devicePixelRatio;
  const g = c.getContext('2d');
  g.scale(devicePixelRatio, devicePixelRatio);
  const lane = h / LANES.length;
  g.font = '500 14px "Barlow Semi Condensed", sans-serif';
  g.textBaseline = 'middle';
  LANES.forEach(([name], i) => {
    g.fillStyle = i % 2 ? '#0b1a4530' : '#0b1a4560';
    g.fillRect(0, i * lane, w, lane);
    g.fillStyle = '#fff';
    g.fillText(name, 12, (i + 0.5) * lane);
  });
  for (const e of events) {
    const i = laneOf.get(e.type);
    if (i === undefined) continue;
    const x = LEFT + (e.t / length) * (w - LEFT - 8);
    const tall = e.type === 'still' ? Math.max(1, (e.sharp / sharpest) * (lane - 4)) : lane - 6;
    g.fillStyle = e.type === 'mark' || e.type === 'error' || e.result === 'error' || e.problems?.length ? '#ff7440' : '#fff';
    const wide = e.type === 'reply' ? 2 : e.type === 'still' ? 1.5 : 3;
    g.fillRect(x, (i + 1) * lane - 3 - tall, wide, tall);
  }
  drawn = c;
}
function drawTrack() {
  if (!drawn) return;
  const g = track.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, track.width, track.height);
  g.drawImage(drawn, 0, 0);
  g.scale(devicePixelRatio, devicePixelRatio);
  g.fillStyle = '#ff5b1f';
  g.fillRect(LEFT + (now / length) * (track.clientWidth - LEFT - 8) - 1, 0, 2, track.clientHeight);
}
function hit(ev) {
  const r = track.getBoundingClientRect();
  const x = ev.clientX - r.left;
  const at = ((x - LEFT) / (r.width - LEFT - 8)) * length;
  const lane = Math.floor(((ev.clientY - r.top) / r.height) * LANES.length);
  const near = events.filter((e) => laneOf.get(e.type) === lane).reduce((a, b) => (Math.abs(b.t - at) < Math.abs((a?.t ?? Infinity) - at) ? b : a), null);
  if (near && Math.abs(near.t - at) < (length / r.width) * 7) pick(near);
  else go(at);
}
track.onpointerdown = (e) => {
  track.setPointerCapture(e.pointerId);
  hit(e);
};
track.onpointermove = (e) => e.buttons && go(((e.offsetX - LEFT) / (track.clientWidth - LEFT - 8)) * length);

// ---------- what happened ----------

const rows = events.filter((e) => WORDS[e.type] && e.type !== 'words').map((e) => {
  const b = document.createElement('button');
  const t = document.createElement('time');
  t.textContent = clock(e.t);
  const text = document.createElement('span');
  text.textContent = WORDS[e.type](e).slice(0, 240);
  b.className = e.type === 'mark' || e.type === 'error' || e.result === 'error' ? 'bad' : '';
  b.append(t, text);
  b.onclick = () => pick(e);
  return { e, b };
});
$('story').append(...rows.map((r) => r.b));

let current = null;
function show() {
  $('clock').textContent = clock(now);
  drawTrack();
  const row = picked ? rows.find((r) => r.e === picked) : rows.findLast((r) => r.e.t <= now);
  if (row === current) return;
  current?.b.removeAttribute('aria-current');
  current = row;
  if (!row) return;
  row.b.setAttribute('aria-current', 'true');
  const [box, el] = [$('story').getBoundingClientRect(), row.b.getBoundingClientRect()];
  if (el.top < box.top || el.bottom > box.bottom) $('story').scrollTop += el.top - box.top - box.height / 3;
  if (!playing || row.e.type !== 'press') detail(row.e);
}
function pick(e) {
  picked = e;
  go(e.t);
  detail(e);
  picked = null;
}

function link(e) {
  const p = make('p');
  const b = make('button', `${clock(e.t)}  ${(WORDS[e.type]?.(e) ?? e.type).slice(0, 130)}`);
  b.onclick = () => pick(e);
  p.append(b);
  return p;
}
function picture(name, text) {
  const f = make('figure');
  f.append(Object.assign(new Image(), { src: file(name), alt: text, loading: 'lazy' }), make('figcaption', text));
  return f;
}
let shown = null;
async function detail(e) {
  if (shown === e) return;
  shown = e;
  const out = [make('h2', WORDS[e.type]?.(e).slice(0, 200) ?? e.type)];
  const up = [];
  for (let c = byId.get(e.cause); c && up.length < 8; c = byId.get(c.cause)) up.unshift(c);
  if (up.length) out.push(make('h2', 'Because of'), ...up.map(link));
  const down = events.filter((x) => x.cause === e.id || x.causes?.includes(e.id) || x.also?.includes(e.id));
  if (down.length) out.push(make('h2', 'It led to'), ...down.slice(0, 40).map(link));
  if (e.file?.endsWith('.jpg')) out.push(picture(e.file, e.file));
  if (e.type === 'seen' && views.has(e.view)) out.push(picture(views.get(e.view), views.get(e.view)));
  if (e.type === 'request') {
    const r = await readJson(id, e.file);
    if (shown !== e) return;
    if (r) out.push(make('h2', 'The pictures'), ...r.pictures.map((p) => picture(p.file, p.text)), make('h2', 'The exact message'), make('pre', r.prompt));
  }
  const { part, ...rest } = e;
  out.push(make('h2', 'Everything recorded'), make('pre', JSON.stringify(rest, null, 2)));
  // A build event holds the part itself, a model event the name of the file it is in.
  if (typeof part === 'string') {
    const p = make('p');
    p.append(Object.assign(make('a', part), { href: file(part), target: '_blank' }));
    out.push(make('h2', 'The model as data'), p);
  } else if (part) out.push(make('h2', 'The model at that moment'), make('pre', JSON.stringify(part, null, 1)));
  $('detail').replaceChildren(...out);
  $('detail').scrollTop = 0;
}

// ---------- wiring ----------

$('play').onclick = toggle;
const frame = () => 1000 / (summary.camera.fps || 30);
$('back').onclick = () => go(now - frame());
$('on').onclick = () => go(now + frame());
addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea')) return;
  if (e.target.matches('select, button') && [' ', 'Enter'].includes(e.key)) return;
  if (e.key === ' ') toggle();
  else if (e.key === 'ArrowLeft') go(now - (e.shiftKey ? 5000 : frame()));
  else if (e.key === 'ArrowRight') go(now + (e.shiftKey ? 5000 : frame()));
  else return;
  e.preventDefault();
});
new ResizeObserver(() => {
  backdrop();
  drawTrack();
}).observe(track);
document.fonts?.ready.then(() => {
  backdrop();
  drawTrack();
});
$('detail').append(make('p', 'Pick anything on the timeline or in the list to see what caused it, what it led to, and everything that was recorded about it.'));
go(0);
requestAnimationFrame(tick);
