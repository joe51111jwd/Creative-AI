// The recording side of the screen: what is being captured right now, what to
// show next so the shape is all there, and the sessions kept so far.
import { trace } from './trace.js';

const SHOW = [
  ['front', 'Front', 'Say what the part is, then show its front.', /front/],
  ['back', 'Back', 'Turn it round. Show the back.', /back|rear/],
  ['left', 'Left side', 'Show the left side.', /left/],
  ['right', 'Right side', 'Show the right side.', /right/],
  ['top', 'Top', 'Tip it to show the top.', /top/],
  ['bottom', 'Bottom', 'Now the bottom.', /bottom|underneath|underside/],
  ['edge', 'Edge-on', 'Hold it edge-on, to show how thick it is and where it bends.', /edge|edge on|profile|side profile/],
  ['details', 'Holes, slots, steps', 'Bring each hole, slot and step up close, one at a time.', /holes?|slots?|steps?|details?/],
];
const NAMED = SHOW.map(([id, , , words]) => [id, new RegExp(
  '^(?:(?:oh|ok|okay|also|and|so|now|well|um|uh) )*' +
  "(this is |here is |here'?s |that is |that'?s |showing |(?:let'?s )?(?:look at|check out) )?" +
  `((?:more )?the )?(?:${words.source})( side| view| face| up)?` +
  // Only words that start something new: "the back hinge" is a hinge, not the back.
  "( (?:of|look|see|and|but|so|now|then|here|there|where|which|with|it|it'?s|that|that'?s|this|there'?s|you|i|we|is|has|okay)(?: .*)?)?$",
)]);
// The side a sentence says is being shown, or null. A side that is only
// mentioned as a place, or a "right" that means yes, is not one.
export function sideShown(sentence) {
  const plain = sentence.toLowerCase().replace(/’/g, "'").replace(/[.,!?]/g, '').replace(/[-\s]+/g, ' ').trim();
  for (const [id, pattern] of NAMED) {
    const m = pattern.exec(plain);
    if (!m) continue;
    const [, lead, the, kind, more] = m;
    const introduced = lead && the;
    if (more && !introduced) return null;
    if (id === 'right' && !introduced && (!kind || kind === ' up')) return null;
    return id;
  }
  return null;
}
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const bytes = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

export function createRecordPanel({ recorder, building, onBuild, onDevice, onGuide, onSide, onStop }) {
  const box = document.getElementById('record');
  let live = null; // the parts that change while recording
  let seen = new Set();

  // ---------- before ----------

  async function before() {
    live = null;
    const only = el('input', { type: 'checkbox', checked: !building(), onchange: () => onBuild(!only.checked) });
    const list = el('ul', { className: 'sessions' });
    box.replaceChildren(
      el('div', { className: 'pad' },
        el('h2', {}, 'Recordings'), list,
        el('p', { className: 'where' }, `Saved in ${recorder.info.home}. ${bytes(recorder.info.free)} free.`),
        el('label', { className: 'switch' }, only, el('span', {}, el('b', {}, 'Only record, do not build'), el('small', {}, 'Nothing is sent to Claude. The recording keeps exactly what it would have been sent.')))));
    const all = await recorder.list().catch(() => []);
    list.replaceChildren(...(all.length ? all.map((s) => {
      const when = new Date(s.started);
      return el('li', {}, el('a', { href: `review.html?id=${s.id}` },
        el('b', {}, s.name || when.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })),
        el('span', {}, s.seconds ? time(s.seconds) : 'cut off')));
    }) : [el('li', { className: 'none' }, 'None yet.')]));
  }

  // ---------- during ----------

  function guide() {
    const next = SHOW.find(([id]) => !seen.has(id));
    onGuide(next ? next[2] : 'That is every side. Press Stop, or show anything else that matters.');
    live.sides.forEach((b) => {
      b.setAttribute('aria-pressed', String(seen.has(b.dataset.side)));
      b.classList.toggle('next', b.dataset.side === next?.[0]);
    });
  }
  function side(id, by, cause) {
    seen.add(id);
    trace('side', { side: id, by }, cause);
    if (!building()) guide();
    if (by !== 'said next') onSide(id); // "next" names no side
  }
  function mark(cause) {
    const id = trace('mark', {}, cause);
    live.marks.push(id);
    live.mark.textContent = `Problem marked (${live.marks.length})`;
    clearTimeout(live.timer);
    live.timer = setTimeout(() => live && (live.mark.textContent = 'Mark a problem'), 1800);
  }

  async function started(stream) {
    seen = new Set();
    const fact = (name) => {
      const value = el('dd', {}, '…');
      facts.append(el('dt', {}, name), value);
      return value;
    };
    const facts = el('dl');
    live = { marks: [], clock: el('output', { className: 'clock' }, '0:00'), camera: el('span'), picture: fact('Camera'), stills: fact('Stills'), checks: fact('Looking for new sides') };
    live.level = el('i');
    live.sound = fact('Sound');
    live.sound.replaceChildren(el('span', { className: 'level' }, live.level), (live.soundText = el('span')));
    live.words = fact('Words');
    live.saved = fact('Saved');
    live.words.textContent = 'Starting';
    live.mark = el('button', { id: 'mark', title: 'Or press M, or say “mark that”', onclick: () => mark() }, 'Mark a problem');
    live.select = el('select', { ariaLabel: 'Camera', onchange: () => onDevice(live.select.value) });
    live.picture.replaceChildren(live.camera, live.select, (live.tip = el('p', { className: 'where' })));
    live.sides = SHOW.map(([id, name]) => {
      const b = el('button', { onclick: () => side(id, 'pressed') }, name);
      b.dataset.side = id;
      return b;
    });
    box.replaceChildren(
      el('div', { className: 'bar-rec' }, el('span', { className: 'dot' }), live.clock, (live.brief = el('span', { className: 'brief' })), el('span', { className: 'grow' }), live.mark, (live.stop = el('button', { id: 'stop-recording', onclick: onStop }, 'Stop and save'))),
      el('div', { className: 'pad' }, el('h2', {}, 'Show every side'), el('div', { className: 'sides' }, ...live.sides),
        el('h2', {}, 'Being recorded'), facts));
    const [track] = stream.getVideoTracks();
    limits(track);
    const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    live?.select.replaceChildren(...cameras.map((c) => el('option', { value: c.deviceId, selected: c.deviceId === track.getSettings().deviceId }, c.label || 'Camera')));
    if (!building()) guide();
  }
  // The picture may still be starting when this first runs.
  function limits(track) {
    live.most = track.getCapabilities?.().frameRate?.max ?? track.getSettings().frameRate;
    live.tip.textContent = live.most && live.most < 50 ? `This camera tops out at ${Math.round(live.most)} frames a second. An iPhone chosen as the camera here may reach 60.` : '';
  }

  // The model is catching up with the last words before the recording ends.
  function finishing() {
    live.stop.textContent = `Finishing${building() ? ' the model' : ''}. Press to stop now`;
  }

  function stats(m) {
    if (!live) return;
    const per = (k) => m.per_second[k] ?? 0;
    live.clock.textContent = time(m.seconds);
    live.camera.textContent = `${m.size ? m.size.join(' × ') : 'No picture'}, ${Math.round(m.camera_fps)} frames a second`;
    live.brief.textContent = `${live.camera.textContent}, ${bytes(m.written)} saved`;
    live.stills.textContent = `${per('stills')} a second, ${m.stills} so far`;
    live.checks.textContent = `${per('looks for a new side')} times a second, ${m.totals.view ?? 0} kept`;
    const loud = m.mic ?? 0;
    live.level.style.width = `${Math.min(100, Math.sqrt(loud) * 200)}%`;
    live.silent = loud < 0.002 ? (live.silent ?? 0) + 1 : 0;
    live.soundText.textContent = m.mic === null ? 'No microphone' : live.silent > 4 ? 'Nothing heard. Is the right mic on?' : '';
    live.saved.textContent = `${bytes(m.written)}, ${bytes(m.free)} free${m.waiting > 60e6 ? `, ${bytes(m.waiting)} still to write` : ''}`;
  }

  // ---------- after ----------

  function stopped(done) {
    live = null;
    const name = el('input', { placeholder: 'What was the part?', ariaLabel: 'Name of the part' });
    const notes = el('textarea', { rows: 4, placeholder: 'What should the model get right? What went wrong?', ariaLabel: 'Notes' });
    const said = el('p', { className: 'where', role: 'status' });
    const form = el('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        await recorder.notes(done.id, { name: name.value.trim(), notes: notes.value.trim() }).then(() => (said.textContent = 'Notes saved.'), () => (said.textContent = 'The notes could not be saved.'));
      },
    }, name, notes, el('button', { className: 'main' }, 'Save notes'));
    box.replaceChildren(el('div', { className: 'pad' },
      el('h2', {}, done.safe ? `Saved: ${time(done.seconds)}, ${bytes(done.bytes)}` : 'The end of this recording did not reach the disk'),
      form, said,
      el('div', { className: 'row' }, el('a', { className: 'button', href: `review.html?id=${done.id}` }, 'Watch it back'),
        el('button', { onclick: () => recorder.reveal(done.id) }, 'Show the files'), el('button', { onclick: before }, 'All recordings')),
      el('p', { className: 'where' }, done.folder)));
    name.focus();
  }

  document.addEventListener('keydown', (e) => {
    if (live && e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey && !e.target.matches('input, textarea, select')) mark(trace('press', { control: 'M', label: 'M' }));
  });
  before();

  return {
    started, stats, finishing, stopped, mark,
    heard(plain, cause) {
      if (!live) return;
      if (/^(next|next side|next one)$/.test(plain)) {
        const next = SHOW.find(([id]) => !seen.has(id));
        return next && side(next[0], 'said next', cause);
      }
      const shown = sideShown(plain);
      if (shown) side(shown, 'said', cause);
    },
    words(state, reason) {
      if (!live) return;
      live.words.textContent = state === 'on' ? 'Being written down as you speak' : state === 'pack' ? 'Getting the language ready, the first time only. Your voice is already being recorded.' : reason === 'not_local' ? 'This browser cannot write them down without sending your voice away. Your voice is still recorded.' : state === 'starting' ? 'Starting' : 'Not being written down. Your voice is still recorded.';
    },
  };
}
