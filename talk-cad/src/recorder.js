// Records a whole session to a folder on this computer, through the local
// server: the camera with sound, the screen, stills, every frame's timing, and
// every event with what caused it. Video goes to disk each second, so closing
// the page or losing power costs the last second at most.
import { greyOf, sharpness } from './camera.js';
import { recordTo } from './trace.js';

const STILLS_PER_SECOND = 2;
const FILM = [
  'video/mp4;codecs=avc1.64002A,mp4a.40.2', 'video/mp4;codecs=avc1.64002A,opus', 'video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1.640033,opus',
  'video/mp4;codecs=avc1.640034,mp4a.40.2', 'video/mp4;codecs=avc1.640034,opus', 'video/mp4',
  'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
];
// The most each H.264 level in FILM may hold: 16-pixel blocks in a picture, and in a second.
const LEVELS = { '2A': [8704, 522240], 33: [36864, 983040], 34: [36864, 2073600] };
// A shared tab on a Retina display can be over 5000 pixels wide, more than H.264 here can film.
// Few frames, because the camera film needs the encoder more.
const SCREEN = { width: { max: 2560 }, height: { max: 1440 }, frameRate: { max: 10 } };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const askMic = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }).catch(() => null);
const pad = (n, w = 6) => String(n).padStart(w, '0');

// The film types this browser offers that have room for the picture, best first.
export function filmTypes({ width = 1920, height = 1080, frameRate = 30 }, types = FILM) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  return types.filter((type) => {
    const [most, perSecond] = LEVELS[/avc1\.6400(..)/.exec(type)?.[1]] ?? [Infinity, Infinity];
    return blocks <= most && blocks * frameRate <= perSecond && MediaRecorder.isTypeSupported(type);
  });
}

// What to say when less than ten minutes of recording still fit in `free` bytes, or nothing. `bytes` is what the
// last `seconds` of recording took; the first few say too little about the rest.
export function spaceWarning(free, bytes, seconds) {
  if (!(bytes > 0 && seconds >= 5)) return '';
  const minutes = Math.max(0, Math.floor((free * seconds) / bytes / 60));
  if (!(minutes < 10)) return '';
  const fit = minutes > 1 ? `about ${minutes} minutes of recording still fit` : `${minutes ? 'about 1' : 'less than a'} minute of recording still fits`;
  return `The disk is almost full: ${fit}. Stop and save, or free some space.`;
}

export async function connectRecorder(on) {
  if (globalThis.claude?.use || !['localhost', '127.0.0.1'].includes(location.hostname)) return null;
  const info = await fetch('/rec/info').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return info && createRecorder(info, on);
}

function createRecorder(info, { onStats = () => {}, onTrouble = () => {}, onCamera = () => {} } = {}) {
  let now = null; // the session being recorded

  const post = async (url, body, more) => {
    const r = await fetch(url, { method: 'POST', body, ...more });
    if (!r.ok) throw Object.assign(new Error(await r.text()), { status: r.status });
    return r.headers.get('content-type')?.includes('json') ? r.json() : null;
  };

  const readFree = () => fetch('/rec/info').then((r) => r.json()).then((i) => i.free).catch(() => null);

  // Several things can be wrong at once, and each is said until it is put right.
  function tell(s, what, text) {
    if (!text && !s.wrong[what]) return;
    s.wrong[what] = text;
    onTrouble(Object.values(s.wrong).filter(Boolean).join(' '));
  }

  async function begin() {
    const { id, folder, free } = await post('/rec/new', JSON.stringify({
      page: location.href, browser: navigator.userAgent, language: navigator.language, cores: navigator.hardwareConcurrency,
      screen: [screen.width, screen.height], window: [innerWidth, innerHeight], pixelRatio: devicePixelRatio,
      stillsPerSecond: STILLS_PER_SECOND,
    }));
    const s = {
      id, folder, free, freeAt: 0, zero: performance.now(), serial: 0, lines: [], frames: ['frame,t_ms,capture_ms,presented,width,height'],
      ends: {}, chains: {}, pending: new Set(), bytes: 0, films: {}, parts: {}, counts: {}, totals: {}, timers: [], stills: 0, over: false, tracks: [], wrong: {},
    };
    const t = () => +(performance.now() - s.zero).toFixed(1);
    s.room = () => s.free - (s.bytes - s.freeAt); // `freeAt`: the bytes written when `free` was read

    // Each file is written in order, at a known place, so a retry never doubles anything.
    s.write = (file, blob, at = s.ends[file] ?? 0) => {
      s.ends[file] = at + blob.size;
      const job = (s.chains[file] ?? Promise.resolve()).then(async () => {
        for (let pause = 500; ; pause = Math.min(pause * 2, 4000)) {
          try {
            await post(`/rec/${id}/write?file=${encodeURIComponent(file)}&at=${at}`, blob);
            s.bytes += blob.size;
            tell(s, 'disk', '');
            return;
          } catch (e) {
            s.wrong.space = ''; // one sentence about the disk at a time
            tell(s, 'disk', e.status === 507 ? 'This computer is out of disk space. The recording is not being saved.' : 'The recording is not reaching the disk. Is the Talk CAD window in Terminal still open? It will catch up when it is.');
            await wait(pause);
          }
        }
      });
      s.chains[file] = job;
      s.pending.add(job);
      job.finally(() => s.pending.delete(job));
    };
    // Written over what is there. The server never shortens a file, so spaces cover what is left of a longer one: these are JSON.
    s.replace = (file, blob) => s.write(file, new Blob([blob, ' '.repeat(Math.max(0, (s.ends[file] ?? 0) - blob.size))]), 0);
    s.flush = () => {
      for (const [key, file] of [['lines', 'events.ndjson'], ['frames', 'frames.csv']]) {
        if (s[key].length) s.write(file, new Blob([s[key].splice(0).join('\n'), '\n']));
      }
    };
    s.event = (type, data = {}, cause = null) => {
      const e = { id: ++s.serial, t: t(), type, ...(cause && { cause }), ...data };
      s.lines.push(JSON.stringify(e));
      s.totals[type] = (s.totals[type] ?? 0) + 1;
      return e.id;
    };
    s.count = (name) => (s.counts[name] = (s.counts[name] ?? 0) + 1);
    s.file = (name, blob) => {
      s.write(name, blob);
      return name;
    };
    s.t = t;
    now = s;
    recordTo(s);
    s.event('session', { session: id });
    return s;
  }

  // One continuous film. If the browser drops it (the picture changed size, say),
  // the next segment starts at once. A type whose encoder fails before writing
  // anything is not tried again; `giveUp` runs when there is no type left.
  function film(name, stream, bits, { tries = 0, failed = [], giveUp } = {}) {
    const s = now;
    const [track] = stream.getVideoTracks();
    const asked = track.getSettings();
    const mimeType = filmTypes(asked).find((f) => !failed.includes(f));
    if (!mimeType) {
      s.event('error', { where: `film ${name}`, text: 'no film type works for this picture' });
      return giveUp?.();
    }
    // A key frame each second: MP4 only reaches the disk at key frames.
    const m = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bits, audioBitsPerSecond: 160000, videoKeyFrameIntervalDuration: 1000 });
    let wanted = true;
    let began;
    let file; // named once there is something to put in it
    let broke = false;
    m.onstart = () => (began = s.t());
    m.ondataavailable = (e) => {
      if (!e.data.size) return;
      if (!file) {
        file = `${name}-${(s.parts[name] = (s.parts[name] ?? 0) + 1)}.${mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
        const { width, height, frameRate, deviceId, ...rest } = { ...asked, ...track.getSettings() }; // settled by now, but empty once the track has stopped
        s.event('film-start', { t: began, film: name, file, mimeType, bits, width, height, asked_fps: frameRate, label: track.label, settings: rest });
      }
      s.write(file, e.data);
    };
    m.onerror = (e) => {
      broke = true;
      s.event('error', { where: `film ${name}`, text: String(e.error?.message ?? e.error ?? 'stopped'), mimeType, width: asked.width, height: asked.height });
    };
    const ended = new Promise((ok) => (m.onstop = () => {
      if (file) s.event('film-end', { film: name, file });
      ok();
      if (!wanted || s.over || track.readyState !== 'live') return;
      if (broke && !file) film(name, stream, bits, { tries, failed: [...failed, mimeType], giveUp });
      else if (tries < 8) film(name, stream, bits, { tries: tries + 1, failed, giveUp });
    }));
    m.start(1000);
    s.films[name] = {
      stop() {
        wanted = false;
        if (m.state !== 'inactive') m.stop();
        return ended;
      },
    };
  }

  // A copy of the 3D view that is drawn all the time and keeps one size. A film of the view itself would
  // end when the window changes size, and nothing of it, nor the sound with it, is written while the view is still.
  function filmModel(model, redraw, text, mic) {
    const copy = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 });
    const g = copy.getContext('2d');
    const draw = () => {
      redraw(); // what was drawn before is gone by now
      const k = Math.min(copy.width / model.width, copy.height / model.height);
      const [w, h] = [model.width * k, model.height * k];
      g.fillStyle = '#2247ad';
      g.fillRect(0, 0, copy.width, copy.height);
      if (w && h) g.drawImage(model, (copy.width - w) / 2, (copy.height - h) / 2, w, h);
    };
    now.event('no-screen', { text });
    draw();
    every(100, draw);
    film('model', new MediaStream([...copy.captureStream(10).getVideoTracks(), ...(mic?.getAudioTracks() ?? [])]), 6e6);
  }

  // About 0.16 bits a pixel keeps small edges and ruler ticks readable.
  const rate = (track, fps) => {
    const { width = 1920, height = 1080 } = track.getSettings();
    return Math.round(Math.min(45e6, Math.max(6e6, width * height * fps * 0.16)));
  };

  // One at a time, because the camera and the microphone can change together.
  function filmAgain(s) {
    const before = s.filming?.catch(() => {});
    return (s.filming = (async () => {
      await before;
      await s.films.camera?.stop();
      if (s.over) return;
      film('camera', new MediaStream([s.camera, ...(s.mic?.getAudioTracks() ?? [])]), rate(s.camera, s.camera.getSettings().frameRate ?? 30));
    })());
  }

  async function filmCamera(stream) {
    const s = now;
    const [track] = stream.getVideoTracks();
    s.camera = track;
    await filmAgain(s);
    if (s.over) return;
    tell(s, 'camera', '');
    track.addEventListener('ended', () => {
      if (s.over || s.camera !== track) return;
      s.event('error', { where: 'camera', text: 'the camera disconnected' });
      tell(s, 'camera', 'The camera disconnected. Press “Reconnect camera”.');
      onCamera(null);
    });
    onCamera(track);
  }

  function useMic(s, mic) {
    s.mic = mic;
    s.listen = listenLevel(mic);
    mic.getAudioTracks()[0].addEventListener('ended', () => {
      if (s.over || s.mic !== mic) return;
      s.event('error', { where: 'mic', text: 'the microphone disconnected' });
      s.mic = null;
      s.micLost = true;
      closeMeter(s);
      findMic(s);
    });
  }

  // The microphone the computer uses now, in place of the one that went away.
  async function findMic(s) {
    const mic = await askMic();
    if (s.over || !s.micLost) return mic?.getTracks().forEach((t) => t.stop());
    if (!mic) return tell(s, 'mic', 'The microphone disconnected, so the recording goes on without sound.');
    s.micLost = false;
    useMic(s, mic);
    tell(s, 'mic', '');
    if (s.camera?.readyState === 'live') await filmAgain(s); // otherwise the next camera is filmed with it
  }
  const plugged = () => now?.micLost && findMic(now);

  // Every frame the browser shows us, with the time the camera took it.
  function clockFrames(video) {
    const s = now;
    let n = 0;
    const each = (_, m) => {
      if (s.over) return;
      s.count('camera frames shown');
      s.size = [m.width, m.height];
      s.frames.push([++n, s.t(), m.captureTime ? (m.captureTime - s.zero).toFixed(1) : '', m.presentedFrames, m.width, m.height].join(','));
      video.requestVideoFrameCallback(each);
    };
    video.requestVideoFrameCallback?.(each);
  }

  // Full-size stills, each scored for sharpness and movement so the good ones are easy to find.
  function takeStills(video) {
    const s = now;
    const small = new OffscreenCanvas(240, 135);
    const sg = small.getContext('2d', { willReadFrequently: true });
    let busy = false;
    let before = null;
    return async () => {
      if (busy) return s.count('stills skipped');
      if (!video.videoWidth || video.readyState < 2) return;
      busy = true;
      try {
        const t = s.t();
        const full = new OffscreenCanvas(video.videoWidth, video.videoHeight);
        full.getContext('2d').drawImage(video, 0, 0);
        sg.drawImage(full, 0, 0, 240, 135);
        const { data } = sg.getImageData(0, 0, 240, 135);
        const grey = greyOf(data);
        let moved = 0;
        if (before) for (let i = 0; i < grey.length; i++) moved += Math.abs(grey[i] - before[i]);
        before = grey;
        const blob = await full.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
        if (s.over) return;
        const file = s.file(`stills/${pad(++s.stills)}.jpg`, blob);
        s.count('stills');
        s.event('still', { file, taken: t, sharp: +sharpness(grey, 240, 135).toFixed(1), moved: +(moved / grey.length).toFixed(2) });
      } catch (e) {
        s.event('error', { where: 'still', text: e.message });
      } finally {
        busy = false;
      }
    };
  }

  function listenLevel(mic) {
    const ctx = (now.meter = new AudioContext());
    const meter = ctx.createAnalyser();
    ctx.createMediaStreamSource(mic).connect(meter);
    const wave = new Float32Array(meter.fftSize);
    now.loud = 0;
    now.loudness = () => {
      meter.getFloatTimeDomainData(wave);
      return Math.sqrt(wave.reduce((a, v) => a + v * v, 0) / wave.length);
    };
    return () => (now.loud = Math.max(now.loud, now.loudness()));
  }

  // Other programs use the disk too.
  async function checkFree(s) {
    const free = await readFree();
    if (Number.isFinite(free)) Object.assign(s, { free, freeAt: s.bytes });
  }

  // Counts what was recorded, not what was written: after a pause in writing, a lot is written at once.
  function watchSpace(s) {
    const marks = [];
    return ({ written, waiting }) => {
      const made = written + waiting;
      const at = performance.now() / 1000;
      marks.push({ at, made });
      while (at - marks[0].at > 30.5) marks.shift();
      const text = s.wrong.disk ? '' : spaceWarning(s.room() - waiting, made - marks[0].made, at - marks[0].at);
      if (text !== (s.wrong.space ?? '')) tell(s, 'space', text);
    };
  }

  function everySecond(s) {
    const checkSpace = watchSpace(s);
    let last = performance.now();
    let paints = 0;
    let slow = 0;
    const paint = () => {
      paints++;
      if (!s.over) requestAnimationFrame(paint);
    };
    requestAnimationFrame(paint);
    try {
      s.long = new PerformanceObserver((l) => l.getEntries().forEach((e) => (slow += e.duration)));
      s.long.observe({ entryTypes: ['longtask'] });
    } catch {
      /* not measured in this browser */
    }
    return () => {
      const span = (performance.now() - last) / 1000;
      last = performance.now();
      const per = Object.fromEntries(Object.entries(s.counts).map(([k, n]) => [k, +(n / span).toFixed(1)]));
      s.counts = {};
      const { deliveredFrames, discardedFrames, totalFrames } = s.camera?.stats ?? {};
      // The camera's own count where the browser gives it; frames shown on the page otherwise.
      const fresh = s.counted?.track === s.camera && deliveredFrames !== undefined ? deliveredFrames - s.counted.n : null;
      s.counted = { track: s.camera, n: deliveredFrames };
      const cameraFps = fresh === null ? (per['camera frames shown'] ?? 0) : +(fresh / span).toFixed(1);
      const stats = {
        per_second: per, camera_fps: cameraFps, screen_fps: +(paints / span).toFixed(1), busy_ms: Math.round(slow), mic: s.loud === undefined ? null : +s.loud.toFixed(4),
        camera: totalFrames === undefined ? null : { delivered: deliveredFrames, discarded: discardedFrames, total: totalFrames },
        size: s.size, written: s.bytes, waiting: Object.values(s.ends).reduce((a, b) => a + b, 0) - s.bytes, memory: performance.memory?.usedJSHeapSize ?? null,
      };
      paints = slow = 0;
      if (s.loud !== undefined) s.loud = 0;
      s.event('stats', stats);
      onStats({ ...stats, mic_name: s.mic?.getAudioTracks()[0]?.label, seconds: s.t() / 1000, stills: s.stills, totals: s.totals, free: s.room() });
      checkSpace(stats);
    };
  }

  const every = (ms, run) => now.timers.push(setInterval(run, ms));
  const press = (e) => {
    const el = e.target.closest?.('button, a, summary, label, select');
    if (el) now?.pressed?.(el.id || el.dataset.view || el.dataset.save || '', el.textContent.trim().slice(0, 60));
  };
  const watchers = {
    error: (e) => now.event('error', { where: 'page', text: e.message, at: `${e.filename}:${e.lineno}`, stack: e.error?.stack }),
    unhandledrejection: (e) => now.event('error', { where: 'promise', text: String(e.reason?.message ?? e.reason), stack: e.reason?.stack }),
    visibilitychange: () => now.event('visible', { visible: !document.hidden }),
    resize: () => now.event('resize', { window: [innerWidth, innerHeight] }),
    pagehide: () => now.flush(),
    beforeunload: (e) => e.preventDefault(),
  };

  function stopWatching(s) {
    s.timers.forEach(clearInterval);
    navigator.mediaDevices.removeEventListener('devicechange', plugged);
    s.over = true;
    s.wrong = { disk: s.wrong.disk };
  }

  // Kept until the last file is written: one of the watchers warns against closing the page.
  function stopWatchingPage(s) {
    clearInterval(s.flushing);
    document.removeEventListener('click', press, true);
    for (const [k, f] of Object.entries(watchers)) removeEventListener(k, f);
  }

  function closeMeter(s) {
    s.meter?.close();
    s.meter = s.listen = s.loudness = null;
    s.loud = undefined;
  }

  function closeMeters(s) {
    closeMeter(s);
    s.long?.disconnect();
  }

  // A session that could not start: what it has is written down, and the next one starts afresh.
  function abandon(s, e) {
    s.event('error', { where: 'start', text: e.message, stack: e.stack });
    stopWatching(s);
    stopWatchingPage(s);
    closeMeters(s);
    now = null;
    recordTo(null);
    s.flush();
    Promise.all(Object.values(s.films).map((f) => f.stop())).then(s.flush);
  }

  // Nothing more is filmed or measured. What happens is still written down, until stop().
  const endFilms = (s) => (s.ending ??= (async () => {
    s.event('stop');
    const lost = Object.entries(s.wrong).some(([what, text]) => text && what !== 'disk');
    stopWatching(s);
    if (lost) onTrouble(s.wrong.disk ?? ''); // the camera or the microphone is no longer needed
    await Promise.all(Object.values(s.films).map((f) => f.stop()));
    s.tracks.forEach((t) => t.stop());
    s.mic?.getTracks().forEach((t) => t.stop());
    closeMeters(s);
  })());

  async function watch(s, { video, stream, mic, screen, model, redraw, onPress }) {
    s.pressed = onPress;
    if (mic) useMic(s, mic);
    else s.event('error', { where: 'mic', text: 'no microphone: this recording has no sound' });
    if (stream) await filmCamera(stream);
    if (screen) {
      s.tracks.push(...screen.getTracks());
      const [track] = screen.getVideoTracks();
      let replaced = false;
      const filmModelInstead = (text, trouble) => {
        if (s.over || replaced) return;
        replaced = true;
        filmModel(model, redraw, text);
        tell(s, 'screen', trouble);
      };
      track.addEventListener('ended', () => filmModelInstead('screen sharing was stopped; the 3D view is filmed instead', 'Screen sharing was stopped. The 3D view is being filmed instead.'));
      // Asked again here in case the browser ignored the limit when sharing began.
      await track.applyConstraints(SCREEN).catch((e) => s.event('error', { where: 'screen size', text: e.message }));
      // Sharing may have been stopped during that wait, and an ended track cannot be filmed.
      if (!replaced) {
        film('screen', screen, 8e6, {
          giveUp() {
            screen.getTracks().forEach((t) => t.stop());
            filmModelInstead('the screen could not be filmed; the 3D view is filmed instead', 'This browser could not film the page. The 3D view is being filmed instead.');
          },
        });
      }
    } else if (stream) {
      filmModel(model, redraw, 'screen sharing was declined; the 3D view is filmed instead');
    } else {
      filmModel(model, redraw, 'made from words alone; the 3D view is filmed, with the sound', mic);
    }
    if (stream) {
      clockFrames(video);
      every(1000 / STILLS_PER_SECOND, takeStills(video));
    }
    every(100, () => s.listen?.());
    every(1000, everySecond(s));
    every(60000, () => checkFree(s));
    s.flushing = setInterval(s.flush, 500);
    for (const [k, f] of Object.entries(watchers)) addEventListener(k, f);
    document.addEventListener('click', press, true);
    navigator.mediaDevices.addEventListener('devicechange', plugged);
  }

  return {
    info,
    get on() {
      return Boolean(now);
    },
    get id() {
      return now?.id;
    },
    // Must run first in the click: the browser only offers the screen right then.
    askScreen: () => navigator.mediaDevices.getDisplayMedia?.({ video: SCREEN, audio: false, preferCurrentTab: true }).catch(() => null) ?? null,
    askMic,
    async start(what) {
      const s = await begin();
      try {
        await watch(s, what);
      } catch (e) {
        abandon(s, e);
        throw e;
      }
      return s.id;
    },
    camera: (stream) => now && filmCamera(stream),
    // How loud the microphone is at this moment, or null when it is not recorded.
    loudness: () => now?.loudness?.() ?? null,
    // Ends the films and saves the JSON files in `ready`, while events and other files are still taken until stop().
    // Resolves once all that is on disk, however long that takes: true if this recording is still going on then.
    async endFilms(ready = {}) {
      const s = now;
      if (!s) return false;
      await endFilms(s);
      for (const [name, blob] of Object.entries(ready)) s.replace(name, blob);
      s.flush();
      await Promise.all([...s.pending]);
      return now === s;
    },
    // Ends the films, if they have not ended yet, and saves the JSON files in `ready` first. One may be a promise, that does not fail. Those in `slow` are promises, and follow
    // when they are made; one that fails is left out and named in `missing`. Resolves once everything is on disk (or the
    // disk has not been reached for 15 seconds).
    async stop(ready = {}, slow = {}) {
      const s = now;
      if (!s) return null;
      const ending = endFilms(s);
      const making = Object.entries(slow).map(([name, made]) => [name, Promise.resolve(made).catch((e) => void s.event('error', { where: name, text: e.message }))]);
      await ending;
      const seconds = s.t() / 1000;
      for (const [name, blob] of Object.entries(ready)) s.replace(name, await blob);
      s.flush();
      const onDisk = () => Promise.race([Promise.all([...s.pending]).then(() => true), wait(15000).then(() => false)]);
      await onDisk();
      const missing = [];
      for (const [name, made] of making) {
        const blob = await made;
        if (blob) s.write(name, blob);
        else missing.push(name);
      }
      clearInterval(s.flushing); // nothing may be written after the finish
      s.flush();
      const safe = await onDisk();
      const summary = safe ? await post(`/rec/${s.id}/finish`, JSON.stringify({ seconds })).catch(() => null) : null;
      stopWatchingPage(s);
      now = null;
      recordTo(null);
      return { id: s.id, folder: s.folder, seconds, bytes: s.bytes, safe, summary, missing };
    },
    reveal: (id) => post(`/rec/${id}/reveal`),
    list: () => fetch('/rec/list').then((r) => r.json()),
    // Throws with the reason, in words for the person.
    async trash(id) {
      const r = await fetch(`/rec/${id}/trash`, { method: 'POST' }).catch(() => null);
      if (r?.ok) return;
      const { error } = (await r?.json().catch(() => null)) ?? {};
      throw new Error(error ?? 'It could not be moved to the Trash. Is the Talk CAD window in Terminal still open?');
    },
    async free() {
      return (info.free = (await readFree()) ?? info.free);
    },
  };
}
