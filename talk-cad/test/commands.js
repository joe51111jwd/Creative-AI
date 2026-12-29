// The commands of the page, for tests that need no browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NO_COLOURS, colourAsked } from '../src/colours.js';
import { asksLast, asksLastAlone, asksList, earlierAsked } from '../src/earlier-parts.js';
import { fitsAsked } from '../src/fits.js';
import { howToAsked, howToSaid, pressNeeded, pictureToRemove } from '../src/how-to.js';
import { liftAsked } from '../src/load.js';
import * as model from '../src/model.js';
import { groupsPlayed } from '../src/motion.js';
import { aimAsked } from '../src/aim.js';
import { reachAsked } from '../src/reach.js';
import { ALL_RIGHT, TO_TRY, sayingsFor } from '../src/sayings.js';
import * as sides from '../src/sides.js';
import { standAsked } from '../src/stand.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const from = app.indexOf('const hinged =');
const to = app.indexOf('function heard(');
assert.ok(from > 0 && to > from);
const conditions = /const live = mode[\s\S]*?const now = \{[\s\S]*?\n  \};/.exec(app)?.[0]; // in drawSayings()
assert.ok(conditions);
const filming = [/^const allHidden = .*$/m, /^const canFilm = .*$/m, /^function whyNoFile\([\s\S]*?^}$/m].map((piece) => piece.exec(app)?.[0]);
assert.ok(filming.every(Boolean));

// The app's own tables of commands and its conditions for the list, for a part in this state. What a command calls in the app is only noted down,
// and for the light, the units, "never mind" and "new part" only when it would change something.
export function appWith({ part, pieces, inFlight = [], recording = false, mode = 'idle', lit = false, units = 'mm', waiting = [], example = false, round = {}, player = null, alone = true, finishing = false, asks = '', live = false, views = [], building = true, whichFile = 0, out = [], inside = false, retry = false, clicked = null, earlier = [], lastOne = null, viewMoved = 0, micOn = false, faults = [], past = [], future = [], invented = false, filmInMaking = false, records = true, listed = !recording, lastNamed = null, lastSaid = null, askHidden = false }) {
  const called = [];
  let answer = '';
  const known = {
    ...model, ...sides, groupsPlayed, aimAsked, liftAsked, reachAsked, asksLast, asksLastAlone, asksList, earlierAsked, howToAsked, pressNeeded, pictureToRemove, howToSaid: (...asked) => called.push('howToSaid') && howToSaid(...asked), colourAsked, NO_COLOURS, earlierParts: { besides: () => earlier, list: () => earlier }, lastOne, TO_TRY, ALL_RIGHT, shelved: null, resized: null, future, filmButton: () => ({ disabled: filmInMaking }), filmStop: filmInMaking, allBought: () => '', ALL_HIDDEN: 'Everything is hidden.', part, round, player, report: { faults }, why: null, finishing, building, whichFile, viewMoved, micOn, past, CORRECTING: 20000,
    standAsked,
    lastSaid,
    askHidden: () => askHidden,
    s: { part, ask: { text: asks }, asks: asks ? [asks] : [], talk: waiting, example, invented, units },
    camera: { live, views },
    inFlight: () => inFlight,
    turnView: (view) => called.push(`turn ${view}`),
    stage: { dataset: { mode } },
    viewer: { pieces, out, inside, turn: () => called.push('turn'), turnBy: () => called.push('turnBy'), boxOf: () => [[10, 0, 5], [30, 20, 15]] },
    playedValues: () => ({}),
    fitsAsked,
    fitView: () => called.push('fit'),
    rec: { mark: () => called.push('mark'), listed },
    recorder: records ? { on: recording, info: { home: '/me/recordings' } } : null,
    saving: false,
    sayAloud: (text) => {
      called.push('sayAloud');
      answer = text;
    },
    mode,
    lit: () => lit,
    mayRetry: retry,
    clickedStep: () => clicked,
    retryOffered: () => retry,
    bareUnit: () => units,
    canCancel: () => waiting.length > 0,
    undosLeft: () => past.length + (waiting.length > 0 ? 1 : 0),
    hasSteps: (p) => p.features.length > 0,
    askLight: (on) => mode === 'live' && on !== lit && called.push('light'),
    setUnits: (unit) => unit !== units && called.push('units'),
    cancelUnanswered: () => waiting.length && called.push('cancel'),
    newPart: () => (example || part.features.length || waiting.length) && called.push('new part'),
  };
  known.lastNamed = { name: lastNamed, of: known.s };
  const env = new Proxy(known, {
    has: (_, name) => typeof name === 'string' && !(name in globalThis),
    get: (_, name) => (typeof name === 'symbol' ? undefined : name in known ? known[name] : () => called.push(name)),
  });
  const { commandIn, splitCommand, commandAfter, all, now } = new Function('env', `with (env) { ${app.slice(from, to)}; ${filming.join('\n')} ${conditions} return { commandIn, splitCommand, commandAfter, now, all: [...COMMANDS, ...WHOLE_COMMANDS, ...(${recording} ? REC_COMMANDS : [])] }; }`)(env);
  // What the words call, or false.
  const runs = (words, via = 'typed') => {
    called.length = 0;
    const command = commandIn(words, all, alone);
    command?.run(via);
    return called.length > 0 && called.join();
  };
  // What the page itself answers to the words, or null.
  const answers = (words) => {
    answer = null;
    runs(words);
    return answer;
  };
  // The command at the start of a sentence and what is left after it, or null when Claude gets the whole sentence.
  const splits = (words) => {
    const { command, rest } = splitCommand(words);
    return command && [command.words, rest];
  };
  return { runs, answers, splits, commandIn: (words) => commandIn(words, all, alone), commandAfter, now, listed: sayingsFor(now) };
}
