// The recording side of the screen: what is being captured right now, which
// sides have been seen, and the sessions kept so far.
import { nameOf } from './newest.js';
import { keepNotes } from './notes.js';
import { FACES, sideShown } from './sides.js';
import { trace } from './trace.js';

const SHOW = [
  ['front', 'Front'],
  ['back', 'Back'],
  ['left', 'Left side'],
  ['right', 'Right side'],
  ['top', 'Top'],
  ['bottom', 'Bottom'],
];
// Listed only once seen or named: not every part opens, and no picture is ever answered with the other two.
const LATER = { inside: 'Inside', edge: 'Edge-on', details: 'Holes, slots, steps' };
// While the model builds there is room for one line, so only the short names are in it.
const GLANCE = FACES.map((id) => [id, id[0].toUpperCase() + id.slice(1)]);
const GUIDE = 'Turn it slowly all the way round, then bring holes and small details up close.';
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const bytes = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
const notMade = (files) => {
  const kinds = files.map((f) => f.split('.').at(-1).toUpperCase()).join(' and ');
  const [noun, them] = files.length > 1 ? ['files', 'them'] : ['file', 'it'];
  return `The ${kinds} ${noun} could not be made. The model itself is kept: open it and save ${them} again.`;
};
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

export function createRecordPanel({ recorder, building, onBuild, onDevice, onGuide, onSide, onListen, onStop, onCarryOn, onList }) {
  const box = document.getElementById('record');
  let live = null; // the parts that change while recording
  let about = null; // the notes on the recording that was just saved
  let armed = null; // the Delete button that was pressed once
  const disarm = () => {
    armed?.calm();
    armed = null;
  };
  const more = el('button', { id: 'carry-on', className: 'main', hidden: true, onclick: onCarryOn }, 'Carry on with this part');

  // ---------- before ----------

  async function before() {
    live = null;
    const only = el('input', { type: 'checkbox', checked: !building(), onchange: () => {
      onBuild(!only.checked);
      drawAway();
    } });
    const list = el('ul', { className: 'sessions' });
    const said = el('p', { className: 'where', role: 'status' });
    const space = el('p', { className: 'where' });
    const drawSpace = () => (space.textContent = `Saved in ${recorder.info.home}. ${bytes(recorder.info.free)} free.`);
    const away = el('p', { className: 'where', role: 'status' });
    const drawAway = () => (away.textContent = building()
      ? 'While it builds, your browser may send your voice to its maker to turn it into words. Your words and some pictures go to Claude.'
      : 'Your voice is turned into words on this computer.');
    const none = () => el('li', { className: 'none' }, 'None yet.');
    drawSpace();
    drawAway();
    box.replaceChildren(
      el('div', { className: 'pad' },
        el('h2', {}, 'Recordings'), list, said, space,
        el('label', { className: 'switch' }, only, el('span', {}, el('b', {}, 'Only record, do not build'), el('small', {}, 'Nothing is sent to Claude. The recording keeps exactly what it would have been sent.'))), away));

    function row(s) {
      const when = new Date(s.started).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      const called = nameOf(s);
      const name = called || when;
      const remove = el('button', { className: 'delete', onclick: () => (armed === remove ? move() : arm()), onblur: disarm });
      const li = el('li', {}, el('a', { href: `review.html?id=${s.id}` },
        el('span', { className: 'what' }, el('b', {}, name), ...(called ? [' ', el('small', {}, when)] : [])),
        el('span', {}, s.seconds ? time(s.seconds) : 'cut off')), remove);
      remove.calm = () => Object.assign(remove, { textContent: 'Delete', ariaLabel: `Delete ${name}` });
      remove.calm();
      function arm() {
        disarm();
        armed = remove;
        Object.assign(remove, { textContent: 'Move to Trash?', ariaLabel: `Move to Trash? ${name}` });
      }
      async function move() {
        disarm();
        remove.disabled = true;
        said.textContent = '';
        try {
          await recorder.trash(s.id);
        } catch (e) {
          remove.disabled = false;
          said.textContent = `${name} is still here. ${e.message}`;
          return;
        }
        li.remove();
        if (!list.children.length) list.append(none());
        said.textContent = `${name} is in the Trash. To put it back, drag it from there into the recordings folder. Its space is free once you empty the Trash.`;
        await recorder.free();
        drawSpace();
      }
      return li;
    }
    const all = await recorder.list().catch(() => []);
    list.replaceChildren(...(all.length ? all.map(row) : [none()]));
  }

  // ---------- during ----------

  function sideItem([id, name]) {
    const li = el('li', {}, name);
    li.dataset.side = id;
    return li;
  }
  // Each side counts once, whether a picture showed it first or they named it.
  function tick(id, by, cause) {
    if (live.seen.has(id)) return;
    live.seen.add(id);
    for (const list of [live.list, live.glance]) {
      // The row has no room for the two that are not sides.
      if (LATER[id] && (list === live.list || id === 'inside')) list.append(sideItem([id, LATER[id]]));
      const entry = [...list.children].find((li) => li.dataset.side === id);
      entry?.classList.add('seen');
      entry?.append(el('span', { className: 'aloud-only' }, ', seen'));
    }
    trace('side', { side: id, by }, cause);
  }
  function noneSeen() {
    live.seen = new Set();
    live.list.replaceChildren(...SHOW.map(sideItem));
    live.glance.replaceChildren(...GLANCE.map(sideItem));
  }
  function mark(cause) {
    const id = trace('mark', {}, cause);
    live.marks.push(id);
    live.mark.textContent = `Problem marked (${live.marks.length})`;
    clearTimeout(live.timer);
    live.timer = setTimeout(() => live && (live.mark.textContent = 'Mark a problem'), 1800);
  }

  // The camera being filmed, or null once it has dropped out.
  function camera(track) {
    if (!live) return;
    live.again.hidden = Boolean(track);
    if (!track) return;
    live.device = track.getSettings().deviceId;
    return listCameras();
  }
  async function listCameras() {
    if (!live?.filmed) return;
    const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    if (!live) return;
    live.select.replaceChildren(...cameras.map((c) => el('option', { value: c.deviceId }, c.label || 'Camera')));
    live.select.hidden = building() && cameras.length < 2;
    live.select.value = live.device; // none is chosen when it is not there, so any of them can be picked
  }
  // How to try again when a camera does not start: only what is in the bar now.
  const again = () => [!live.select.hidden && 'choose the camera again', !live.again.hidden && 'press “Reconnect camera”'].filter(Boolean).join(' or ');
  async function choose() {
    await onDevice(live.select.value, again());
    if (live) live.select.value = live.device; // one that did not start can only be chosen again when it is not chosen now
  }
  // The camera in use is only preferred, so another one starts when it no longer exists.
  async function reconnect() {
    const { again: button, select, device } = live;
    button.disabled = true;
    await onDevice(device ?? '', again());
    button.disabled = select.disabled; // saving may have begun meanwhile
  }

  // Without a stream the part is made from words alone, and only the clock and the buttons are shown.
  async function started(stream) {
    const fact = (name) => {
      const value = el('dd', {}, '…');
      facts.append(el('dt', {}, name), value);
      return value;
    };
    const facts = el('dl');
    live = { filmed: Boolean(stream), marks: [], clock: el('output', { className: 'clock' }, '0:00'), camera: el('span'), picture: fact('Camera'), stills: fact('Stills'), checks: fact('Looking for new sides') };
    live.level = el('i');
    live.sound = fact('Sound');
    live.sound.replaceChildren(el('span', { className: 'level' }, live.level), (live.soundText = el('span')));
    live.words = fact('Words');
    live.saved = fact('Saved');
    live.words.textContent = 'Starting';
    live.mark = el('button', { id: 'mark', title: 'Or press M, or say “mark that”', onclick: () => mark() }, 'Mark a problem');
    live.again = el('button', { id: 'reconnect', hidden: true, onclick: reconnect }, 'Reconnect camera');
    live.listen = el('button', { id: 'listen-again', hidden: true, onclick: onListen }, 'Turn the mic on');
    live.select = el('select', { ariaLabel: 'Camera', hidden: building(), onchange: choose });
    live.picture.replaceChildren(live.camera, live.select, (live.tip = el('p', { className: 'where' })));
    live.list = el('ul', { className: 'sides' });
    live.glance = el('ul', { className: 'glance', ariaLabel: 'Sides seen so far', hidden: !stream });
    noneSeen();
    // While the model builds only the bar is shown, so the choice of camera moves there.
    box.replaceChildren(
      el('div', { className: 'bar-rec' }, el('span', { className: 'dot' }), live.clock, (live.brief = el('span', { className: 'brief' })), ...(building() ? [live.select] : []), (live.unheard = el('span', { className: 'unheard', role: 'status' })), (live.deaf = el('span', { className: 'deaf', role: 'status' })), (live.kept = el('span', { className: 'voice-kept', role: 'status' })), (live.wait = el('span', { className: 'time-left', ariaHidden: 'true' })), (live.waitAloud = el('span', { className: 'aloud-only', role: 'status' })), live.listen, el('span', { className: 'grow' }), live.again, live.mark, (live.stop = el('button', { id: 'stop-recording', onclick: onStop }, 'Stop and save'))),
      live.glance,
      el('div', { className: 'pad' }, el('h2', {}, 'Show every side'), live.list,
        el('h2', {}, 'Being recorded'), facts));
    const typed = about;
    typed?.save().then((kept) => kept || box.append(typed.form)); // still there to save again
    if (!stream) return;
    const [track] = stream.getVideoTracks();
    limits(track);
    await camera(track);
    if (track.readyState === 'ended') camera(null); // it dropped out before this was on screen
    if (!building()) onGuide(GUIDE);
  }
  // The picture may still be starting when this first runs.
  function limits(track) {
    live.most = track.getCapabilities?.().frameRate?.max ?? track.getSettings().frameRate;
    live.tip.textContent = live.most && live.most < 50 ? `This camera tops out at ${Math.round(live.most)} frames a second. An iPhone chosen as the camera here may reach 60.` : '';
  }

  // The model is catching up with the last words before the recording ends.
  function finishing() {
    live.deaf.remove(); // listening ends here anyway
    live.kept.remove();
    live.listen.remove();
    live.stop.dataset.finishing = ''; // it takes the place of the button beside it
    live.stop.textContent = `Finishing${building() ? ' the model' : ''}. Press to stop now`;
  }

  // What is being done now, and how long it can still take. Only what is being done is read aloud again, not every second.
  function waiting(doing, ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    const text = `${doing}, at most ${seconds} ${seconds === 1 ? 'second' : 'seconds'} left`;
    if (live.wait.textContent !== text) live.wait.textContent = text;
    if (live.doing !== doing) live.waitAloud.textContent = text;
    live.doing = doing;
  }

  // The films and the model so far are on disk, while the model is still catching up.
  function safe() {
    live.stop.textContent = 'Recording saved. Finishing the model. Press to stop now';
    live.select.disabled = live.again.disabled = true; // nothing is filmed any more
  }

  // The films have ended; the last files are still being made and written.
  function saving() {
    live.wait.remove();
    live.waitAloud.remove();
    live.stop.textContent = 'Saving the files';
    live.stop.disabled = live.select.disabled = live.again.disabled = true;
  }

  // The mic button only ends the listening: the recording has a microphone of its own, once the first stats say so.
  function drawKept() {
    const text = live.switchedOff && live.hasMic ? 'Not listening. Your voice is still being recorded.' : '';
    if (live.kept.textContent !== text) live.kept.textContent = text;
  }

  function stats(m) {
    if (!live) return;
    live.hasMic = m.mic !== null;
    drawKept();
    const per = (k) => m.per_second[k] ?? 0;
    live.clock.textContent = time(m.seconds);
    live.camera.textContent = `${m.size ? m.size.join(' × ') : 'No picture'}, ${Math.round(m.camera_fps)} frames a second`;
    live.brief.textContent = `${live.filmed ? `${live.camera.textContent}, ` : ''}${bytes(m.written)} saved`;
    live.stills.textContent = `${per('stills')} a second, ${m.stills} so far`;
    live.checks.textContent = `${per('looks for a new side')} times a second, ${m.totals.view ?? 0} kept`;
    const loud = m.mic ?? 0;
    live.level.style.width = `${Math.min(100, Math.sqrt(loud) * 200)}%`;
    live.silent = loud < 0.002 ? (live.silent ?? 0) + 1 : 0;
    const name = m.mic_name?.replace(/^Default - /, '') ?? ''; // Chrome puts that before the microphone the computer is set to
    const unheard = name ? `Nothing heard from ${name}. Choose another in your sound settings, then stop and start again.` : 'Nothing heard. Is the right mic on?';
    live.soundText.textContent = m.mic === null ? 'No microphone' : live.silent > 4 ? unheard : name;
    const warning = m.mic === null || live.silent >= 10 ? live.soundText.textContent : '';
    if (live.unheard.textContent !== warning) live.unheard.textContent = warning; // each write may be read aloud again
    live.saved.textContent = `${bytes(m.written)}, ${bytes(m.free)} free${m.waiting > 60e6 ? `, ${bytes(m.waiting)} still to write` : ''}`;
  }

  // ---------- after ----------

  function notesOn(id) {
    const name = el('input', { placeholder: 'What was the part?', ariaLabel: 'Name of the part' });
    const notes = el('textarea', { rows: 4, placeholder: 'What should the model get right? What went wrong?', ariaLabel: 'Notes' });
    const said = el('p', { className: 'where', role: 'status' });
    const form = el('form', {}, name, notes, el('button', { className: 'main' }, 'Save notes'), said);
    return { form, ...keepNotes(id, { form, name, notes, said, skip: (typed) => !typed.name && !typed.notes }) };
  }

  function stopped(done) {
    live = null;
    // Waits for the notes, and stays here when those could not be saved.
    const all = async () => {
      if (!(await save()) || !form.isConnected) return;
      before();
      onList();
    };
    about = notesOn(done.id);
    const { form, save, follow } = about;
    box.replaceChildren(el('div', { className: 'pad' },
      el('h2', {}, done.safe ? `Saved: ${time(done.seconds)}, ${bytes(done.bytes)}` : 'The end of this recording did not reach the disk'),
      ...(done.safe && done.missing.length ? [el('p', { className: 'where' }, notMade(done.missing))] : []),
      more, form,
      el('div', { className: 'row' }, el('a', { className: 'button', href: `review.html?id=${done.id}`, onclick: (e) => follow(e, e.currentTarget) }, 'Watch it back'),
        el('button', { onclick: () => recorder.reveal(done.id) }, 'Show the files'), el('button', { onclick: all }, 'All recordings')),
      el('p', { className: 'where' }, done.folder)));
    form.querySelector('input').focus();
  }

  document.addEventListener('pointerdown', (e) => e.target !== armed && disarm());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') disarm();
    if (live && e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey && !e.target.matches('input, textarea, select')) mark(trace('press', { control: 'M', label: 'M' }));
  });
  navigator.mediaDevices.addEventListener('devicechange', listCameras);
  addEventListener('pagehide', () => about?.leave());
  before();

  return {
    started, camera, stats, finishing, waiting, safe, saving, stopped, mark,
    carryOn: (can) => (more.hidden = !can),
    offersCarryOn: () => more.isConnected && !more.hidden,
    heard(plain, cause) {
      if (!live) return;
      const shown = sideShown(plain);
      if (!shown) return;
      tick(shown, 'said', cause);
      onSide(shown);
    },
    seen(side, cause) {
      if (live) tick(side, 'picture', cause);
    },
    // Seen before this recording began.
    known(side, cause) {
      if (live) tick(side, 'earlier', cause);
    },
    newPart() {
      if (live) noneSeen();
    },
    // Whether the list of recordings is in the panel now.
    get listed() {
      return Boolean(box.querySelector('.sessions'));
    },
    // Whether the recording has their voice, also with the mic button off.
    get keepsVoice() {
      return Boolean(live?.hasMic);
    },
    // `broke` is when listening ended without them asking. An 'off' may follow for the same end, so only 'on' clears it.
    words(state, reason, broke) {
      if (!live) return;
      if (broke || state === 'on') {
        const warning = broke ? 'Your words are not being heard' : '';
        if (live.deaf.textContent !== warning) live.deaf.textContent = warning;
        live.listen.hidden = !broke;
        live.switchedOff = false;
      } else if (state === 'off' && ['stopped', 'viewer_stopped'].includes(reason) && !live.deaf.textContent) live.switchedOff = true;
      drawKept();
      live.words.textContent = state === 'on' ? 'Being written down as you speak' : state === 'pack' ? 'Getting the language ready, the first time only. Your voice is already being recorded.' : reason === 'not_local' ? 'This browser cannot write them down without sending your voice away. Your voice is still recorded.' : state === 'starting' ? 'Starting' : 'Not being written down. Your voice is still recorded.';
    },
  };
}
