// The page's side of the CAD workers. Rebuilds are coalesced: while one is
// running only the newest part waits, so a fast talker never builds a backlog.
// A step that never finishes, or takes the worker down, costs the worker: a new
// one is started and that step is left out until it or one of its sizes changes.
// What only gives a warning is looked for once the part shows, until something newer comes.
import { beltProblems } from './belt-check.js';
import { boreProblems } from './bore-check.js';
import { camProblems } from './cam-check.js';
import { carrierProblems, linkageProblems } from './linkage.js';
import { meshingProblems } from './meshing.js';
import { clone, paramsUsed, scopeOf } from './model.js';
import { mountProblems } from './mount-check.js';
import { rackProblems } from './rack-check.js';
import { railProblems } from './rail-check.js';
import { ringProblems } from './ring-check.js';
import { screwProblems } from './screw-check.js';
import { seatProblems } from './seat-check.js';
import { servoProblems } from './servo-check.js';
import { shaftProblems } from './shaft-check.js';
import { trace } from './trace.js';
import { wormProblems } from './worm.js';

const FILES_IDLE = 10000; // ms the file worker is kept after its last file: it holds a whole CAD engine in memory

/** What is wrong with the joints and ties of a part, as far as it can be told without building it. */
export const movementProblems = (part) => [linkageProblems, carrierProblems, meshingProblems, beltProblems, rackProblems, camProblems, ringProblems, screwProblems, wormProblems, shaftProblems, boreProblems, mountProblems, seatProblems, servoProblems, railProblems].flatMap((find) => find(part));

// The newer job's part, with what both were to show.
const join = (old, job) => ({
  part: job.part,
  ghosts: [...new Set([...old.ghosts, ...job.ghosts])],
  causes: [...old.causes, ...job.causes],
  still: old.still && job.still,
  theirs: old.theirs === false ? false : job.theirs ?? old.theirs,
  done: [...old.done, ...job.done],
});

// A step together with the sizes it uses.
function keyOf(f, part) {
  const scope = scopeOf(part);
  return JSON.stringify([f, [...paramsUsed(f, part)].sort().map((k) => [k, scope[k]])]);
}

// One CAD worker. `onStatus` hears of its loading, and of its failure to load. Once
// loaded, a step that takes too long or crashes it ends it, and `onDown` is told.
function startWorker(onStatus, onDown) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const waiting = new Map(); // the worker takes these in order, so only the first is being worked on
  let up = false;
  let over = false;
  let clock = 0;
  let serial = 0;

  const first = () => waiting.values().next().value;

  // The limit is for one step: each one starts the clock anew, and the last one's also
  // covers the work after it. An export names no steps, so there it is for the whole file.
  // Loading the engine, or waiting behind another call, does not count.
  function time() {
    clearTimeout(clock);
    if (up && waiting.size) clock = setTimeout(() => down('it took too long', 'took too long to build, so it was left out'), first().limit);
  }

  function end(reason, more = {}) {
    over = true;
    clearTimeout(clock);
    worker.terminate();
    const ahead = first();
    for (const job of waiting.values()) job.no(Object.assign(new Error(reason), { step: job.step, behind: job !== ahead, ...more }));
    waiting.clear();
  }

  function down(reason, verdict) {
    end(reason, { restarted: true, verdict });
    onDown();
  }

  function crashed(text) {
    if (up) down(text || 'it crashed', 'stopped the CAD engine, so it was left out');
    else onStatus({ type: 'failed', text: text || 'the CAD engine could not start' });
  }

  worker.onmessage = ({ data }) => {
    if (over) return;
    if (data.type === 'crash') return crashed(data.text);
    if (data.type === 'step') {
      first().step = data.id;
      return time();
    }
    if (data.type !== 'reply') {
      if (data.type === 'ready') {
        up = true;
        time();
      }
      return onStatus(data);
    }
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    time();
    if (data.error) job.no(new Error(data.error));
    else job.ok(data.out);
  };
  worker.onerror = (e) => {
    if (!over) crashed(e.message);
  };
  return {
    call: (msg, limit) => new Promise((ok, no) => {
      waiting.set(++serial, { ok, no, limit });
      worker.postMessage({ ...msg, id: serial });
      if (waiting.size === 1) time();
    }),
    busy: () => waiting.size > 0,
    end,
  };
}

export function createEngine({ onBuilt, onChecked, onPose = () => {}, onStatus, limit = 30000, exportLimit = 120000 }) {
  const stuck = new Map(); // keyOf a step that cost a worker -> what to say about it
  let builder;
  let next = null;
  let running = null;
  let current = null;
  let checking = null; // the check of the part that shows, until a newer one is asked for
  let checkedWell = false; // whether that check went through, and did not fail
  let touching = null; // the look at the ways of its joints, which comes after the check and the look at where they stand
  let showing = null; // the part that shows, until a newer one is asked for
  const costly = {}; // for each kind of look, the steps and sizes on which it cost a worker: it is not tried on them again

  let coming = false; // whether a piece is on the move, whose build comes when it rests
  let early = []; // told once that build is done
  let wake = () => {}; // ends the wait for it

  const start = () => (builder = startWorker(onStatus, start));

  // Files are made in a worker of their own, so the model keeps moving meanwhile.
  let files = null;
  let idle;
  function endFiles(reason) {
    clearTimeout(idle);
    files?.end(reason);
    files = null;
  }
  async function makeFile(msg) {
    clearTimeout(idle);
    const mine = (files ??= startWorker((m) => m.type === 'failed' && endFiles(m.text), () => (files = null)));
    try {
      return await mine.call(msg, exportLimit);
    } finally {
      if (files === mine && !mine.busy()) idle = setTimeout(endFiles, FILES_IDLE);
    }
  }

  // The part as the worker gets it, and what to say about the steps left out of it.
  // A step with a "blend" first loses only that: its solid may well build without.
  function without(part) {
    const problems = [];
    const features = part.features.map((f) => {
      let text = stuck.size && stuck.get(keyOf(f, part));
      if (!text) return f;
      if (f.blend !== undefined) {
        const { blend, ...sharp } = f;
        const first = text;
        text = stuck.get(keyOf(sharp, part));
        if (!text) {
          problems.push({ id: f.id, level: 'warning', text: `its joint was left sharp: the blend ${first.replace(', so it was left out', '')}` });
          return sharp;
        }
      }
      problems.push({ id: f.id, level: 'error', text });
      return { ...f, off: true };
    });
    return { part: { ...part, features }, problems };
  }

  // When a look fails, only its warnings are lost, and `tell` gets none. The worker stops it for a newer build,
  // whose own looks then follow.
  async function look(type, part, cause, tell = onChecked) {
    const key = JSON.stringify([part.features, part.params]);
    if (costly[type] === key) return tell([], part);
    const began = performance.now();
    const { stopped, problems } = await builder.call({ type }, limit).catch((e) => {
      if (e.restarted) costly[type] = key;
      return { stopped: true, problems: [] };
    });
    if (part !== showing) return;
    if (!stopped) trace(type, { ms: +(performance.now() - began).toFixed(1), problems }, cause);
    if (type === 'check') checkedWell = !stopped;
    tell(problems, part);
  }

  // Tells onPose() which pieces are in each other where the joints stand. With all of them closed nothing is out of its place.
  const lookAtPose = (part, cause) => (part.joints?.some((j) => j.now) ? look('pose', part, cause, onPose) : onPose([], part));

  // Only checked() waits for the check, and only lookedOver() for the looks at the joints after it.
  function lookOver(part, cause) {
    showing = part;
    checkedWell = false;
    const mine = (checking = look('check', part, cause).finally(() => {
      if (mine === checking) checking = null;
    }));
    const ways = (touching = mine.then(() => part === showing && lookAtPose(part, cause)).then(() => part === showing && part.joints?.length && look('touch', part, cause)).finally(() => {
      if (ways === touching) touching = null;
    }));
  }

  async function run() {
    let again = false;
    while (next || coming) {
      if (!next) {
        await new Promise((ok) => (wake = ok));
        continue;
      }
      const job = (current = next);
      next = null;
      let retried = false;
      const { part, problems } = without(job.part);
      try {
        const began = performance.now();
        const out = await builder.call({ type: 'build', part, ghosts: job.ghosts, singly: again }, limit);
        again = false;
        out.problems.push(...problems, ...movementProblems(job.part));
        trace('build', { ms: +(performance.now() - began).toFixed(1), steps: job.part.features.length, also: job.causes.slice(0, -1), volume: out.volume, box: out.box, problems: out.problems, part: job.part }, job.causes.at(-1));
        onBuilt(out, job.part, job.still, job.theirs);
        if (!next && !coming) lookOver(job.part, job.causes.at(-1));
      } catch (e) {
        const unbegun = e.restarted && e.behind; // it was the check before it that cost the worker
        if (!unbegun) trace('error', { where: 'CAD engine', text: e.message, step: e.step, part: job.part }, job.causes.at(-1));
        const bad = part.features.find((f) => f.id === e.step); // as it was built, perhaps without its blend
        if (bad) stuck.set(keyOf(bad, part), e.verdict);
        // With no step to blame, one more go: a new worker builds, and names, them all, one at a time.
        if (unbegun || (e.restarted && (bad || !again))) {
          again = !bad && !unbegun;
          next = next ? join(job, next) : job;
          retried = true;
        } else {
          again = false;
          onStatus({ type: 'broken', text: e.message });
        }
      }
      current = null;
      if (!retried) job.done.forEach((ok) => ok());
    }
    running = null;
  }

  start();
  return {
    // `ghosts` are the steps to light up. `still` is for changes that must not move
    // the person's view. `theirs` says in words what the person changed; it is null when
    // nothing changed and false for any other change, which a merged build then counts as.
    // Resolves once nothing is left to build.
    build(part, ghosts = [], cause = null, still = false, theirs = false) {
      const job = { part: clone(part), ghosts: [...new Set(ghosts)], causes: cause ? [cause] : [], still, theirs, done: early };
      early = [];
      coming = false;
      next = next ? join(next, job) : job;
      wake();
      checking = touching = showing = null;
      checkedWell = false;
      return (running ??= run());
    },
    // A piece is on the move: build() follows when it rests, and until then there is something left to build.
    expect() {
      coming = true;
      checking = touching = showing = null;
      checkedWell = false;
      running ??= run();
    },
    settled: () => running ?? Promise.resolve(),
    busy: () => Boolean(running),
    // Resolves once nothing is left to build, and the warnings of the check are in or lost: to true when they are in.
    async checked() {
      while (running || checking) await (running ?? checking);
      return checkedWell;
    },
    // The same, and what the look at the ways of the joints found is in too.
    async lookedOver() {
      while (running || checking || touching) await (running ?? checking ?? touching);
    },
    // Resolves once what was asked for so far is built, whatever is asked for after that.
    caughtUp: () => new Promise((ok) => {
      const job = next ?? current;
      if (coming) early.push(ok);
      else if (job) job.done.push(ok);
      else ok();
    }),
    // The id of the step that made a spot on the part that shows, or null. Any build goes first.
    async pick(group, point) {
      while (running) await running;
      return builder.call({ type: 'pick', group, point }, limit).catch(() => null);
    },
    // The box around one group of the part that shows, as it is before its joint moves it, or null. Any build goes first.
    async sizeOf(group) {
      while (running) await running;
      return builder.call({ type: 'size', group }, limit).catch(() => null);
    },
    // The volume and centre of what is printed of each group of the part that shows, before its joints move it:
    // { group: { volume, centre } }, or null. Any build goes first.
    async masses() {
      while (running) await running;
      return builder.call({ type: 'masses' }, limit).catch(() => null);
    },
    // What to buy for a part, as a list of { part, len, count }, or null. Any build goes first.
    async toBuy(part) {
      while (running) await running;
      return builder.call({ type: 'toBuy', part: clone(without(part).part) }, limit).catch(() => null);
    },
    // What onBuilt() gets, for a part that is not to be shown.
    unseen: (part) => makeFile({ type: 'build', part: clone(without(part).part), ghosts: [] }),
    // All that onBuilt() and the check would say about such a part.
    async problemsOf(part) {
      const { part: known, problems } = without(part);
      const out = await makeFile({ type: 'build', part: clone(known), ghosts: [], whole: true });
      return [...out.problems, ...problems, ...linkageProblems(part), ...carrierProblems(part), ...meshingProblems(part), ...beltProblems(part), ...rackProblems(part), ...camProblems(part), ...ringProblems(part), ...screwProblems(part), ...wormProblems(part), ...shaftProblems(part), ...boreProblems(part), ...mountProblems(part), ...seatProblems(part), ...servoProblems(part)];
    },
    export: (part, format) => makeFile({ type: 'export', part: clone(without(part).part), format }),
    // The same for a printer, without what is bought: { data, box, bought, pieces }, with the box around all that is in the file,
    // a list of { part, count } and how many pieces are in it.
    // The format 'flat' is an STL of a piece as modelled, however far its joint is open, lying on z = 0.
    toPrint: (part, format) => makeFile({ type: 'export', part: clone(without(part).part), format, toPrint: true }),
  };
}
