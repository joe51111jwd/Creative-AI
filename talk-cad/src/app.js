// Runs the session: what is heard and seen goes to Claude, what comes back
// changes the part, and every change is rebuilt and shown at once.
import { UNSAID_MOVEMENT, buildPrompt, talkToKeep, tookBackText } from './prompt.js';
import { CHECK_MODEL, USUAL, cannotAsk, connectClaude, errorCopy, passes, resetTime, usedUp } from './claude.js';
import { lastChangeAsked, lastChangeSaid, LISTS_PIECES, MM, RANK, aboutOne, afterVerdict, aloneNamed, aloneSteps, answersYesNo, applyLine, applySizes, asksAboutFault, asksForName, asOpenOrClose, asWritten, asksToSeeOpen, buyAsked, changedByOthers, changedNames, clone, closedPlace, copiesAsked, correctable, correctedSize, countedSaid, dropGuesses, dropStandIns, eachJointAsked, eachJointSaid, emptyPart, factorSaid, faults, faultsAsked, faultsSaid, faultsShown, findsFault, fileAsked, fileName, fileNamed, fileRefused, filesAsked, firstJointLine, fitLimits, forgetNotes, formatSize, gearingAsked, gearingSaid, goesBothWays, gotWorse, groupsIn, guessesAsked, guessesConfirmed, guessesSaid, guessesText, guessRatio, hasInside, hasNamed, howFarAsked, howFarSaid, inConflict, inUnit, isBody, isBought, isLength, isNameIn, isOnlyNamed, isPlural, isSpring, isStandIn, jointsNamed, jointsOpened, jointsStraightened, keepOwn, lastGone, limitSaid, lineForPiece, lineReader, longestSide, mayStartWithName, modelText, movedByTie, movedName, movesTogether, movingAsked, movingSaid, nameGiven, nameSize, nameToSave, onlyBought, onlyFiller, openedPartly, openGuesses, otherUnitsAsked, outNamed, paramsUsed, partsSaid, PIECE_FILES, pieceAlone, pieceFileAsked, pieceNamed, pieceRenamed, pieceSizeAsked, pieceToHide, piecesAsked, piecesBrought, piecesListed, piecesSaid, pivotsApartAsked, pivotsApartSaid, placedJoints, plainEdit, plainSizeAsked, plainSizes, plainWords, printAsked, putBackIn, pointsOnly, quickEdits, reallyMoves, reachLine, redesigned, rejectsLast, remade, removalNamed, removalOf, renameGroup, resetAsked, roomSaid, rulerSettled, saysOnlySize, saysWrong, scaleGuesses, scaleWhole, severalNamed, shownSize, sizeAsked, sizesAsked, sizesListed, sizeBefore, slidTo, sortLate, splitBefore, splitSentence, stepMade, steppedSize, stepsCounted, stepsMoved, stepsNamed, stepsRedone, stepsToRedo, stepsToUndo, stillWanted, stoppedShort, takenBackSaid, takeOut, tiedAs, toBase, turnedPartly, turnedRound, turnedTo, turnedUpOrDown, typedSize, unitOfAnswer, unitsAsked, unusedSizes, volumeAsked, volumeSaid, wholeFactor, wholeSizedSaid, wholeToSize, wholeSizeAsked, weightAsked, weightSaid, wholeSizeSaid, withLater, withOwnLabel, withoutChange, withoutStart, withThe, withTyped, workingJoints, wrongKind } from './model.js';
import { createAwake } from './awake.js';
import { buySaid, toBuy } from './bought.js';
import { boxOf, brighten } from './brighten.js';
import { cameraProblem, createCamera, current, cutPart, cutPiece, SIG_LENGTH } from './camera.js';
import { NO_COLOURS, colourAsked } from './colours.js';
import { asksLast, asksLastAlone, asksList, createEarlierParts, earlierAsked, MOST as MOST_EARLIER } from './earlier-parts.js';
import { createEngine } from './engine.js';
import { filmOf } from './film.js';
import { LONGEST_WAIT, createDurations } from './finish.js';
import { fitsAsked, fitsSaid, ownPrinter, printerNamed, toFit } from './fits.js';
import { createKeptMesh, shapeOf } from './kept-mesh.js';
import { createKeptPictures } from './kept-pictures.js';
import { picturesFromText, picturesToText } from './project-pictures.js';
import { hollowGuesses, hollowQuestion } from './hollow.js';
import { howToAsked, howToSaid, otherFileSaid, pressNeeded, pictureToRemove } from './how-to.js';
import { jointsOf } from './linkage.js';
import { createMeasure } from './measure.js';
import { changesLater, isOfLater, judgeOrder, newOrder, noteOrder, sortSteps } from './order.js';
import { questionsFrom } from './questions.js';
import { createPanel, faultText, pieceName, stepName, stepsOfPieces, stepsUsing } from './panel.js';
import { No3D, createViewer } from './viewer.js';
import { createVoice } from './voice.js';
import { EXAMPLE } from './example.js';
import { connectRecorder } from './recorder.js';
import { createRecordPanel } from './record-panel.js';
import { picturesToCheck, sidesTogether, toStudy, withRemembered } from './choose.js';
import { driversOf, groupsPlayed, roundOf, valuesAt } from './motion.js';
import { movementText } from './movement.js';
import { wayOf } from './stroke.js';
import { REMEMBERED, SIDE_NAMES, asksWhatsInside, centerAsked, closerAsked, fitAsked, insideAsked, movementWords, overAsked, sideAsked, sideShown, sidesMentioned, turnAsked, viewAsked, viewFrom } from './sides.js';
import { standAsked, standSaid } from './stand.js';
import { pictureNamed, piecesNamed, piecesOf, sidesFirst } from './pieces.js';
import { applySent, arrived, chainOf, closeSent, moveInTurn, moveTied, poseOf, settleSent } from './linkage.js';
import { liftAsked, liftSaid } from './load.js';
import { reachAsked, reachSaid } from './reach.js';
import { aimAsked, aimed } from './aim.js';
import { ALL_RIGHT, STARTS, TO_TRY, sayingsFor } from './sayings.js';
import { hasSteps, keptViews, madeFromWords, modelAfterStop, newestModel, readEvents, recordingFile, saidIn } from './newest.js';
import { keepFile, recording, trace } from './trace.js';
import { NEW_SIDE, knownBefore, newSide, seenAs, shownFirst, takenAfter } from './turned.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const stage = $('stage');
const STORE = 'talk-cad';
const UNDO_STORE = `${STORE}-undo`;
const KEPT_UNDOS = 20; // newest undo steps that outlast a reload
const QUIET = 100; // pause after a phrase before Claude is asked: only finished phrases get here
const PATIENCE = 2500; // longest wait for someone who keeps talking
const IDLE_LOOKS = 4; // looks in a row that change nothing before waiting for the person
const MOST_LOOKS = 60; // sides modelled without a word, per part
const MANY_STEPS = 6; // steps changed before the model is compared with the pictures again
const SETTLE = 800; // from keeping a new side to studying it
const BETWEEN = 3000; // from one look to the next
const ASKS = 8; // how many of its own questions Claude is reminded of
const WHICH_FILE = 30000; // how long the page waits to hear which kind of file to save
const JOIN = 5000; // how soon the next phrase must be heard to finish the one before
const GLIMPSE = 300; // longest that words without a camera wait for the model's own picture
const RETRY = 200; // how soon to try again when something is in the way
const LATELY = 8; // pictures taken with the last sentences, kept for when the part goes out of view
const JUDGED_SIDES = 3; // most photos, each of another side, that two models are judged by
const SIDE_PICTURES = 3; // kept of each side, of those they named and of those Claude did, as the newest may turn out not to show the part
const AGAIN = [3000, 10000, 30000]; // until a request that failed is tried again: the first time, the second, and from then on
const MOVEMENTS = 2; // most movements that go with one request
const SHOWN_LINES = 60; // of the conversation, on screen
const REMINDERS = 2; // most pictures of sides and pieces shown earlier that go with one request
const TOO_DARK = 'It is hard to see. Say "light on" to light it with the screen.';
const OTHER_TAB = 'This part was changed in another tab. Reload to go on with that one, or keep working here to replace it.';
const PAUSED = 'The last sides changed nothing, so I have stopped looking. Say what is missing, or press Model this view.';
const MOST_PICTURES = 6; // in one request; more would only make the answer slower
const SIGNED_OUT = 15000; // from one try to the next while Claude Code is signed out
const USED_UP = 5 * 60000; // and while the plan's usage limit holds
const MOST_AT_ONCE = 6; // full requests for sentences side by side, with the turn: the most that was measured (TRIED.md)
const TOGETHER = 4; // most pieces that are worked out at the same time
const READ = 60; // to read one character of what was said
const READ_LEAST = 2500; // shortest that a sentence stays before one of WORKING takes its place
const READ_MOST = 5000;
const WORKING = { // what Claude is busy with, until it says something itself
  shape: 'Working out the shape',
  words: 'Working on what you said',
  pictures: 'Working in the pictures',
  details: 'Working out the details',
  compare: 'Comparing with the pictures',
  design: 'Checking the design',
};
const SHOW_WAITED = 10000; // how long a request runs before the time since it was sent stands behind one of WORKING
const SHOW_CANCEL = 3000; // and before the button that calls it off shows, so that it does not flash by at a quick answer
const LONG_WAIT = 30000; // and before the time says how long it can take
const BRING_BACK = 20000; // how long a picture they took out can be brought back

const PICTURE_STORE = `${STORE}-picture`; // a small picture of the part, with the `time` of the part it shows
const PRINTER_STORE = `${STORE}-printer`; // the printer they named last, which "my printer" means from then on
const PICTURE_REST = 3000; // how long nothing changes before it is made
const PICTURE_MOST = 20000; // characters, which hold 15 KB

const store = {
  get: (k) => {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    const write = () => {
      try {
        localStorage.setItem(k, JSON.stringify(v));
        return true;
      } catch {
        return false; // full, or a private window: the session simply is not kept
      }
    };
    // The small picture is the first to make room for anything else.
    return write() || (k !== PICTURE_STORE && store.remove(PICTURE_STORE) && write());
  },
  // Whether there was anything to remove.
  remove: (k) => {
    try {
      const had = localStorage.getItem(k) !== null;
      localStorage.removeItem(k);
      return had;
    } catch {
      return false;
    }
  },
};

// Whether this tab was working on a part. The browser keeps this through a reload and the page of an update, and
// copies it to a duplicated tab. A new tab begins without it.
const HERE = `${STORE}-here`;
const thisTab = {
  hasPart: () => {
    try {
      sessionStorage.setItem(`${HERE}-try`, 'true');
      sessionStorage.removeItem(`${HERE}-try`);
      return sessionStorage.getItem(HERE) !== null;
    } catch {
      return true; // it cannot be told from a reload, where an empty page would look as if the part were lost
    }
  },
  keepsPart: (has) => {
    try {
      if (has) sessionStorage.setItem(HERE, 'true');
      else sessionStorage.removeItem(HERE);
    } catch {} // hasPart() finds the same
  },
};

const earlierParts = createEarlierParts(store, `${STORE}-earlier`, (part) => asFiled(part));

// Served from this computer, the page also records. It builds as they talk unless told only to record.
let trouble = ''; // what is wrong with the recording: it stays on screen until that changes
let unkept = ''; // that the browser could not keep the part: it stays on screen until a save works
let passing = { text: '', retry: false }; // the message that the next sentence clears
let mayRetry = false; // whether the Try again button was on offer when the sentence being heard came in
const recorder = await connectRecorder({ onStats: (m) => rec.stats(m), onTrouble: (text) => problem((trouble = text)), onCamera: (track) => rec.camera(track) });

const fresh = () => ({ part: emptyPart(), talk: [], ask: { text: '', params: [] }, asks: [], units: null, example: false, invented: false });
let s = fresh(); // everything worth keeping over a reload; `filed` is the part as the last recording saved it, `invented` whether it is made from words alone, `hollowAsk` the one question whether a body is really hollow, once it was asked, `later` the question kept for when they carry on
let past = [];
let future = [];
let stored = []; // the undo and redo steps as last written to the browser's storage
let mark = ''; // written with those steps and with the part they belong to, and new whenever they change
const newMark = () => `${Date.now()}-${Math.random()}`;
let picturesOf = newMark(); // written with the kept pictures and with the part they belong to, and new for each part
let inStore = null; // the part in the browser's storage as this tab last read or wrote it: any other is from another tab
let changedAt; // when the part last became another one, if that is known
let lastPart = null; // the part this page brought back, as asFiled() has it, until they go on with it or begin something else
let lastOne = null; // what is stored of the last part while this page is empty and only offers it
let pictured; // the `changedAt` of the part whose small picture this tab last read or wrote
let pictureTimer = 0;
let otherPart = null; // that other one, from when its tab saved it until this tab saves
let cleared = []; // what each "New part" and each opened project put away besides the part, which is in `past`, for when that is undone
let report = null;
let picked = null; // the step last clicked on in the model or pressed in the list, or named to see it closer, and when, its sizes, its plain numbers, what was said of it, and the steps and sizes that it is true for
let stopped = null; // what stopped the pieces where they stand, and the joints and sizes that it is true for
let meeting = null; // which pieces are in each other where they stand, and the joints and sizes that it is true for
let refused = null; // the step their own change broke, and the sentence that says so
let claude = null;
let blocked = ''; // why Claude cannot be asked at all: it stays on screen until a request succeeds
let serverGone = false; // whether that is because the server on this computer has stopped
let nextTry = 0; // when it may be asked again while blocked
let pause = 0; // from one try to the next while blocked
let tryTimer = 0;
const viewer = startViewer(); // before Claude is connected, whose answer would draw a page that has stopped here
const connecting = connectClaude().then((c) => {
  claude = c;
  draw();
  if (building) block({ code: c?.state });
});
let building = !recorder || store.get(`${STORE}-record-only`) !== true;
let why = null; // the event behind whatever happens next
let readUntil = 0; // when the sentence on screen has had its time
let readTimer = 0;
let waitedTimer = 0;
let requests = 0;
let partsKept = 0; // how many finished parts this recording has put aside for a next one
let edits = 0; // changes the person made themselves
let turn = null; // the request in flight
let timer = 0;
let waitingSince = 0;
let failedTask = null;
let againTimer = 0; // set while a request that failed waits to be tried again
let triedLast = new Set(); // the sentences that failed and got their one more try since Stop was pressed
let givenUp = new Map(); // those that failed in that try too -> what was said about it. The recording is saved without them
let misses = 0; // how many times in a row that was needed: requests that fail during one wait count once
let latest = null; // the newest picture Claude was given
let aside = []; // a look and a comparison that go on beside something else: overtaken by it, or begun during it
let crew = []; // the pieces being worked out side by side, each with a request of its own
let quicks = []; // the quick requests for words in flight or waiting, whose answers stand in until the full ones begin
let ahead = null; // the words that wait for the answer in flight to end, with the stand-ins they have already: one for each group of sentences
let coming = []; // the full requests for sentences after those of the turn, in the order they were said. Never any without a turn
let takenBack = null; // the model as it was right after a sentence was taken back while others were being answered, for as long as Redo may bring that back
let builds = null; // the builds asked for while beneath() has the stand-in off, each as the steps to show
let standing = null; // the stand-in of words that failed, for when they are tried again
const tried = new WeakMap(); // the sentences whose request failed -> all that were in it: they are tried again together, and with no others
const numbers = new WeakMap(); // the sentences that were sent in a full request -> a number that rises, and stays the same when one is tried again
let lastNumber = 0;
let order = newOrder(); // which sentence last changed what since Undo or Stop: see takeSaid()
let noted = []; // what `order` is made of, as { changes, sentence }
const answerOf = new WeakMap(); // for each undo step that a sentence made, its answer: see sortUndo()
const putOff = new WeakSet(); // the sentences whose question was stopped for a whole model: see stopWords()
let standIns = 0;
let judging = null; // the question whether a check made the model better, which nothing they say waits for
let checkWanted = false; // they asked for a comparison while a request was running
const good = new Map(); // step id -> its last version that built
let owed = null; // while the part is only roughed out: what was there before
const nothingLeft = () => ({ touched: [], sentences: [], errors: [], first: null, last: null });
let unmended = nothingLeft(); // steps, sentences and errors of answers that words overtook before they could be repaired, and the part from before the first and the last of them
let loose = []; // the last phrases that were answered but changed nothing: the next may finish them
let phrase = null; // pictures for the words being spoken now
let shots = []; // pictures for words not yet sent, each with the `words` it was taken for, if any
let lately = []; // the last pictures taken with a sentence, sent or not
let whichFile = 0; // until when a kind of file alone answers which one to save: 0 while that is not asked
let whichPiece = null; // the piece or list of pieces that question is about, or { except: names }, or null for the whole part
let toSave = []; // the files asked for along with a change that Claude makes: the kind, the piece or pieces as in whichPiece, the words of that change, and the request that answered them
let lastNamed = { name: null, of: null }; // the piece they named last, and the `s` it is in
let justSaid = null; // the last sentence, with the part from when it was said, the `s` that is in, and whether it resized the `whole` part on the spot or was `unclear` about that
let lastSaid = null; // the last answer on the page, the page's own or Claude's, and how it is read aloud
let cutOff = null; // the last spoken phrase, when it showed no movement by itself: the next may finish it
const CORRECTING = 20000; // ms in which "no, 4 mm" or "a bit more" is about the size changed last
let resized = null; // the one size the last sentence changed on the spot, which way and by how much, and the model and undo step from then
let closer = null; // the steps to go closer to once the engine has their solids
let viewMoved = 0; // when the last sentence turned or zoomed the view, or 0 when it did not
const takenOut = new WeakSet(); // pictures they took out, which a request in flight may still hold
let removed = null; // the last of those, while it can be brought back, and what was known of it
let adding = 0; // photos still being opened, which are asked about together
let shown = new Map(); // the last pictures of each side, and whether they named it or Claude did
let seenAt = new Map(); // when each side was last marked as seen
let named = []; // what each picture they named a side for looks like, with that side
// steps: how many answers have changed since the last comparison; changed: whether a size or a step has at all
// told: whether they know that the looks have stopped
// rest: when a recording went on with this part, and the model then: nothing is compared until one of them is out of date
// together: whether the model was compared with its best sides in one request
// mend: whether a full design made from words alone still has to be looked at for warnings; mended: those it was last checked for
const noLooks = () => ({ count: 0, idle: 0, last: 0, timer: 0, steps: 0, changed: false, sideFirst: false, told: false, together: false, rest: null, mend: false, mended: '' });
let auto = noLooks();
let playing = 0;
let shelved = null; // the person's own part and its undo steps while the example plays
let offeredLight = false; // once per session is enough
let spoken = []; // what was read aloud lately: its words, and until when the mic may still deliver them

// ---------- pieces ----------

function startViewer() {
  try {
    return createViewer({ canvas: $('view'), ruler: $('rule'), labels: $('dims'), onGrab: takeOver, onTurn: turnJoint, onRest: settleTurn, onLift: () => drawLooks(), onPick: pickStep });
  } catch (error) {
    if (error instanceof No3D) {
      $('engine').textContent = 'This browser cannot show 3D. Turn on graphics acceleration in the browser settings, then reload this page.';
      document.body.classList.add('no-3d');
      for (const control of document.querySelectorAll('button, input')) control.disabled = true;
    }
    throw error; // nothing below works without the view
  }
}

let built = null; // the part as the view last got it from the engine
let builtMesh = null; // and the mesh of it
let engineFailed = false; // it did not load, so nothing will be built
let early = null; // while the kept mesh of an opened part shows, until the engine has built it: its `shape`, and `over`, which end() resolves
const REST = 150; // ms without a step after which the hand rests
const TO_START = 400; // ms in which the pieces glide to where a round begins
let round = null; // one full round of how the model on show works, or null when nothing of it moves
let roundOfWhat = ''; // all that decides how that goes
let grabbed = null; // the undo step from a grab that stopped the playing, which the first move after it shares
let moving = null; // while a joint is moved by hand: its `id`, what caused it, the `angle` that does not show yet or null, the frame that will show it, and the clock that runs out when the hand rests
let player = null; // while a round plays: that round, the groups it is of when not everything plays, where the joints stand on screen, and how far along it is. The part stays as it is.
let pace = 1; // how fast it plays, kept until the page is loaded again

const engine = createEngine({
  limit: store.get(`${STORE}-build-limit`) ?? undefined, // only the tests set one
  onBuilt(out, part, still, theirs) {
    const same = early?.shape === shapeOf(part);
    if (early && !same && early.shape === shapeOf(s.part)) return; // asked for before that part was opened, whose own build follows
    viewer.show(out, still || same || Boolean(player) || viewer.pulling || Boolean(document.querySelector('#joints [type=range]:active')), jointsOf(part), placedJoints(part));
    built = part;
    builtMesh = out;
    keptMesh.changed();
    findRound();
    poseJoints(); // they may have moved on since it was asked for
    for (const [id, meshes] of Object.entries(out.ghosts ?? {})) {
      const f = part.features.find((x) => x.id === id);
      viewer.flash(meshes, ['hole', 'pocket', 'fillet', 'chamfer', 'shell'].includes(f?.type) || f?.op === 'cut', f?.group);
    }
    if (closer) viewer.closeUp(part.features.filter((f) => closer.includes(f.id)).map((f) => ({ meshes: out.ghosts?.[f.id], piece: f.group })));
    closer = null;
    const before = report?.problems ?? [];
    report = { empty: out.empty, box: out.box, volume: out.volume, bodies: out.bodies, belts: out.belts, problems: out.problems, faults: report?.faults ?? [] };
    for (const f of part.features) if (!f.off && !out.problems.some((p) => isError(p) && p.id === f.id)) good.set(f.id, clone(f));
    const repairable = turn && theirs === false; // Claude is still at it, and mends its own steps
    endEarly();
    $('engine').textContent = !out.empty ? '' : !part.features.length ? 'The model appears here.'
      : out.problems.some(isError) && !repairable ? 'Nothing can be built with these sizes.' : '';
    if (!turn) dropHollowAsk(); // an answer that is still coming may put the body back
    draw();
    tellRefused(part, before, theirs);
  },
  onChecked(problems) {
    const { faults } = report;
    report.problems = [...report.problems, ...problems]; // on the same report, which a request may hold on to
    report.faults = report.problems.filter((p) => p.overlap || p.loose || p.floating); // until then those of the build before show, so they don't blink
    if (problems.length || faults.length) draw();
  },
  // Only shown: a real arm can hit its own base too, so it is no fault for Claude to mend.
  onPose([deepest], part) {
    meeting = deepest ? { text: deepest.text, by: movable(part) } : null;
    drawMeeting();
  },
  onStatus(m) {
    if (m.type === 'failed') engineFailed = true;
    if (m.type === 'failed' || m.type === 'broken') endEarly();
    if (early) return; // its own line stays
    if (m.type === 'progress') $('engine').textContent = `Loading the CAD engine, ${Math.round((m.loaded / m.total) * 100)}%`;
    if (m.type === 'ready') $('engine').textContent = '';
    if (m.type === 'failed') $('engine').textContent = `The CAD engine did not load (${m.text}). Reload the page to try again.`;
    if (m.type === 'broken') problem(`The CAD engine stopped on that step: ${m.text}. Undo brings the last good model back.`);
  },
});

const camera = createCamera($('video'), {
  onViews: drawViews,
  onDark: offerLight,
  want() {
    if (!recorder) return {};
    const id = store.get(`${STORE}-device`);
    return { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 }, ...(id && { deviceId: { ideal: id }, facingMode: undefined }) };
  },
});
// Not of the example, nor of a model that is about to change.
const keptMesh = createKeptMesh(() => {
  if (s.example || !built || !builtMesh || builtMesh.empty || engine.busy()) return null;
  const shape = shapeOf(built);
  return shape === shapeOf(s.part) ? { shape, mesh: builtMesh } : null;
});
const keptPictures = createKeptPictures(() => ({ mark: picturesOf, views: camera.views }));
// Those of the part that is only offered stay until something new has begun.
const picturesChanged = () => lastOne || keptPictures.changed();
const measure = createMeasure({ canvas: $('measure-canvas'), onChange: drawReading });

let micOn = false; // as the Mic button shows it
const voice = createVoice({
  local: () => Boolean(recorder) && !building,
  onStart() {
    phrase = { start: camera.live ? camera.grab() : null, began: Date.now(), at: Date.now() };
  },
  onPartial(text) {
    if (phrase) phrase.at = Date.now();
    if (text) stir = 0.7;
    if (!text || echo(text)) return;
    caption(text, true);
  },
  onFinal(text, { others }) {
    const said = trace('words', { text, ...(others.length && { others }) });
    if (echo(text)) phrase = null;
    else heard(text, { cause: said, others });
  },
  onState(state, reason) {
    viewer.listen(state === 'on' ? loudness : null);
    $('mic').setAttribute('aria-pressed', String(state === 'on'));
    $('mic').textContent = state === 'on' ? 'Mic on' : state === 'starting' || state === 'pack' ? 'Mic starting' : 'Mic off';
    trace('mic', { state, reason });
    if (micOn !== (state === 'on')) {
      micOn = state === 'on';
      drawSayings();
    }
    if (micOn && MIC_OFF.includes($('said').textContent)) say('');
    const broke = Boolean(state === 'off' && reason && !['stopped', 'viewer_stopped', 'aborted'].includes(reason));
    rec?.words(state, reason, broke);
    if (broke && building) say(micCopy(reason));
  },
});

// How loud it is for the rule to show, from 0 to 1. Only a recording measures it; without one, words coming in stir the rule.
let stir = 0;
function loudness() {
  stir *= 0.9;
  return Math.max(stir * Math.random(), Math.sqrt(recorder?.loudness() ?? 0) * 2.2);
}

const midPhrase = () => Boolean(phrase) && Date.now() - phrase.at < 4000;

const micCopy = (reason) => {
  if (/not.?allowed|not_granted|denied|service/.test(reason)) {
    // In Claude's viewer Mic asks again. A browser that has the mic blocked does not.
    if (globalThis.claude?.use) return 'The mic is not allowed yet. Press Mic to allow it, or type below.';
    return 'The microphone is not allowed. Click the icon in the address bar, allow the microphone, then press Mic. On a Mac, also check System Settings, Privacy & Security, Microphone. Or type below.';
  }
  if (reason === 'audio-capture') return 'No microphone was found, or it could not be used. Connect or choose one, then press Mic, or type below.';
  if (reason === 'unavailable') return 'This browser cannot listen. Type below instead, or open the page in Chrome or Safari.';
  if (/limit|max|duration/.test(reason)) return 'The mic reached its time limit. Press Mic to go on.';
  return 'The mic stopped. Press Mic to go on, or type below.';
};

const MIC_OFF = ['The mic is off. Press Mic to turn it on again.', 'The mic is off, but your voice is still being recorded. Press Mic to turn it on again.'];
function turnMicOff() {
  voice.stop();
  say(MIC_OFF[rec?.keepsVoice ? 1 : 0]);
}
// Like a press on Mic while it is off. Has to run inside the click or the submit.
function turnMicOn() {
  if (micOn) return say('The mic is on already.');
  if (mode === 'idle' || mode === 'playing') startTalk({ carryOn: true });
  else voice.start();
}

const panel = createPanel({
  unit: () => s.units,
  shade: viewer.shade,
  onSize(name, value, unit) {
    if (!typeSize(name, value, unit)) return false;
    settleAsk(name);
    save();
    return true;
  },
  onPlain(plain, value, unit) {
    if (!typePlain(plain, value, unit)) return false;
    save();
    return true;
  },
  onConflict: takeRuler,
  onKeep: keepMine,
  onFocus: (name) => rebuild(stepsUsing(s.part, name), why, false, null),
  onPoint: (id) => rebuild([id], why, false, null),
  onPickStep: pressStep,
  onPointPieces: (groups) => rebuild(stepsOfPieces(s.part, groups), why, false, null),
  onHide: (id) => edit(() => {
    const f = s.part.features.find((x) => x.id === id);
    if (f.off) delete f.off;
    else f.off = true;
    byHand(f.off ? `I hid the step "${stepName(f)}" by hand. Keep it hidden unless I ask.` : `I showed the step "${stepName(f)}" again by hand. Do not hide it unless I ask.`);
  }),
  onRemove: (id) => removeSteps([id], `I removed the step "${stepName(s.part.features.find((f) => f.id === id))}" by hand. Do not add it again unless I ask.`),
  onForget: (text) => edit(() => {
    forgetNotes(s.part, [text]);
    byHand(removedNote(text));
    // Cancelling or undoing the answer goes back to these.
    for (const r of inFlight()) if (r.notes) r.notes = r.notes.filter((n) => n !== text);
  }),
  onGrab: takeOver,
  onTurn: turnJoint,
  onStop: (id) => stopThere([id]),
  onFix: () => ask('check'),
  onRest: settleTurn,
  canFollow,
});

// ---------- the part ----------

const stepsAndSizes = () => JSON.stringify([s.part.features, s.part.params]);

const POINTING = 30000; // how long "this" means the step that was clicked on

const newPick = (sizes = []) => ({ id: null, at: Date.now(), sizes, plain: [], text: '', by: stepsAndSizes() });

// The id of the step they have just clicked on, or null. The example is no part of theirs to change.
const clickedStep = () => (picked?.id && !s.example && Date.now() - picked.at <= POINTING && picked.by === stepsAndSizes() ? picked.id : null);

// Says which step made the spot clicked on, with its sizes, and marks those until the next click or change.
async function pickStep(spot) {
  const cause = why;
  if (picked?.text && $('said').textContent === picked.text) say('');
  const mine = (picked = newPick());
  draw();
  if (!spot) return;
  const stood = JSON.stringify(built.joints);
  const id = await engine.pick(spot.group, spot.point);
  const f = s.part.features.find((x) => x.id === id);
  if (!f || mine !== picked || mine.by !== stepsAndSizes() || stood !== JSON.stringify(built.joints)) return;
  markStep(mine, f);
  rebuild([id], cause, false, null);
}

// The same for a step whose name is pressed in the list, which also reaches one that is covered in the model.
function pressStep(id) {
  picked = newPick();
  markStep(picked, s.part.features.find((f) => f.id === id));
  rebuild([id], why, false, null);
}

const capital = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;

// The plain numbers of the marked step as rows for the list, in the unit on screen.
function plainRows({ id, plain }) {
  const f = s.part.features.find((x) => x.id === id);
  return plain.map(({ path, label, value, unit = 'mm' }) => ({ ...shownSize({ value, unit }, bareUnit()), label: capital(`${stepName(f)} ${label}`), at: { id, path } }));
}

const SIZES_SAID = 4; // with more on the line, plain numbers are left out; named sizes are always said

function markSizes(mine, f) {
  mine.id = f.id;
  mine.sizes = [...paramsUsed(f, s.part)];
  mine.plain = plainSizes(f);
}

function markStep(mine, f) {
  markSizes(mine, f);
  const sizes = mine.sizes.map((name) => {
    const { value, unit } = shownSize(s.part.params[name], s.units);
    return `${s.part.params[name].label.toLowerCase()} ${formatSize(value, unit)}`;
  });
  for (const { label, value, unit = 'mm' } of mine.plain.slice(0, Math.max(0, SIZES_SAID - sizes.length))) {
    const shown = shownSize({ value, unit }, bareUnit());
    sizes.push(`${label} ${formatSize(shown.value, shown.unit)}`);
  }
  const name = stepName(f);
  mine.text = `${capital(name)}${sizes.length ? `: ${sizes.join(', ')}` : ''}`;
  say(mine.text);
  draw();
}

// A joint moved by hand, with its slider or by the piece itself. `first` begins a new undo step.
// All but where the pieces stand waits until the hand rests, or a detailed model would lag behind it.
function turnJoint(id, angle, first) {
  const joint = s.part.joints?.find((j) => j.id === id);
  if (!joint) return; // an answer took it away during the drag
  if (player) {
    takeOver();
    first = true;
  }
  edits++;
  if (first) settleTurn(); // the move before it belongs to the undo step before
  if (first && !(grabbed && grabbed === past.at(-1))) {
    rememberByHand();
    drawUndo();
    $('redo').disabled = true;
  }
  grabbed = null;
  clearTimeout(moving?.clock);
  moving = { id, angle, cause: why, frame: moving?.frame ?? null, clock: setTimeout(settleTurn, REST) };
  engine.expect();
  if (moving.frame === null) followHand();
}

// Shows the pieces, the sliders and their numbers where the hand has them by now, and leaves all else to settleTurn().
// Any more moves within the same frame wait for the next one.
function followHand() {
  cancelAnimationFrame(moving.frame);
  const { id, angle } = moving;
  Object.assign(moving, { angle: null, frame: null });
  if (angle === null || !s.part.joints?.some((j) => j.id === id)) return;
  moving.frame = requestAnimationFrame(followHand);
  standAt(moveTied(s.part, id, angle), [id]);
  poseJoints();
  panel.pose(Object.fromEntries(s.part.joints.map((j) => [j.id, j.now])));
  drawStopped();
}

// Finishes a move by hand: the engine, the rest of the page and the store get it once, when the hand rests or lets go.
// Whatever takes the part as it is, or puts another in its place, calls this first.
function settleTurn() {
  if (!moving) return;
  followHand();
  const { cause, frame, clock } = moving;
  cancelAnimationFrame(frame);
  clearTimeout(clock);
  moving = null;
  engine.build(s.part, [], cause, true, null);
  draw();
  save();
}

// Stands the pieces of the model on show where the joints are now, or where playing has them, without the engine.
function poseJoints() {
  if (!built) return;
  const joints = built.joints?.map((j) => ({ ...j, now: player?.values[j.id] ?? s.part.joints?.find((x) => x.id === j.id && x.type === j.type)?.now ?? j.now }));
  const part = { ...built, joints };
  viewer.pose(jointsOf(part), Object.fromEntries((joints ?? []).map((j) => [j.id, j.now])), placedJoints(part));
}

// Puts the joints where moveTied() found that they go. An answer that is still to come leaves those that moved, and `asked`, as they are.
function standAt({ values, stuck, locked }, asked) {
  const moved = s.part.joints.filter((j) => values[j.id] !== j.now);
  for (const j of moved) j.now = values[j.id];
  for (const r of inFlight()) for (const id of [...asked, ...moved.map((j) => j.id)]) r.turned.add(id);
  const text = !stuck ? '' : locked ? 'The pieces lock here.' : `The ${movedName(s.part.joints.find((j) => j.id === stuck), s.part)} is at its end.`;
  if (text && text !== $('stopped').textContent) trace('shown', { where: 'stopped', text }, why);
  stopped = text ? { text, by: movable() } : null;
}

// The places where a piece runs into another that can become the end of its joint, by joint id.
function stopsToSet() {
  const open = (report?.problems ?? []).filter((p) => p.stop && s.part.joints?.some((j) => j.id === p.id && p.stop.at > j.min && p.stop.at < j.max));
  return new Map(open.map((p) => [p.id, p.stop]));
}

// Makes those places the ends of the joints `ids`, as one change.
function stopThere(ids) {
  const stops = stopsToSet();
  const joints = s.part.joints.filter((j) => ids.includes(j.id) && stops.has(j.id));
  if (!joints.length) return;
  const said = [];
  edit(() => {
    for (const { id } of joints) {
      const { end, at } = stops.get(id);
      said.push(setEnd(id, end, at, 'by hand, where it runs into another piece'));
    }
    report.problems = report.problems.filter((p) => !(p.meets && joints.some((j) => j.id === p.id)));
  });
  say(said.join(' '));
}

// Turns round the way that joints move, as turnedRound() reads it, as one change. They stay as far open as they are.
function turnRound({ name, turns }) {
  edit(() => {
    for (const { id, tie, line } of turns) {
      applyLine(s.part, line);
      if (line.tie) {
        const joint = s.part.joints.find((j) => j.id === id);
        joint.now = 0 - joint.now;
      }
      for (const r of inFlight()) {
        r.flipped.add(id);
        if (tie) r.flipped.add(tie);
        if (line.tie) r.turned.add(id);
      }
      byHand(`I turned round the way the joint "${id}" moves by hand: ${line.tie ? `${line.tie.follows ? 'the table' : line.tie.ratios ? 'both ratios' : 'the ratio'} of the tie "${tie}" is now ${line.tie.ratio ?? JSON.stringify(line.tie.follows ?? line.tie.ratios)}` : `its axis is now ${JSON.stringify(line.joint.axis)}`}. Keep it that way unless I ask.`);
    }
  });
  const names = severalNamed(name, s.part) ?? [name];
  say(`T${theNames(names).slice(1)} now ${turns.length > 1 ? 'go' : 'goes'} the other way.`);
}

// Makes `at` the end of a joint, for within edit(). An answer that is still to come leaves it so. Returns what to say.
function setEnd(id, end, at, how) {
  const joint = () => s.part.joints.find((j) => j.id === id);
  const { now } = joint();
  if (end === 'max' ? now > at : now < at) standAt(moveTied(s.part, id, at), [id]); // what is tied to it goes along
  applyLine(s.part, { joint: { ...asWritten(joint()), [end]: at } });
  inFlight().forEach((r) => r.limited.add(id));
  byHand(`I set the "${end}" of the joint "${id}" to ${at} ${how}. Keep that limit unless I ask.`);
  return `The ${movedName(joint(), s.part)} now stops ${placesText([joint()], [at])}.`;
}

// Makes `min` and `max` the ends of a joint, for within edit(). An answer that is still to come leaves them so.
function setBothEnds(id, min, max) {
  const joint = () => s.part.joints.find((j) => j.id === id);
  const own = joint();
  const to = Math.min(Math.max(own.now, min), max);
  if (to !== own.now) {
    // The new ends may lie wholly outside the old ones, so it first gets the room to go there.
    applyLine(s.part, { joint: { ...asWritten(own), min: Math.min(own.min, min), max: Math.max(own.max, max) } });
    standAt(moveTied(s.part, id, to), [id]); // what is tied to it goes along
  }
  applyLine(s.part, { joint: { ...asWritten(joint()), min, max } });
  inFlight().forEach((r) => r.limited.add(id));
  byHand(`I set the "min" of the joint "${id}" to ${min} and its "max" to ${max} myself. Keep those limits unless I ask.`);
}

// Makes the place that limitSaid() found the open end of the joint, or the two places its ends.
function limitJoint({ joint, name, from, at }) {
  if (from !== undefined) {
    const [low, high] = [from, at].map((end) => (joint.type === 'slide' ? inUnit(end, bareUnit()) : formatSize(end, 'deg')));
    const already = arrived(joint.min, from) && arrived(joint.max, at);
    if (!already) edit(() => setBothEnds(joint.id, from, at));
    return say(`The ${name} ${already ? 'already' : 'now'} goes from ${low} to ${high}.`);
  }
  if (arrived(joint.max, at)) return say(`The ${joint.group.replaceAll('_', ' ')} already stops ${placesText([joint], [at])}.`);
  let said;
  edit(() => (said = setEnd(joint.id, 'max', at, 'myself')));
  say(said);
}

// The joints that "it", or the piece with that name, means among those.
function stopsNamed(name) {
  const stops = stopsToSet();
  return (name ? jointsNamed(name, s.part) : workingJoints(s.part)).map((j) => j.id).filter((id) => stops.has(id));
}

// All that decides how far the pieces can go from where they stand.
const movable = (part = s.part) => JSON.stringify([part.joints, part.ties, part.params]);

// The lines go once anything has moved the pieces on, also an undo or an answer.
function drawStopped() {
  const text = stopped?.by === movable() ? stopped.text : '';
  if ($('stopped').textContent !== text) $('stopped').textContent = text;
  drawMeeting();
}

function drawMeeting() {
  const text = !player && meeting?.by === movable() ? meeting.text : '';
  if ($('meeting').textContent !== text) $('meeting').textContent = text;
}

// Brings tied pieces together again.
function takePose() {
  const pose = poseOf(s.part);
  for (const j of s.part.joints ?? []) j.now = pose[j.id];
}

// Every change of the part comes through here.
function rebuild(ghosts = [], cause = why, still = false, theirs = false) {
  takePose();
  if (builds) return void builds.push(ghosts);
  if (takenBack && asFiled(s.part) !== takenBack) [future, takenBack] = [[], null]; // an answer that went on has changed it since
  engine.build(s.part, ghosts, cause, still, theirs);
}

// Shows an opened part as it was last built, while the engine still builds it again.
async function showKeptMesh() {
  if (!hasSteps(s.part)) return;
  const shape = shapeOf(s.part);
  const mesh = await keptMesh.read(shape);
  if (!mesh || shape !== shapeOf(s.part) || engineFailed || !engine.busy() || (built && shapeOf(built) === shape)) return;
  endEarly();
  let end;
  const over = new Promise((ok) => (end = ok));
  early = { shape, over, end };
  built = clone(s.part);
  viewer.show(mesh, false, jointsOf(built), placedJoints(built));
  findRound();
  poseJoints();
  $('engine').textContent = 'This is your last model. The exact one is still being prepared.';
  $('engine').classList.add('early');
  draw();
}

function endEarly() {
  if (!early) return;
  early.end();
  early = null;
  $('engine').textContent = '';
  $('engine').classList.remove('early');
}

// Works out the round of the model on show when it may go another way than before.
function findRound() {
  const { joints = [], ties, params, motion, features } = built;
  const what = JSON.stringify([joints.map(({ now: _, ...joint }) => joint), ties, params, motion, features.map((f) => [f.group, f.off])]);
  if (what !== roundOfWhat) {
    roundOfWhat = what;
    round = roundFor(null);
  }
  if (!player) return;
  const next = player.groups ? roundFor(player.groups) : round; // what does not play may stand elsewhere by now
  if (next === player.round || JSON.stringify(next) === JSON.stringify(player.round)) return;
  if (next) beginRound(next, player.groups);
  else endPlay();
}

// The joints of the model on show, standing where they are in the part.
const jointsNow = () => (built.joints ?? []).map((j) => ({ ...j, now: s.part.joints?.find((x) => x.id === j.id)?.now ?? j.now }));

// The round of everything that moves, or of only these groups. Null when nothing of it moves.
function roundFor(groups) {
  try {
    return groups ? roundOf({ ...built, joints: jointsNow() }, groups) : roundOf(built);
  } catch {
    return null; // such as a size that is missing, which the build report tells
  }
}

// Sets off to the start of a round from where the pieces stand on screen.
function beginRound(next, groups) {
  const from = Object.fromEntries(jointsNow().map((j) => [j.id, player?.values[j.id] ?? j.now]));
  player = { round: next, groups, from, values: from, ms: 0, last: null, drivers: driversOf(built), frame: player?.frame };
}

// Plays only these groups, while all else stays where it is on screen.
function playAlone(groups) {
  if (String(player?.groups) === String(groups)) return;
  stopPlay();
  const alone = roundFor(groups);
  if (alone) startPlay(alone, groups);
  else say('That piece cannot move as it is now.');
}

function startPlay(next = round, groups = null) {
  cancelAnimationFrame(player?.frame);
  beginRound(next, groups);
  player.frame = requestAnimationFrame(playFrame);
  drawLooks();
  drawMeeting();
}

function playFrame(now) {
  player.frame = requestAnimationFrame(playFrame);
  const passed = now - (player.last ?? now);
  player.last = now;
  const ms = (player.ms += player.ms < TO_START ? passed : passed * pace);
  player.values = ms < TO_START ? onTheWay(ms / TO_START) : withinEnds(valuesAt(player.round, (ms - TO_START) / 1000));
  poseJoints();
  panel.pose(playedValues());
}

// Where playing has the joints of the part. One that an answer made another kind of joint is left out until it is built.
function playedValues() {
  const same = (s.part.joints ?? []).filter((j) => built.joints?.some((x) => x.id === j.id && x.type === j.type));
  return Object.fromEntries(same.filter((j) => Object.hasOwn(player.values, j.id)).map((j) => [j.id, player.values[j.id]]));
}

// Where the joints stand `k` of the way to the start of the round, with tied pieces kept together.
function onTheWay(k) {
  const { from, drivers, round: { moments } } = player;
  const to = moments[0].values;
  const part = { ...built, joints: built.joints.map((j) => ({ ...j, now: from[j.id] })) };
  return moveInTurn(part, drivers.map(({ id }) => [id, from[id] + (to[id] - from[id]) * k * k * (3 - 2 * k)])).values;
}

// A round may leave a hinge whole turns past its end, which looks the same as before them.
function withinEnds(values) {
  const near = { ...values };
  for (const { id, type, rise, min, max } of built.joints) {
    if (type === 'slide' || rise) continue;
    const past = values[id] > max ? values[id] - max : Math.min(values[id] - min, 0);
    const back = values[id] - Math.sign(past) * Math.ceil((Math.abs(past) - 1e-6) / 360) * 360;
    if (back >= min - 1e-6 && back <= max + 1e-6) near[id] = back;
  }
  return near;
}

function changePace(by) {
  pace = Math.min(Math.max(pace * by, 0.25), 4);
}

function endPlay() {
  cancelAnimationFrame(player?.frame);
  player = null;
}

// Leaves the pieces where they are on screen, as one undo step.
function stopPlay() {
  if (!player) return;
  const values = playedValues();
  endPlay();
  const joints = s.part.joints ?? [];
  const stand = Object.fromEntries(joints.map((j) => [j.id, Math.min(Math.max(+(values[j.id] ?? j.now).toFixed(4), j.min), j.max)]));
  if (joints.some((j) => stand[j.id] !== j.now)) {
    edits++;
    rememberByHand();
    standAt({ values: stand }, []);
    rebuild([], why, true, null);
    save();
  }
  poseJoints();
  draw();
}

// A hand on a slider or a piece stops the playing, and the move it makes goes on from there.
function takeOver() {
  const last = past.at(-1);
  stopPlay();
  grabbed = past.at(-1) === last ? null : past.at(-1);
}

const isError = (p) => p.level === 'error';

// A step's name as it reads inside a sentence, after "the".
const nameInside = (f) => stepName(f).replace(/^(the|an?) /i, '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

// Says which step the person's own change broke, and takes that back once the step builds again.
function tellRefused(part, before, theirs) {
  const errors = report.problems.filter(isError);
  if (refused && !errors.some((p) => p.id === refused.id)) {
    if ($('said').textContent === refused.text) {
      say('');
      if (turn && building) busy(true);
    }
    refused = null;
  }
  if (!theirs) return;
  const broken = part.features.find((f) => errors.some((p) => p.id === f.id) && !before.some((p) => isError(p) && p.id === f.id));
  if (!broken) return;
  refused = { id: broken.id, text: `The ${nameInside(broken)} cannot be built ${theirs}. Undo takes it back.` };
  say(refused.text);
}

// `at` is its place among the undo steps, on top unless later changes stay above it.
function remember(before, at = past.length) {
  const above = past.length - at;
  if (!s.example) keepOther(); // may add a step beneath this one
  past.splice(past.length - above, 0, before);
  if (past.length > 80) past.shift();
  future = [];
  cleared = cleared.filter((c) => past.includes(c.part));
}

const HANDS = ['turned', 'limited', 'flipped', 'removed', 'fixed', 'emptied']; // the sets of what they did by hand since a request was sent
const leftBefore = new WeakMap(); // for each undo step of a change by hand, what each request in flight had in those before it

function rememberByHand() {
  remember(clone(s.part));
  const known = (r) => ({ typed: new Map(r.typed), ...Object.fromEntries(HANDS.map((key) => [key, new Set(r[key])])) });
  leftBefore.set(past.at(-1), new Map(inFlight().map((r) => [r, known(r)])));
}

// What they had done by hand, since `mine` was sent, by the undo step at this place.
const leftAt = (at, mine) => past.slice(at).map((part) => leftBefore.get(part)?.get(mine)).find(Boolean) ?? mine;

// The requests that were sent before what the person does by hand now, so their answers do not know of it.
// What went in beside the turn counts until the turn is over, as its lines are then still put in anew.
const inFlight = () => [turn, ...(turn?.onTop ?? []), ...coming, ...quicks, ...aside, judging, ...crew].filter(Boolean);
const going = (mine) => !mine.dropped && inFlight().includes(mine);

// Not `fresh`, so it goes along with the next request instead of causing one.
// They never said it, so its `note` keeps it out of the list of what was said.
const byHand = (text) => s.talk.push({ who: 'person', text, note: true });
const removedNote = (text) => `I removed your note "${text}" because it is wrong. Do not note it again unless I say so.`;

const SIZED = 'with that size';
function edit(change, ghosts = [], theirs = 'after that change') {
  settleTurn();
  loose = [];
  edits++;
  rememberByHand();
  change();
  if (theirs === SIZED) auto.changed = true;
  rebuild(ghosts, why, false, theirs);
  draw();
  save();
}

// A name the person gives stays when Claude sends another.
function namePart(name) {
  edit(() => {
    applyLine(s.part, { rename: name });
    s.part.named = true;
  });
}

function takeName(name) {
  if (name !== s.part.name || !s.part.named) namePart(name);
}

function nameAloud(name) {
  takeName(name);
  say(`The part is called ${s.part.name}.`);
}

// Gives one piece another name as one edit. `taken` is whether another piece has that name.
function renamePiece({ group, name, taken }) {
  const [old, now] = [group, name].map((v) => v.replaceAll('_', ' '));
  if (taken) return say(`Another piece is already called ${now}.`);
  edit(() => {
    s.part = renameGroup(s.part, group, name);
    for (const f of renameGroup({ features: [...good.values()] }, group, name).features) good.set(f.id, f);
    byHand(`I gave the group "${group}" another name myself: it is now "${name}". It is still the same piece. Use "${name}" for it from now on, in every line, and no longer "${group}".`);
  });
  lastNamed = { name: now, of: s };
  say(`The ${old} ${isPlural(old) ? 'are' : 'is'} now called ${now}.`);
}

function saveNamed(name) {
  if (!hasSteps(s.part)) return say(nothingYet());
  takeName(name);
  askWhichFile(`Named it ${s.part.name}. Say which: STEP, STL, 3MF, GLB or project.`);
}

// The longest side, by which the first real size sets the scale of the guesses. Pictures show how big things are
// beside each other, so that holds for a real part. In a design one size says nothing about the rest: 0 scales nothing.
const scaleSide = () => (s.invented ? 0 : longestSide(report));

// Sets sizes the person gave, as one edit. `change` returns the names of the guesses that were scaled along.
// Returns what to add to the sentence shown when there were any.
function setSizes(names, change) {
  let scaled = [];
  const old = { ...s.part.params };
  edit(() => {
    scaled = change();
  }, [...new Set(names.flatMap((name) => stepsUsing(s.part, name)))], SIZED);
  noteScale(names, old);
  return scaled.length ? ' The other guesses were scaled to match.' : '';
}

// After sizes were set, by hand or by the answer `by`. `old` has the sizes from before.
function noteScale(names, old, by = null) {
  const guessed = names.filter((name) => old[name]?.source === 'guess');
  if (!guessed.some((name) => guessRatio(s.part, name, old[name], scaleSide(), new Set(guessed)))) return;
  outOfScale(by);
  scaleOwn((part) => {
    for (const name of names) part.params[name] ??= clone(old[name]);
    if (!by) return applySizes(part, names.map((param) => ({ param, ...s.part.params[param] })), scaleSide());
    Object.assign(part.params, Object.fromEntries(names.map((name) => [name, clone(s.part.params[name])])));
    for (const name of names) scaleGuesses(part, name, old[name], scaleSide(), by.sized, new Set([...by.touched, ...by.slid]));
  }, by);
}

// The part without and with what an answer in flight has changed gets the scale the model got, so that this can still be told
// apart when it is cut off: see takeBackHalf().
function scaleOwn(change, by = null) {
  for (const mine of inFlight()) if (mine.own && mine !== by && mine !== by?.words) [mine.own.from, mine.own.to].forEach(change);
}

// The part has another scale now, so what a comparison changed before that can't be taken back: it would
// come back in the old scale. Not for `by`, the answer that changed the scale itself.
function outOfScale(by = null) {
  for (const mine of inFlight()) if (mine !== by && mine.to) mine.from = null;
  if (!judging) return;
  dropJudge();
  setTimeout(() => { // looks and checks have waited for it
    sawSomething();
    checkIfWanted();
  });
}

function setSize(name, change) {
  const old = s.part.params[name];
  return setSizes([name], () => {
    change();
    for (const r of inFlight()) r.fixed.add(name);
    return scaleGuesses(s.part, name, old, scaleSide());
  });
}

// "Overall length is 160 mm, overall width is 60 mm and overall height is 30 mm."
function sizesSaid(lines) {
  const said = lines.map((l, i) => `${i ? l.label.toLowerCase() : l.label} is ${formatSize(l.value, l.unit)}`);
  const last = said.pop();
  return `${said.length ? `${said.join(', ')} and ` : ''}${last}.`;
}

const LISTED = 3; // more confirmed sizes than this are counted, as the list would be long to read or hear
const confirmedSaid = (lines) => (lines.length > LISTED ? `${lines.length} guessed sizes confirmed.` : sizesSaid(lines));

let misfit = null; // the sentence about a unit that did not fit, until a size is typed that does

// Whether the unit typed for the size `p` is of its kind. Says so when it is not.
function unitFits(p, unit) {
  const wrong = p ? wrongKind(p, unit) : null;
  if (wrong) say(wrong);
  else if (misfit && $('said').textContent === misfit) say('');
  misfit = wrong;
  return !wrong;
}

// Returns whether the size was taken.
function typeSize(name, value, unit) {
  if (!unitFits(s.part.params[name], unit)) return false; // gone when Claude removed it while they were typing
  const scaled = setSize(name, () => applyLine(s.part, { param: name, value, unit, source: 'typed' }));
  if (scaled) say(`${s.part.params[name].label} is ${formatSize(value, unit)}.${scaled}`);
  return true;
}

// Makes a plain number of a step follow the size `p`, also in the answers that do not know of it yet. Returns the name it got.
function namePlain(at, p) {
  const name = nameSize(s.part, at, p);
  for (const r of inFlight()) r.typed.set(name, at);
  return name;
}

// The same for a plain number of the step they clicked on, which becomes a size of its own.
function typePlain({ label, unit: shownIn, at }, value, unit) {
  if (!unitFits({ label, unit: shownIn }, unit)) return false;
  const step = () => s.part.features.find((f) => f.id === at.id);
  if (!step() || !plainSizes(step()).some(({ path }) => String(path) === String(at.path))) return false; // Claude changed it while they were typing
  const marked = picked?.id === at.id && picked.by === stepsAndSizes();
  edit(() => {
    namePlain(at, { label, value, unit: unit ?? shownIn, source: 'typed' });
    if (!marked) return;
    markSizes(picked, step()); // its other numbers can still be typed over
    picked.by = stepsAndSizes();
  }, [at.id], SIZED);
  return true;
}

// The two answers when a ruler in a picture says something else than a size they gave.
function takeRuler(name) {
  const { value, unit } = s.part.params[name].conflict;
  return typeSize(name, value, unit);
}

function keepMine(name) {
  edit(() => keepOwn(s.part.params[name]));
}

// The same in words. With more than one size that may be meant, it asks for the name and changes nothing.
function settleRuler({ use, names }) {
  const labels = names.map((name) => s.part.params[name].label.toLowerCase());
  if (names.length > 1) {
    const example = use ? `use the ruler for the ${labels[0]}` : `keep my ${labels[0]}`;
    const last = labels.pop();
    const choices = `${labels.join(', ')} or ${last}.`;
    return sayAloud(`Say for which size, as in "${example}": ${choices}`, `Say for which size: ${choices}`); // with the example read out, echo() would drop that very answer
  }
  const [name] = names;
  if (!use) {
    keepMine(name);
    const { value, unit } = s.part.params[name];
    say(`Kept ${formatSize(value, unit)} for the ${labels[0]}.`);
  } else if (takeRuler(name)) say(sizesSaid([s.part.params[name]]));
}

const NO_MODEL = 'There is no model yet. Say what you want made, or show a part.';

// The answer to "how thick is the wall": "The wall thickness is 3 mm, still a guess."
function sayKnownSize({ found: name, unit: heardIn }) {
  const p = s.part.params[name];
  const { value, unit } = shownSize(p, heardIn ?? s.units);
  const unsure = { guess: s.invented ? ', chosen for you' : ', still a guess', ruler: ', read from the ruler' }[p.source] ?? '';
  sayAloud(`The ${p.label.toLowerCase().replace(/^the /, '')} is ${formatSize(value, unit)}${unsure}.`);
}

// The answer to "how tall are the feet" when the step holds that as a plain number: "The feet height is 5 mm."
function sayPlainSize({ found: { step, label, ...size }, unit: heardIn }) {
  const { value, unit } = shownSize(size, heardIn ?? bareUnit());
  const name = `${stepName(step)} ${label}`.toLowerCase().replace(/^the /, '').replace(/\b(\w+) \1\b/, '$1'); // a step "wall" has a "wall thickness"
  sayAloud(`The ${name} is ${formatSize(value, unit)}.`);
}

// The answer to "how many feet are there" when no size counts them.
function sayCopies({ name, count }) {
  sayAloud(`There are ${count} ${name}.`);
}

// The answer to "how far does the lid open". While the movement plays, a piece is where it is on screen.
function sayHowFar(asked) {
  const now = (player && playedValues()[asked.joint.id]) ?? asked.joint.now;
  const way = movedByTie(asked.joint, s.part) ? wayOf(s.part, asked.joint.id) : null;
  sayAloud(howFarSaid({ ...asked, joint: { ...asked.joint, now } }, s.part, bareUnit(), way));
}

// The answer to "what are the joint limits" and "where are the joints now". While the movement plays, the joints are where they are on screen.
function sayEachJoint(asked) {
  const values = player ? playedValues() : {};
  sayAloud(eachJointSaid({ ...asked, joints: asked.joints.map((j) => ({ ...j, now: values[j.id] ?? j.now })) }, s.part, bareUnit()));
}

// The answer to "how far is it from the shoulder to the elbow". While the movement plays, the joints are where they are on screen.
function sayPivotsApart({ found: asked, unit }) {
  const values = player ? playedValues() : {};
  const part = { ...s.part, joints: s.part.joints.map((j) => ({ ...j, now: values[j.id] ?? j.now })) };
  sayAloud(pivotsApartSaid(asked, part, unit ?? bareUnit()));
}

// The answer to "how many axes does it have".
function sayMoving(counts) {
  sayAloud(movingSaid(counts, s.part));
}

// The answer to "how far can it reach", once a change made just before is built.
async function sayReach({ found: asked, unit }) {
  const about = s;
  await engine.caughtUp();
  const boxes = {};
  for (const group of new Set([...asked.groups, asked.base, asked.first.group])) boxes[group] = await engine.sizeOf(group);
  if (s !== about) return;
  sayAloud(reachSaid(asked, boxes, unit ?? bareUnit()) ?? 'The reach could not be measured.');
}

// The answer to "does anything collide" and "are there any problems", once a change made just before is built and checked.
const CHECK_WAIT = 3000; // ms to wait for that before it is said that it still goes on
async function sayFaults(kind) {
  const about = s;
  const checked = await Promise.race([engine.checked(), wait(CHECK_WAIT).then(() => null)]);
  if (s !== about) return;
  if (!hasSteps(s.part)) return sayAloud(NO_MODEL);
  if (s.part.features.every((f) => f.off)) return sayAloud('Everything is hidden, so nothing is checked. Say "show everything" first.');
  if (engineFailed || checked === false) return sayAloud('The model could not be checked, so I can\'t tell.');
  if (checked === null) return sayAloud('The model is still being checked. Ask again in a moment.');
  const wrong = faultsShown(s.part, report.faults).filter((fault) => kind === 'any' || fault[kind]);
  const found = wrong.map((fault) => faultText(fault, bareUnit()));
  // What the page tells beside the joints and the steps, or a "no" would go against it.
  if (kind === 'any' || kind === 'overlap') found.push(...report.problems.filter((p) => p.meets).map((p) => `${p.text}.`));
  const steps = kind === 'any' ? s.part.features.filter((f) => report.problems.some((p) => p.id === f.id && !p.meets)).length : 0;
  if (steps) found.push(`${steps} ${steps === 1 ? 'step has' : 'steps have'} a problem, told in the list of steps.`);
  sayAloud(faultsSaid(kind, found, { fixable: wrong.length > 0 && meansFix(), hidden: s.part.features.some((f) => f.off) }));
}

// The answer to "what is the gear ratio".
function sayGearing(asked) {
  sayAloud(gearingSaid(asked, bareUnit()));
}

// The answer to "what do I need to buy", once a change made just before is built.
async function sayToBuy(asked) {
  const about = s;
  await engine.caughtUp();
  if (s !== about) return;
  if (!hasSteps(s.part)) return sayAloud(NO_MODEL);
  const { part } = s;
  if (part.features.every((f) => f.off)) return sayAloud('Everything is hidden, so there is nothing to list. Say "show everything" first.');
  const list = await engine.toBuy(part);
  if (s !== about) return;
  if (!list) return sayAloud('What to buy could not be counted.');
  sayAloud(asked.kinds ? buySaid(list, asked) : partsSaid(part, list));
}

// The answer to "which sizes are still guesses".
function sayGuesses() {
  sayAloud(hasSteps(s.part) ? guessesSaid(s.part, s.units, s.invented) : NO_MODEL);
}

// The answer to "what are the sizes".
function saySizes() {
  sayAloud(hasSteps(s.part) ? sizesListed(s.part, s.units) : NO_MODEL);
}

// The answer to "what are the pieces" and "how many pieces are there".
function sayPieces() {
  sayAloud(piecesSaid(s.part));
}

// The answer to "how big is it", once a change made just before is built.
async function sayWholeSize({ found: asked, unit }) {
  const about = s;
  await engine.caughtUp();
  if (s !== about) return;
  if (!report?.box) return sayAloud(NO_MODEL);
  sayAloud(wholeSizeSaid(asked, built, report.box, unit ?? bareUnit(), s.invented));
}

// The answer to "how big is the lid", measured as it is closed, however far open it stands.
async function sayPieceSize({ found: { asked, name, group }, unit }) {
  const about = s;
  await engine.caughtUp();
  const box = await engine.sizeOf(group);
  if (s !== about) return;
  if (!box) return sayAloud(`The ${name} could not be measured.`);
  sayAloud(wholeSizeSaid(asked, built, box, unit ?? bareUnit(), s.invented, name));
}

// The answer to "will it fit on my printer" and "does it fit in a 200 mm cube".
async function sayFits({ found, unit }) {
  const about = s;
  const named = printerNamed(found);
  if (named) store.set(PRINTER_STORE, named);
  const asked = ownPrinter(found, store.get(PRINTER_STORE));
  await engine.caughtUp();
  if (s !== about) return;
  if (!report?.box) return sayAloud(NO_MODEL);
  const whole = report.box;
  const pieces = [];
  for (const piece of toFit(asked, built)) pieces.push({ ...piece, box: piece.group === null ? whole : await engine.sizeOf(piece.group) });
  if (s !== about) return;
  sayAloud(fitsSaid(asked, pieces, unit ?? bareUnit()));
}

// The answer to "how heavy is it", "how much does the forearm weigh" and "how much filament do I need", once a change made just before is built.
function sayWeight(asked) {
  return sayFromMasses(asked, weightSaid, bareUnit(), asked.filament ? 'measured' : 'weighed');
}

// The answer to "what is the volume".
function sayVolume({ found, unit }) {
  return sayFromMasses(found, volumeSaid, unit ?? bareUnit(), 'measured');
}

async function sayFromMasses(asked, answer, unit, done) {
  const about = s;
  await engine.caughtUp();
  if (s !== about) return;
  if (!report?.box) return sayAloud(NO_MODEL);
  const masses = await engine.masses();
  if (s !== about) return;
  sayAloud((masses && answer(asked, built, masses, unit)) ?? `${asked.name ? `The ${asked.name}` : 'It'} could not be ${done}.`);
}

// The answer to "will it tip over", once a change made just before is built.
async function sayStanding() {
  const about = s;
  await engine.caughtUp();
  if (s !== about) return;
  if (!report?.box) return sayAloud(NO_MODEL);
  const masses = await engine.masses();
  if (s !== about) return;
  sayAloud((masses && standSaid(built, builtMesh, masses, bareUnit())) ?? 'I could not work out whether it stands.');
}

// The answer to "how much can it lift", once a change made just before is built.
async function sayLift() {
  const about = s;
  await engine.caughtUp();
  if (s !== about) return;
  if (!report?.box) return sayAloud(NO_MODEL);
  const masses = await engine.masses();
  if (s !== about) return;
  sayAloud((masses && liftSaid(built, masses, bareUnit())) ?? 'What it can lift could not be worked out.');
}

// Claude is told what they took back, or its next look would make the same change again.
// Undos and redos in a row share one line, which says what is still taken back.
const PUT_BACK = 'I put that change back.';
const isBlank = (part) => JSON.stringify(part) === JSON.stringify(emptyPart());

// The notes the person has removed in `a` but not in `b`.
const forgottenOnlyIn = (a, b) => (a.forgotten ?? []).filter((n) => !b.forgotten?.includes(n));

function tookBack(before, after) {
  if (!isBlank(before)) for (const n of forgottenOnlyIn(before, after)) s.talk.push({ who: 'undo', text: `I put your note "${n}" back. You may use it again.` });
  const names = changedNames(before, after);
  if (isBlank(before) || !Object.values(names).flat().length) return; // blank: "New part" was undone, which Claude never made
  let line = s.talk.at(-1);
  if (!line?.undone) s.talk.push((line = { who: 'undo', undone: [] }));
  line.undone.push(names);
  line.text = tookBackText(line.undone);
}

function putBack(before, after) {
  if (!isBlank(after)) forgottenOnlyIn(after, before).forEach((n) => byHand(removedNote(n)));
  if (isBlank(after) || !Object.values(changedNames(before, after)).flat().length) return;
  const line = s.talk.at(-1);
  if (!line?.undone?.length) return s.talk.push({ who: 'undo', text: PUT_BACK });
  line.undone.pop();
  line.text = line.undone.length ? tookBackText(line.undone) : `${line.text} ${PUT_BACK}`;
}

// Moves up to `times` versions from one list to the other, and returns how many there were.
function step(from, to, tell, times = 1) {
  loose = [];
  const many = Math.min(times, from.length);
  if (!many) return 0;
  takenBack = null;
  stopTurn();
  for (let i = 0; i < many; i++) stepOnce(from, to, tell);
  toSave = toSave.filter(({ by }) => !by?.before || past.includes(by.before)); // the change it was for is taken back
  rebuild();
  draw();
  if (owed || auto.mend) sawSomething();
  save();
  saveIfReady();
  return many;
}

function stepOnce(from, to, tell) {
  const before = clone(s.part);
  const left = conversation();
  to.push(before);
  s.part = from.pop();
  const { partEnds } = s.part;
  delete s.part.partEnds;
  good.clear();
  const back = cleared.find((c) => c.part === s.part);
  const again = cleared.find((c) => c.blank === s.part);
  const opened = [back, again].find((c) => c?.opened);
  if (!opened) tell(before, s.part); // Claude did not open the project
  if (partEnds) before.partEnds = true; // the way back crosses the same "New part"
  if (!s.part.features.length) owed = null;
  setAsk('');
  if (opened) swapTalk(opened, back ? { blank: before } : { part: before }, left);
  else if (back) bringBack(back, before);
  else if (again) clearAgain(again, before, left);
  else if (!s.part.features.length) forgetSides();
}

// The stand-in for words that have changed nothing else yet, or null.
function onlyStandIn() {
  const stand = turn ? turn.stand : standing;
  return stand?.before && !stand.begun ? stand : null;
}

// Their own words that have changed nothing yet, but for a stand-in: still waiting, or in the request in flight.
function unanswered() {
  const sent = turn?.said ?? [];
  const begun = coming.filter((mine) => mine.before).flatMap(({ said }) => said);
  const waiting = s.talk.filter((t) => t.fresh && !sent.includes(t) && !begun.includes(t) && !isIn(t));
  return turn?.before && !onlyStandIn() ? waiting : [...sent, ...waiting];
}

// A check or a look they asked for themselves, which has no words of theirs, while it has changed nothing yet.
const askedFor = () => [turn, ...aside].filter((mine) => mine?.asked && !mine.said.length && !mine.before);
// The requests that cancel() would stop for them. One that the app began by itself does not count, however long it runs.
function cancellable() {
  const words = unanswered();
  return [...[turn, ...coming].filter((mine) => mine?.said.some((t) => words.includes(t))), ...askedFor()];
}
const canCancel = () => unanswered().length > 0 || checkWanted || askedFor().length > 0;

// The sides it was given get no look of their own any more.
function countAsStudied(mine) {
  for (const v of camera.views) if (mine.given?.some((p) => p.shot && shows(p.shot, v))) v.sent = true;
  picturesChanged();
}

// Stops one of those and leaves what the app began by itself alone. It does not come back by itself either.
function dropAsked(mine) {
  if (mine.notes) s.part.notes = mine.notes;
  if (isCheck(mine)) {
    auto.changed ||= mine.uncompared?.changed; // it is still compared when Stop is pressed
    mine.uncompared = null;
    if (bestSides()) auto.together = true;
  } else {
    countAsStudied(mine);
  }
  if (mine !== turn) return dropAside([mine]);
  mine.stop.abort();
  turn = null;
  shots = [];
  busy(false);
}

const cancelledText = (words) => `I cancelled what I just asked for ("${words.map((t) => t.text).join(' ')}"). Do not do it unless I ask again.`;

// Cancels all they asked for that has changed nothing yet, and returns whether there was any.
function cancel() {
  if (!canCancel()) return false;
  const words = unanswered();
  const asked = askedFor();
  checkWanted = false;
  asked.forEach(dropAsked);
  if (words.length) {
    if (turn?.said.length && !turn.before && turn.notes) s.part.notes = turn.notes;
    const early = ahead?.before || ahead?.stands.some((stand) => stand.before);
    beneath(dropAhead);
    const stand = onlyStandIn();
    if (stand) takeBackStandIn(stand);
    stopTurn();
    if (stand || early) rebuild();
    // Claude is told, or its next look would do what they asked for anyway.
    s.talk.push({ who: 'undo', text: cancelledText(words) });
  }
  draw();
  if (asked.length || owed || auto.mend) sawSomething();
  if (asked.length) freeAside();
  save();
  saveIfReady();
  return true;
}

// "Never mind" takes back nothing that is in the model already: people also say it when they mean nothing by it.
function cancelUnanswered() {
  if (cancel()) say('Cancelled that.');
}

// How many of the versions to go back or forward to are of the part on screen, before the way crosses a "New part".
const changesHere = (versions) => versions.length - 1 - versions.findLastIndex((p) => p.partEnds);
const changesText = (n) => (n === 1 ? '1 change' : `${n} changes`);

// What the one step that was just taken changed, or null when it crossed into another part. `left` is the version it came from.
const changeSaid = (left, again) => (left.partEnds ? null : takenBackSaid(left, s.part, s.units, again));

// The answer to "what did you change", from the newest undo step of this part.
function sayLastChange() {
  const before = past.at(-1);
  sayAloud((before && !before.partEnds && lastChangeSaid(before, s.part, s.units)) || 'Nothing has changed yet.');
}

// What they said that has no whole answer yet, or one that waits for an earlier sentence, in the order it was said: each with its request,
// if that is out, and its stand-in. An answer that is all in and changes nothing leaves nothing to take back.
function sentencesInFlight() {
  const empty = (mine) => (mine === turn ? mine.ended && !mine.before : mine.landed && mine.over && !mine.held.length && !mine.lines.some(beginsFull));
  const sent = [turn, ...coming].filter((mine) => mine?.said.length && !empty(mine)).map((mine) => ({ said: mine.said, mine, stand: mine.stand }));
  let waiting = s.talk.filter((t) => t.fresh && !onItsWay(t));
  const shown = [];
  for (const stand of [standing, ...(ahead?.stands ?? [])].filter(Boolean)) {
    const said = waiting.filter((t) => (stand === standing ? stand.said : stand.of).includes(t));
    if (said.length) shown.push({ said, stand });
    waiting = waiting.filter((t) => !said.includes(t));
  }
  const place = ({ said }) => s.talk.indexOf(said[0]);
  return [...sent, ...shown, ...questionsFor(waiting).map((said) => ({ said }))].sort((a, b) => place(a) - place(b));
}

// The one said last while others are in flight too, or nothing: cancel() and step() do for a single one.
function lastOfSeveral(sentences = sentencesInFlight()) {
  const last = sentences.at(-1);
  return sentences.length > 1 || coming.includes(last?.mine) ? last : undefined;
}

// How many times undo() finds something to take back.
function undosLeft() {
  const sentences = sentencesInFlight();
  if (!lastOfSeveral(sentences)) return past.length + (canCancel() ? 1 : 0);
  const theirs = [turn, ...coming, ahead, standing].map((mine) => mine?.before);
  return sentences.length + past.filter((p) => !theirs.includes(p)).length;
}

// Takes back only what they said last, and the answers to the other sentences go on. Returns what to say about it, or null when
// there are no others, or its change cannot be told from the rest.
function takeBackLast() {
  const last = lastOfSeveral();
  if (!last) return null;
  const { said, mine } = last;
  const inModel = Boolean(mine?.before) && (!mine.stand || mine.stand.begun);
  if (inModel && past.includes(mine.before) && leftBefore.has(past.at(-1))) return takeBackByHand();
  const was = withoutAhead() ?? clone(s.part);
  if (inModel) takenBack = null; // what was taken back before it can still follow it
  if (!inOneBuild(() => takeOutSentence(last))) return null;
  checkWanted = false;
  loose = [];
  said.forEach((t) => delete t.fresh);
  toSave = toSave.filter(({ words }) => !said.includes(words));
  shots = shots.filter(({ words }) => !said.includes(words));
  let text = 'Cancelled that.';
  if (inModel) {
    const now = withoutAhead() ?? s.part;
    future.push(was);
    takenBack = asFiled(s.part);
    good.clear();
    tookBack(was, now);
    setAsk('');
    text = takenBackSaid(was, now, s.units) ?? 'Took that back.';
  } else s.talk.push({ who: 'undo', text: cancelledText(said) });
  stopRequest(mine);
  if (!s.talk.some((t) => t.fresh && tried.has(t) && !onItsWay(t))) stopAgain();
  goOnWithOthers();
  return text;
}

// A change by hand on top of that sentence goes first. Those in flight no longer have to leave it alone.
function takeBackByHand() {
  const hands = leftBefore.get(past.at(-1));
  takenBack = null;
  loose = [];
  stepOnce(past, future, tookBack);
  for (const [mine, before] of hands) Object.assign(mine, before);
  rebuild();
  takenBack = asFiled(s.part);
  goOnWithOthers();
  return changeSaid(future.at(-1)) ?? 'Took that back.';
}

function goOnWithOthers() {
  draw();
  sendWaiting();
  sawSomething();
  freeAside();
  save();
  saveIfReady();
}

// Takes what a sentence has put in out of the model, from under what others have put on top. Returns false, and leaves all as it is,
// when it cannot be told apart.
function takeOutSentence({ said, mine, stand }) {
  const waits = Boolean(ahead?.stands.includes(stand));
  const apart = Boolean(withoutAhead());
  const made = mine?.own?.to.features.filter((f) => !mine.own.from.features.some(({ id }) => id === f.id)) ?? [];
  for (const other of inFlight()) { // one that was sent the part with its steps may send them again
    for (const { id } of made) if (other.mending || other.part?.features.some((f) => f.id === id)) other.removed.add(id);
  }
  const takeOutAll = () => {
    if (mine) {
      const { own } = mine;
      Object.assign(mine, { stand: waits ? null : stand, from: own?.from ?? null, to: own?.to ?? null });
      if (!takeOutAnswer(mine)) {
        mine.stand = stand;
        return false;
      }
      if (mine !== turn) turn.onTop = turn.onTop.filter((other) => other !== mine);
    }
    if (stand) endQuick(stand);
    if (waits) takeOutWaiting(stand, apart);
    rebuild();
    return true;
  };
  if (mine === turn && mine) return beneath(takeOutAll);
  if (mine) {
    mine.beside = true;
    const out = inPlace(mine, takeOutAll);
    mine.beside = false; // or ask() would go on with it as one that is in
    return out;
  }
  if (stand && stand === standing) {
    standing = null;
    takeBackStandIn(stand);
  }
  forgetOrder(said);
  return beneathAhead(takeOutAll);
}

// The stand-in of one sentence in `ahead`. Not `apart`, there is a change by hand on top, whose undo step has it as well.
function takeOutWaiting(stand, apart) {
  const { before } = ahead;
  leaveAhead([stand], apart);
  takeOutStandIns(stand);
  if (apart || !before) return;
  for (const part of past) takeOutStandIns(stand, stand.sent, part);
  past = past.filter((p, i) => p !== before || JSON.stringify(p) !== JSON.stringify(past[i + 1] ?? s.part));
  stored = [];
}

// Ends the request of a sentence that was taken back, and gives the turn to the next one if it had that.
function stopRequest(mine) {
  if (!mine) return;
  mine.stop.abort();
  if (mine === turn) {
    notCompared(mine);
    passOn(mine);
    return endTurn();
  }
  coming = coming.filter((other) => other !== mine);
  mine.free?.();
}

// While several sentences are in flight each of them is a step, the one said last first. For a single one, words without an answer yet,
// or a check or look they asked for, count as the first step. Infinity is everything, back to the start of this part.
function undo(steps = 1) {
  settleTurn();
  let single = 0;
  let last = null;
  for (let text; Number.isFinite(steps) && single < steps && (text = takeBackLast()); single++) last = text;
  const left = steps - single;
  const cancelled = left && cancel() ? 1 : 0;
  const done = single + cancelled + step(past, future, tookBack, steps === Infinity ? changesHere(past) : left - cancelled);
  const changes = changesText(done);
  if (!done) say('Nothing to undo.');
  else if (Number.isFinite(steps) && done < steps) say(`Took back ${changes}, there was nothing more to undo.`);
  else if (done > 1) say(`Took back the last ${changes}.`);
  else say(last ?? (cancelled ? 'Cancelled that.' : null) ?? changeSaid(future.at(-1)) ?? 'Took that back.');
}

// Infinity is everything that was taken back in this part.
function redo(steps = 1) {
  settleTurn();
  const done = step(future, past, putBack, steps === Infinity ? changesHere(future) : steps);
  if (!done) say('Nothing to redo.');
  else if (Number.isFinite(steps) && done < steps) say(`Put back ${changesText(done)}, there was nothing more to redo.`);
  else say(done > 1 ? `Put back ${changesText(done)}.` : changeSaid(past.at(-1), true) ?? 'Put it back.');
}

// What belongs to the part on screen besides the part itself.
const conversation = () => ({
  talk: s.talk, asks: s.asks, ask: s.ask, later: s.later, filed: s.filed, units: s.units, invented: s.invented, hollowAsk: s.hollowAsk, shown, named,
  picturesOf, pictures: camera.views.map((shot) => ({ shot, seen: shot.seen })), // forgetSides() takes `seen` off them
});

// Puts pictures back before those there are now, and what was seen in them.
function returnPictures(pictures, of) {
  keepOut();
  picturesOf = of;
  for (const { shot, seen } of pictures) if (seen) shot.seen = seen;
  camera.putBack(pictures.map((p) => p.shot));
  showNewest();
}

function showNewest() {
  if (mode !== 'photo') return;
  const newest = camera.views.at(-1);
  if (newest) $('still').src = newest.url;
  $('still').hidden = !newest;
}

// "New part" was undone: `blank` is what it had made, and `since` what was said and shown after it.
function bringBack(c, blank) {
  const { talk, asks, ask, later, filed, invented, hollowAsk } = c;
  for (const t of s.talk) t.id ??= newMark(); // tells after a reload which lines the redo leaves
  Object.assign(c, { blank, since: { talk: s.talk, invented: s.invented, hollowAsk: s.hollowAsk, views: camera.views, picturesOf } });
  Object.assign(s, { talk: [...talk, ...s.talk], asks: [...asks, ...s.asks].slice(-ASKS), later, filed, invented, hollowAsk });
  showTalk();
  shown = new Map([...shown, ...c.shown]);
  named = [...named, ...c.named];
  returnPictures(c.pictures, c.picturesOf);
  setAsk(ask.text, ask.params);
}

// And its redo, which leaves only what was said and shown after it.
function clearAgain(c, part, left) {
  const { since } = c;
  const later = new Set(since.views.map(current));
  const stay = left.pictures.filter((p) => later.has(p.shot));
  Object.assign(c, left, { part, talk: s.talk.filter((t) => !since.talk.includes(t)), pictures: left.pictures.filter((p) => !stay.includes(p)) });
  Object.assign(s, { talk: since.talk, asks: [], later: null, filed: false, invented: since.invented, hollowAsk: since.hollowAsk });
  showTalk();
  lately = [];
  cutOff = null;
  forgetSides();
  camera.forget();
  returnPictures(stay, since.picturesOf);
}

// Opening a project was undone or redone. What was said about the one is not about the other, so nothing is mixed.
function swapTalk(c, parts, left) {
  const { talk, asks, ask, later, filed, units, invented, hollowAsk, shown: sides, named: names, pictures, picturesOf: of } = c;
  Object.assign(c, left, parts);
  Object.assign(s, { talk, asks, later, filed, units, invented, hollowAsk });
  showTalk();
  owed = null;
  lately = [];
  cutOff = null;
  forgetSides();
  camera.forget();
  [shown, named] = [sides, names];
  returnPictures(pictures, of);
  setAsk(ask.text, ask.params);
}

// Stop saves only the part on screen, so one finished earlier in the same recording gets a file of its own.
function keepPart() {
  if (!recorder?.on || saving || !building || s.example || !s.part.features.length) return;
  const file = keepFile(`parts/${++partsKept}.json`, new Blob([JSON.stringify(snapshot(), null, 2)]));
  trace('part', { file, name: s.part.name }, why);
}

// The undo steps run out, so a finished part of their own is also listed in the Save menu.
function listFinished() {
  if (s.example || !hasSteps(s.part)) return;
  listEarlier(snapshot());
}

function listEarlier({ part, talk = [], units, invented, hollowAsk }) {
  const lines = talk.map(({ who, text, note }) => ({ who, text, note }));
  const listed = earlierParts.add({ name: part.name, time: Date.now(), part, talk: lines, units, invented, hollowAsk });
  drawEarlier();
  return listed;
}

const newPart = () => startPart();

function startPart(opened = false) {
  endPlay();
  stopTurn();
  toSave = [];
  keepPart();
  listFinished();
  const units = s.units;
  // Undo must not bring the example back as if it were their own part.
  if (s.example) {
    [past, future, cleared] = [[], [], []];
    keepOther();
  } else if (opened || s.part.features.length || Object.keys(s.part.params).length) {
    const part = clone(s.part);
    remember(part);
    cleared.push({ part, opened, ...conversation() });
  }
  if (past.length) {
    past.at(-1).partEnds = true; // "undo everything" stops here
    stored = []; // it was changed in place
  }
  s = { ...fresh(), units };
  showInside(false);
  showApart(false);
  good.clear();
  shots = [];
  lately = [];
  cutOff = null;
  whichFile = 0;
  forgetSides();
  rec?.newPart();
  owed = null;
  auto = noLooks();
  keepOut();
  picturesOf = newMark();
  camera.forget();
  $('still').hidden = true;
  $('log').replaceChildren();
  setAsk('');
  caption('');
  say('');
  problem('');
  rebuild();
  draw();
  save();
}

// Whether there is anything of their own to go back to: after "New part" the finished part is only in the undo steps.
const isPart = (part) => hasSteps(part) || Object.keys(part?.params ?? {}).length > 0;
const hasWork = (part) => isPart(part) || Boolean(part?.named) || past.length > 0 || future.length > 0;
// Whether this page is working on a part, which it no longer is after "New part".
const hasBegun = () => isPart(s.part) || Boolean(s.part.named) || s.talk.some((t) => !t.note);

// The person asked for a new part. Pressed by accident or misheard, it would look as if their own were lost.
// Returns whether it was begun.
function newPartAsked() {
  if (keepsRecorded('start the new part')) return false;
  const theirs = !s.example && isPart(s.part);
  newPart();
  if (!theirs) return true;
  say('Started a new part. Undo brings the last one back.');
  showTalk(); // that line is about the last part, and would stand in the place of the example sentences
  return true;
}

// The example is a demonstration: the first real thing someone does replaces it.
function leaveExample() {
  playing++;
  if (!s.example) return;
  if (shelved) return unshelve();
  newPart();
}

function unshelve() {
  settleTurn();
  endPlay();
  ({ s, past, future, cleared } = shelved);
  shelved = null;
  whichFile = 0;
  good.clear();
  setAsk(s.ask.text, s.ask.params);
  rebuild();
  draw();
  save();
}

// Moves the joints of the named piece, or those that open the whole part, as far as they go to open, or back to where they are closed.
function swing(way, name) {
  const joints = name ? jointsNamed(name, s.part) : jointsOpened(s.part);
  moveJoints(joints, joints.map((j) => (way === 'open' ? j.max : closedPlace(j))), name, way);
}

// Brings all joints of the part back to where they are closed, after "straighten it".
function straighten(name) {
  const joints = jointsStraightened(name, s.part);
  moveJoints(joints, joints.map(closedPlace), name, 'straight');
}

// The same after "reset the arm" or "home position", also for joints that only go one way, or to the places that "zero the elbow" gives.
function resetJoints({ name, joints, places }) {
  if (places) return swingPartly({ name, joints, places });
  moveJoints(joints, joints.map(closedPlace), name, 'at the start position');
}

// Moves joints to a place, as openedPartly(), slidTo(), turnedTo(), turnedPartly() or turnedUpOrDown() read it, and says where they stand.
function swingPartly(move) {
  const { name, joints, places, where } = move;
  moveJoints(joints, places, name, where ?? placesText(joints, places), move);
}

// What to add when pieces stop at an end of their own before the place that was asked for.
const shortOf = (move, ends) => stoppedShort(move, ends, s.part, bareUnit(), canFollow);

// Whether a joint would go on towards a place from where it stands if its own end allowed it.
function canFollow({ id }, to) {
  const joints = s.part.joints.map((j) => (j.id === id ? { ...j, min: Math.min(j.min, to), max: Math.max(j.max, to) } : j));
  return !arrived(moveTied({ ...s.part, joints }, id, to).values[id], s.part.joints.find((j) => j.id === id).now);
}

function placesText(joints, places) {
  const stands = joints.map((j, i) => (j.type === 'slide' ? inUnit(places[i], bareUnit()) : formatSize(places[i], 'deg')));
  return `at ${[...new Set(stands)].join(' and ')}`;
}

// How a sentence about what was moved starts: "It is", "The lid is", "The lid and the drawer are", "Both doors are".
function movedIs(name) {
  if (!name) return 'It is';
  const names = severalNamed(name, s.part);
  if (!names) return `The ${name} is`;
  if (name === 'everything') return 'Everything is';
  return `${/^both\b/.test(name) ? `B${name.slice(1)}` : `T${theNames(names).slice(1)}`} are`;
}

// The same for several sentences at once, as movesTogether() gives them, with one step to undo.
function swingTogether(sentences) {
  stopPlay(); // the angles are added to where the pieces are on screen
  const moves = sentences.map(jointMove);
  const joints = moves.flatMap((m) => m.joints);
  const places = moves.flatMap((m) => m.places);
  const ends = bringTo(joints, places);
  const at = new Map(joints.map((j, i) => [j.id, (ends ?? places)[i]]));
  const stand = moves.map((m) => `${movedIs(m.name)} ${ends ? '' : 'already '}${placesText(m.joints, m.joints.map((j) => at.get(j.id)))}`);
  const short = shortOf({ joints, asked: moves.flatMap((m) => m.asked ?? m.places), opens: moves.every((m) => m.opens) }, joints.map((j) => at.get(j.id)));
  say(`${stand.map((it, i) => (i ? it[0].toLowerCase() + it.slice(1) : it)).join(', ').replace(/, (?=[^,]*$)/, ' and ')}.${short}`);
}

function moveJoints(joints, places, name, where, move = {}) {
  const ends = bringTo(joints, places);
  const itIs = movedIs(name);
  const short = shortOf(move, ends ?? places);
  if (!ends) return say(`${itIs} already ${where}.${short}`);
  say(`${itIs} ${ends.every((end, i) => arrived(end, places[i])) ? where : placesText(joints, ends)}.${short}`);
}

// Moves joints as near to these places as they can go, and gives where they end, or null when they all stand there already.
function bringTo(joints, places) {
  stopPlay();
  if (joints.every((j, i) => arrived(j.now, places[i]))) return null;
  const ids = joints.map((j) => j.id);
  const move = moveInTurn(s.part, ids.map((id, i) => [id, places[i]]));
  const ends = ids.map((id) => move.values[id]);
  if (s.part.joints.some((j) => move.values[j.id] !== j.now)) edit(() => standAt(move, ids));
  else { // stuck where they are, which is no change to undo
    standAt(move, ids);
    draw();
  }
  return ends;
}

// Brings a piece at the end of several joints to where aimAsked() says, as one step to undo.
function aimPiece(asked) {
  stopPlay(); // the distance is from where the piece is on screen
  const box = viewer.boxOf([asked.group], Object.fromEntries(s.part.joints.map((j) => [j.id, j.now])));
  if (!box) return say(`The ${asked.name} is not on show, so it could not be moved.`);
  const { values, said } = aimed(asked, s.part, box);
  if (values) edit(() => standAt({ values, stuck: null }, chainOf(s.part.joints, asked.group).map((j) => j.id)));
  say(said);
}

const turnView = (asked) => viewer.turn(viewFrom(asked, viewer.view));

function zoomView(words) {
  const step = /\ba (?:bit|little)\b/.test(words) ? 1.2 : /\b(?:a lot|way)\b/.test(words) ? 1.5 ** 3 : 1.5;
  viewer.zoomBy(/\bout\b/.test(words) ? 1 / step : step);
}

// Goes closer to the steps with these names and marks them, as a click on one does.
function lookCloser(names) {
  const steps = allNamed(names).filter((f) => !f.off);
  picked = newPick([...new Set(steps.flatMap((f) => [...paramsUsed(f, s.part)]))]);
  if (steps.length === 1) markStep(picked, steps[0]);
  else draw();
  closer = steps.map((f) => f.id);
  rebuild(closer, why, false, null);
}

function fitView() {
  closer = null;
  viewer.fit();
}

function showInside(on) {
  if (on) {
    viewer.putBack();
    viewer.setApart(false);
  }
  viewer.setInside(on);
  drawLooks();
}

// Only the view changes: the part and its undo steps stay as they are. Pieces lifted out by hand
// go back first: they are spread out from their places, and from elsewhere they could end up in each other.
function showApart(on) {
  viewer.putBack();
  viewer.setApart(on);
  drawLooks();
}

function putPiecesBack(names) {
  viewer.putBack(names);
  drawLooks();
}

// Shows hidden pieces again and puts those lifted out by hand back in their place. `names` as for hideSteps().
function returnPieces(steps, lifted, names) {
  if (lifted.length) putPiecesBack(lifted);
  if (steps.some((f) => f.off)) hideSteps(steps, false, names);
}

const theNames = (names) => names.map((name) => `the ${name}`).join(', ').replace(/, (?=[^,]*$)/, ' and ');

const areMany = (names) => names.length > 1 || isPlural(names[0]);

// Hides or shows steps as one edit. `names` is what they said the pieces are called, or left out for everything.
function hideSteps(steps, off, names) {
  const it = names ? `T${theNames(names).slice(1)}` : 'Everything';
  const many = Boolean(names) && areMany(names);
  const are = many ? 'are' : 'is';
  const changing = steps.filter((f) => Boolean(f.off) !== off);
  if (!changing.length) return say(`${it} ${are} already hidden.`);
  const list = changing.map((f) => `"${stepName(f)}"`).join(', ');
  edit(() => {
    for (const f of changing) {
      if (off) f.off = true;
      else delete f.off;
    }
    byHand(off ? `I hid ${theNames(names)} myself, which is these steps: ${list}. Keep them hidden unless I ask.` : `I showed these steps again myself: ${list}. Do not hide them unless I ask.`);
  });
  const them = many ? 'them' : 'it';
  say(off ? `${it} ${are} hidden. Saved files leave ${them} out until you show ${them} again.` : `${it} ${are} back.`);
}

// Shows one piece and hides all the rest, as one edit.
function showAlone(name, { shown, rest } = aloneNamed(name, s.part)) {
  const back = shown.filter((f) => f.off);
  const gone = rest.filter((f) => !f.off);
  const list = (steps) => steps.map((f) => `"${stepName(f)}"`).join(', ');
  if (back.length || gone.length) {
    edit(() => {
      for (const f of back) delete f.off;
      for (const f of gone) f.off = true;
      if (gone.length) byHand(`I hid everything except the ${name} myself, which is these steps: ${list(gone)}. Keep them hidden unless I ask.`);
      if (back.length) byHand(`I showed these steps again myself: ${list(back)}. Do not hide them unless I ask.`);
    });
  }
  say(rest.length ? `Only the ${name} is shown. Say "show everything" to bring the rest back. Saved files leave the rest out until then.` : `There is nothing but the ${name}.`);
}

// Takes steps out as one edit, and with `groups` also the joints of those. `told` is what Claude hears of it.
function removeSteps(ids, told, groups = []) {
  let gone;
  edit(() => {
    byHand(told);
    gone = dropGuesses(s.part, takeOut(s.part, ids, groups));
    for (const r of inFlight()) {
      ids.forEach((id) => r.removed.add(id));
      groups.forEach((group) => r.emptied.add(group));
    }
  }, [], 'without that step');
  const asked = gone.find((name) => s.ask.params.includes(name));
  if (!asked) return;
  settleAsk(asked);
  draw();
  save();
}

function removeNamed(names, all) {
  const { steps, groups } = removalNamed(names, s.part, all);
  const [are, them] = areMany(names) ? ['are', 'them'] : ['is', 'it'];
  const list = steps.map((id) => `"${stepName(s.part.features.find((f) => f.id === id))}"`).join(', ');
  say(`T${theNames(names).slice(1)} ${are} removed. Say undo to bring ${them} back.`);
  removeSteps(steps, `I removed ${theNames(names)} myself, which is these steps: ${list}. Do not add ${them} again unless I ask.`, groups);
}

// What "bring back the lid" returns when no step has that name now: { steps, groups, part: the one with them }, out of the
// latest version of this part that they could be removed from. Null when there is none, or when they don't fit in any more.
function removedBefore(names) {
  if (!eachGone(names)) return null;
  const was = past.slice(past.length - changesHere(past)).findLast((version) => removalNamed(names, version));
  if (!was) return null;
  const found = removalNamed(names, was);
  const part = putBackIn(s.part, was, found);
  return part && { ...found, part };
}

function returnNamed(names, { steps, groups, part } = removedBefore(names)) {
  const list = steps.map((id) => `"${stepName(part.features.find((f) => f.id === id))}"`).join(', ');
  edit(() => {
    s.part = part;
    byHand(`I put ${theNames(names)} back myself, which is these steps: ${list}. Keep ${areMany(names) ? 'them' : 'it'} unless I ask.`);
    for (const r of inFlight()) {
      steps.forEach((id) => r.removed.delete(id));
      groups.forEach((group) => r.emptied.delete(group));
    }
  });
  say(`T${theNames(names).slice(1)} ${areMany(names) ? 'are' : 'is'} back.`);
}

// What brings back the picture, piece or step that went last, for "bring it back". Null when something else was done since.
function lastReturn() {
  if (!$('bring-back').hidden) return returnRemoved;
  if (future.length || !changesHere(past)) return null; // after an undo it may mean what that took away
  const was = past.at(-1);
  const gone = lastGone(was, s.part);
  if (!gone) return null;
  const steps = was.features.filter((f) => (gone.hidden ?? gone.steps).includes(f.id));
  const things = thingsIn(steps, was.features);
  const alike = things.length === 1 && steps.length > 1 && !steps[0].group; // such as two steps "Hole"
  const names = alike || things.length > 3 ? ['steps'] : things;
  if (gone.hidden) return () => hideSteps(s.part.features.filter((f) => gone.hidden.includes(f.id)), false, names);
  const part = putBackIn(s.part, was, gone);
  return part && (() => returnNamed(names, { ...gone, part }));
}

function removeClicked() {
  const id = clickedStep();
  const { steps, groups } = removalOf([id], s.part);
  const name = stepName(s.part.features.find((f) => f.id === id));
  say(`Removed: ${name}. Say undo to bring it back.`);
  removeSteps(steps, `I removed the step "${name}" myself. Do not add it again unless I ask.`, groups);
}

const nameOfPiece = ([f]) => (f.group ? pieceName(f.group) : nameInside(f));

function hideClicked() {
  const steps = clickedSteps();
  hideSteps(steps, true, [nameOfPiece(steps)]);
}

function showClickedAlone() {
  const steps = clickedSteps();
  showAlone(nameOfPiece(steps), aloneSteps(steps, s.part));
}

function drawLooks() {
  $('inside').setAttribute('aria-pressed', String(viewer.inside));
  $('apart').setAttribute('aria-pressed', String(viewer.apart));
  $('apart').textContent = viewer.apart ? 'Put together' : 'Take apart';
  $('apart').hidden = viewer.pieces < 2;
  $('play').hidden = !round;
  $('play').textContent = player ? 'Stop' : 'Play';
  $('put-back').hidden = !viewer.out.length;
  drawSayings();
}

function showSayings(on) {
  $('sayings').hidden = !on;
  $('what-to-say').setAttribute('aria-expanded', String(on));
  drawSayings();
  if (on) $('type').scrollIntoView({ block: 'nearest' }); // on a phone the list stands on top of it
}

function drawSayings() {
  if ($('sayings').hidden) return;
  const live = mode === 'live';
  const inches = bareUnit() === 'in';
  const own = ownModel(); // on the example only a change of size and moving a step work, the others would start a new part
  const guesses = !s.invented && openGuesses(s.part).length > 0;
  const firstOf = (kind, works) => TO_TRY[kind](s.part, { inches, units: s.units }).map((example) => [example].flat()).find(([words, name]) => works(plainWords(words), name))?.[0];
  const changesOnly = (words, name) => {
    const lines = quickEdits(words, s.part, bareUnit());
    return lines?.length === 1 && lines[0].param === name;
  };
  const now = {
    size: firstOf('size', (words, name) => changesOnly(words, name) && (!s.example || resizesExample(words))),
    askSize: own && firstOf('askSize', (words, name) => sizeAsked(words, s.part) === name),
    joints: hinged(),
    still: meansView(),
    several: jointsNamed('everything', s.part).length > 1,
    slides: workingJoints(s.part).some((j) => j.type === 'slide'),
    bothWays: workingJoints(s.part).some(goesBothWays),
    reaches: reachAsked('how far can it reach', s.part)?.groups.includes(s.part.joints.find((j) => !j.on)?.group) === false, // more than a lid on its hinge
    lifts: liftAsked('how much can it lift', s.part),
    geared: gearingAsked('what is the gear ratio', s.part) !== null,
    buys: s.part.features.some((f) => (isBought(f) || isSpring(f)) && !f.off),
    playable: Boolean(round) && !player,
    playing: Boolean(player),
    one: Boolean(round) && !player && jointsNamed('everything', s.part).length > 1 && firstOf('one', playAsked),
    angle: firstOf('angle', (words) => turnedTo(words, s.part)?.joints.length === 1),
    opens: workingJoints(s.part).some((j) => j.min >= 0 || j.max <= 0), // for a joint that goes both ways halfway means little
    pieces: viewer.pieces > 1,
    out: viewer.out.length > 0,
    cut: viewer.inside,
    piece: pieceToHide(s.part),
    closer: firstOf('closer', (words) => closerNamed(words, words)),
    move: firstOf('move', (words) => stepsMoved(words, s.part, bareUnit()) && (own || resizesExample(words))),
    center: firstOf('center', (words) => {
      const moved = stepsMoved(words, s.part, bareUnit());
      return moved?.centered && reallyMoves(moved.steps, s.part) && (own || resizesExample(words));
    }),
    remove: own && firstOf('remove', (words) => removalNamed([words.replace('remove the ', '')], s.part)),
    limit: own && firstOf('limit', (words) => limitSaid(words, s.part)),
    howFar: firstOf('howFar', (words) => howFarAsked(words, s.part)),
    jointLimits: eachJointAsked('what are the joint limits', s.part)?.joints.length > 1,
    pivots: firstOf('pivots', (words) => pivotsApartAsked(words, s.part)),
    turn: own && firstOf('turn', (words) => turnedRound(words, s.part)),
    grows: own && firstOf('grows', (words) => wholeFactor(words, s.part)),
    toLength: own && firstOf('toLength', (words) => wholeToSize(words, s.part, bareUnit())),
    hidden: s.part.features.some((f) => f.off),
    watching: live && building,
    building,
    earlier: Boolean(lastOne) || earlierParts.besides(s.part).length > 0,
    picture: pictureOn(),
    looks: canLook(),
    recording: Boolean(recorder?.on),
    listening: micOn,
    dark: live && !lit(),
    lit: live && lit(),
    inches,
    metric: !inches,
    disagrees: inConflict(s.part).length > 0,
    guesses,
    confirms: own && guesses && guessesConfirmed(ALL_RIGHT, s.part) !== null,
    undone: future.length > 0,
    films: !whyNoFile('film'),
    waiting: canCancel(),
    asked: Boolean(openQuestion()),
    changed: past.length > 0 && !past.at(-1).partEnds,
    undos: undosLeft(),
    steps: hasSteps(s.part),
    model: own,
    faulty: meansFix(),
    retry: retryOffered(),
    started: s.example || hasSteps(s.part) || Object.keys(s.part.params).length > 0 || s.talk.length > 0,
  };
  $('sayings').firstElementChild.replaceChildren(...sayingsFor(now).map(({ group, examples }) => {
    const line = document.createElement('li');
    const name = document.createElement('b');
    name.textContent = group;
    line.append(name, examples.map((words) => `“${words}”`).join(', '));
    return line;
  }));
}

// ---------- hearing ----------

const hinged = () => workingJoints(s.part).length > 0;
const ownModel = () => !s.example && hasSteps(s.part);
const mayFix = () => Boolean(claude) && building && !s.example;
const pictureOn = () => ['live', 'photo'].includes(stage.dataset.mode); // not while it is already being measured on
const canLook = () => Boolean(claude) && building && pictureOn();
const measuring = () => stage.dataset.mode === 'measure';
const moves = (m) => jointsNamed(m[1] ?? m[2], s.part).length > 0;
const straightens = (m) => jointsStraightened(m[1], s.part).length > 0;
const asList = (names) => names.join(' and the ');
const allMove = (names) => jointsNamed(asList(names), s.part).length > 0;
const allNamed = (names) => [...new Set(names.flatMap((name) => stepsNamed(name, s.part)))];
// The steps of the piece they clicked on. A step of the fixed body counts by itself. Empty without a click.
const clickedSteps = () => {
  const id = clickedStep();
  const group = s.part.features.find((f) => f.id === id)?.group;
  return s.part.features.filter((f) => f.id === id || (group && f.group === group));
};
const eachNamed = (names) => names.every((name) => stepsNamed(name, s.part).length > 0);
const anySlides = (names) => workingJoints(s.part).some((j) => j.type === 'slide' && allNamed(names).some((f) => f.group === j.group));
const eachGone = (names) => names.every((name) => !stepsNamed(name, s.part).length);
const liftedNamed = (names) => names.flatMap((name) => outNamed(name, s.part, viewer.out));
const canReturn = (names) => eachNamed(names) && (allNamed(names).some((f) => f.off) || names.every((name) => liftedNamed([name]).length > 0));
// A pattern for the table of commands that finds the pieces listed after `start`.
const pieces = (start, fits) => ({ exec: (words, text) => piecesListed(start, words, text, fits) });
const canRemove = (names) => removalNamed(names, s.part) !== null;
const REMOVE = 'remove|delete|get rid of|erase|take away|scrap|ditch';
// The pieces listed after one of these verbs. In front of the camera "that slot" may be one they point at, so then only one thing may have the name.
const removing = (verbs, fits = canRemove) => {
  const known = pieces(new RegExp(`^(?:${verbs}) the `), fits);
  const pointed = pieces(new RegExp(`^(?:${verbs}) (?:that|those) `), (names) => fits(names) && (!camera.live || names.every((name) => isOnlyNamed(name, s.part))));
  return { exec: (words, text) => known.exec(words, text) ?? pointed.exec(words, text) };
};
const REMOVING = removing(REMOVE);
// "Take the slot away" as "take away the slot".
const awayFirst = (said) => said.replace(/\btake\s+((?:the|that|those)\s.+)\saway\b/is, 'take away $1');
const takenAway = (words, text) => (/^take (?:the|that|those) .+ away$/.test(words) ? REMOVING.exec(awayFirst(words), awayFirst(text)) : null);
const NOT_WANTED = pieces(/^(?:i|we) (?:don't|do not) (?:want|need) the /, canRemove);
const ANY_MORE = /,?\s+any\s?more(?=(?:[\s,.!]+(?:please|now|for me|again))*[\s,.!]*$)/i;
// The pieces that "we don't need the lid any more" says can go. "We don't need the lid?" is a question.
const notWanted = (words, text) => (text.includes('?') ? null : NOT_WANTED.exec(words.replace(ANY_MORE, ''), text.replace(ANY_MORE, '')));
const claudeAsks = () => Boolean(s.ask.text) && s.ask.text === s.asks.at(-1); // the page puts sentences of its own there too

const closerNamed = (words, text) => closerAsked(words, text, s.part, camera.live);

const ALONE = /^(?:(?:show (?:me )?(?:only|just)|hide (?:everything|all) (?:except(?: for)?|but)|isolate) the (.+)|show (?:me )?the (.+) (?:only|alone|on its own))$/;
const HIDES_OTHERS = /^hide (?:everything else|(?:all )?the (?:(rest|others)|(other) pieces))$/;

// The piece that "show only the lid" names, or for "hide everything else" the one named last, if that is on screen.
// "Hide the rest" may mean an arm rest, so not when a step or piece is called something like it.
function aloneAsked(words) {
  const m = ALONE.exec(words);
  const others = HIDES_OTHERS.exec(words);
  if (!m && !others) return null;
  const word = others?.[1] ?? others?.[2];
  if (word && isNameIn(word, { ...s.part, name: '' })) return null;
  const said = m?.[1] ?? m?.[2];
  const name = said ?? (lastNamed.of === s ? lastNamed.name : null);
  const alone = name && aloneNamed(name, s.part);
  return alone && (said || alone.shown.some((f) => !f.off)) ? name : null;
}

const playAsked = (words) => groupsPlayed(words, s.part);

// What turnedUpOrDown() reads, with the pieces where they are on screen: which way is up depends on that.
function upOrDown(words) {
  const values = { ...Object.fromEntries((s.part.joints ?? []).map((j) => [j.id, j.now])), ...(player && playedValues()) };
  const part = { ...s.part, joints: s.part.joints?.map((j) => ({ ...j, now: values[j.id] })) };
  return turnedUpOrDown(words, part, (groups) => viewer.boxOf(groups, values));
}

// Which joints a sentence with an angle or distance moves, and where to, or null.
function jointMove(words) {
  const said = asOpenOrClose(words, s.part, bareUnit());
  return openedPartly(said, s.part, bareUnit()) ?? slidTo(said, s.part) ?? turnedTo(said, s.part) ?? upOrDown(said);
}

// A single word such as "top" may answer Claude's question, and in front of the camera it names the side being shown.
const meansView = () => !claudeAsks() && !camera.live;

// Marks a command that at most changes how the part is shown, so the example stays on screen for it.
const viewOnly = (run) => Object.assign((m, via) => run(m, via), { viewOnly: true });
// Marks one that turns or zooms the view, so that "center it" right after it is about the view too.
const movesView = (run) => Object.assign(viewOnly(run), { movesView: true });
// Marks a command that takes back, puts back, hides or shows what is on screen, so it works on the example too.
const onScreen = (run) => Object.assign((m, via) => run(m, via), { onScreen: true });

// Also the start of many a description, such as "stop and pin are one piece", so in a longer sentence these are no command.
const ONLY_ALONE = /^(stop|pause|slower|faster|(half|double) speed|make it move|let it run)$/;
const isPlaying = (m, alone) => Boolean(player) && (alone || !ONLY_ALONE.test(m[0]));

// Not when the part or a step is called something like it, as a step "Exploded view" or a part "Chess pieces": then that may be meant.
const meansAllPieces = ([words]) => viewer.pieces > 1 && !isNameIn(/exploded view|pieces|model/.exec(words)?.[0] ?? words, s.part);

// Not when a step, piece or size is called something like it, as a step "Clock movement": then "show me the movement" may be about that.
const meansPlaying = (words) => {
  const said = / the (movement|motion)$/.exec(words)?.[1];
  const sizes = Object.entries(s.part.params ?? {}).map(([id, { label }]) => ({ id, label }));
  return !said || !isNameIn(said, { name: '', features: [...s.part.features, ...sizes] });
};

// Not when the part has a screen of its own, or Claude has just asked about one: then "fit the screen" may be about that.
const meansScreen = (words) => !words.includes('screen') || (!isNameIn('screen', s.part) && !(claudeAsks() && /\bscreen/i.test(s.ask.text)));

// Not when a step, piece or size has the word in its name, or Claude has just asked about sound, or about something that such words may be on.
const MIC_WORDS = [['mic', 'mike', 'microphone'], ['mute', 'unmute'], ['listen', 'listening']];
const ASKS_SOUND = /\b(?:mic|mike|microphone|(?:un)?mute|listen(?:ing)?|audio|sound|voice|button|switch|key|label|text|words?|letters|say|called|name)s?\b/i;
const meansMic = ([words]) => {
  const names = MIC_WORDS.find((alike) => alike.some((word) => words.split(' ').includes(word)));
  const sizes = Object.entries(s.part.params).map(([id, { label }]) => ({ id, label }));
  const named = { name: '', features: [...s.part.features, ...sizes] };
  return !names.some((name) => isNameIn(name, named) || isNameIn(`${name}s`, named)) && !(claudeAsks() && ASKS_SOUND.test(s.ask.text));
};

// "Center it" may also mean a hole, or the spot they clicked on.
const centersView = () => Date.now() - viewMoved <= CORRECTING && meansView() && clickedStep() === null;

// What is said, what it does, and when it counts, if not always. `alone` is false at the start of a longer sentence.
// These also count at the start of a longer sentence.
const COMMANDS = [
  [/^(?:(?:cancel|stop) the (film)|cancel the (animation))$/, viewOnly(cancelFilm), (m) => Boolean(filmStop) && !isNameIn(m[1] ?? m[2], { ...s.part, name: '' })],
  [/^(cancel( (it|that|measuring))?|never ?mind|go back|back to the camera|stop measuring|unfreeze)$/, viewOnly(closeMeasure), (_, alone) => alone && measuring()], // else some of these are undo
  [{ exec: (words) => (rejectsLast(words) ? null : stepsToUndo(words)) }, onScreen((steps) => undo(steps))],
  [/^(never ?mind|(forget|ignore) (about )?(it|that))$/, onScreen(cancelUnanswered), (_, alone) => !alone || canCancel() || !claudeAsks()], // else it is an answer
  [/^put (it|that|them( all)?|everything|(all )?the pieces?) back( in( its| their)? place)?$/, () => putPiecesBack(), () => viewer.out.length > 0], // else it is redo
  [/^put (?:the (.+?) back(?: (?:on|in|in place|in its place))?|back the (.+))$/, (m) => putPiecesBack(outNamed(m[1] ?? m[2], s.part, viewer.out)), (m) => outNamed(m[1] ?? m[2], s.part, viewer.out).length > 0],
  [{ exec: stepsToRedo }, onScreen((steps) => redo(steps))],
  [pieces(/^hide the /, eachNamed), onScreen((names) => hideSteps(allNamed(names), true, names))],
  [/^(?:show(?: me)?|unhide) (?:everything|all(?: (?:the )?(?:hidden )?pieces)?|(?:the )?hidden pieces)$/, onScreen(() => hideSteps(s.part.features, false)), () => s.part.features.some((f) => f.off)],
  [{ exec: aloneAsked }, onScreen((name) => showAlone(name))],
  [pieces(/^(?:show|unhide) the /, (names) => eachNamed(names) && allNamed(names).some((f) => f.off)), onScreen((names) => hideSteps(allNamed(names), false, names))], // else "show the back" turns the view
  [/^bring (?:everything back|back everything)$/, onScreen(() => returnPieces(s.part.features, viewer.out)), () => viewer.out.length > 0 || s.part.features.some((f) => f.off)],
  [{ exec: (words, text) => piecesBrought(words, text, canReturn) }, onScreen((names) => returnPieces(allNamed(names), liftedNamed(names), names))],
  [{ exec: (words, text) => piecesBrought(words, text, (names) => removedBefore(names) !== null) }, onScreen((names) => returnNamed(names))],
  [{ exec: (words) => (/^from /.test(words) ? null : viewAsked(words, s.part.name)) }, movesView(turnView)],
  [/^(?:zoom (?:way )?(?:in|out)|(?:zoom in )?(?:(?:a (?:little bit|bit|little|lot)|way) )?closer)(?: (?:(?:way )?(?:more|further)|a (?:little bit|bit|little|lot)(?: more)?))?$/, movesView((m) => zoomView(m[0]))],
  [{ exec: (words) => fitAsked(words) && words }, movesView(fitView), meansScreen],
  [{ exec: (words) => insideAsked(words, s.part.name) && words }, viewOnly(() => showInside(true)), (words) => !asksWhatsInside(words) || meansView()],
  [/^close the cut$/, viewOnly(() => showInside(false)), () => viewer.inside],
  [/^((take|pull) (it )?apart|show me the pieces)$/, viewOnly(() => showApart(true)), () => viewer.pieces > 1],
  [/^put (it (back )?)?together$/, viewOnly(() => showApart(false)), () => viewer.pieces > 1],
  [/^((show (me )?)?((an|the) )?exploded view|(explode|disassemble) (it|everything|the (whole )?(model|part|thing))|(take|pull) (everything|the (whole )?(model|part|thing)) apart|spread (out the pieces|the pieces out))$/, viewOnly(() => showApart(true)), meansAllPieces],
  [/^((re)?assemble (it|everything|the (whole )?(model|part|thing))|put it all (back )?together|put (everything|(all )?the pieces|the (whole )?(model|part|thing)) back together)$/, viewOnly(() => showApart(false)), meansAllPieces], // without "back", "put the pieces together" may ask to make them one
  [/^(open it( up)?|swing it open)$/, () => swing('open'), hinged],
  [/^((close|shut) it( up)?|swing it (closed|shut))$/, () => swing('closed'), hinged],
  [/^(close|shut) it$/, viewOnly(() => showInside(false)), () => viewer.inside], // nothing on the part moves, so the cut is meant
  [/^(?:open (?:the |(?=both\b|everything$))(.+)|swing the (.+) open)$/, (m) => swing('open', m[1] ?? m[2]), moves],
  [/^(?:(?:close|shut) (?:the |(?=both\b|everything$))(.+)|swing the (.+) (?:closed|shut))$/, (m) => swing('closed', m[1] ?? m[2]), moves],
  [pieces(/^open the /, allMove), (names) => swing('open', asList(names))], // with commas, as in "open the lid, drawer and tray"
  [pieces(/^(?:close|shut) the /, allMove), (names) => swing('closed', asList(names))],
  [{ exec: (words) => openedPartly(words, s.part, bareUnit()) && words }, (words) => {
    stopPlay(); // "a bit more" goes on from where the pieces are on screen
    swingPartly(openedPartly(words, s.part, bareUnit()));
  }],
  [{ exec: (words) => slidTo(words, s.part) && words }, (words) => {
    stopPlay(); // as above
    swingPartly(slidTo(words, s.part));
  }],
  [/^straighten (?:it|everything|the (.+?))(?: (?:out|up))?$/, (m) => straighten(m[1]), straightens],
  [{ exec: (words) => resetAsked(words, s.part) }, resetJoints, ({ bare }, alone) => !bare || (alone && !claudeAsks())], // else it may be an answer
  [/^stop (?:it|the (.+)) there$/, (m) => stopThere(stopsNamed(m[1])), (m) => stopsNamed(m[1]).length > 0],
  [{ exec: (words) => turnedTo(words, s.part) && words }, (words) => {
    stopPlay(); // the angle is added to where the pieces are on screen
    swingPartly(turnedTo(words, s.part));
  }],
  [{ exec: (words) => turnedPartly(words, s.part) && words }, (words) => {
    stopPlay(); // as above
    swingPartly(turnedPartly(words, s.part));
  }],
  [{ exec: upOrDown }, (found) => {
    stopPlay(); // as above
    swingPartly(found);
  }],
  [{ exec: (words) => aimAsked(words, s.part, bareUnit()) }, aimPiece], // after all that moves a single joint
  [{ exec: turnAsked }, movesView(({ around, down }) => viewer.turnBy(around, down)), meansView], // after "turn it to the left", which is a side, and after the joints
  [{ exec: overAsked }, movesView(turnView), meansView],
  [/^(show (me )?(how it (works|moves)|it (moving|in motion))|how does it (work|move)|(show (me )?|play |start )the (animation|movement|motion)|play it|animate (it|the model)|make it move|let it run)$/, () => (player && !player.groups) || startPlay(), (m, alone) => Boolean(round) && (alone || !ONLY_ALONE.test(m[0])) && meansPlaying(m[0])],
  [{ exec: playAsked }, playAlone, () => Boolean(round)],
  [{ exec: closerNamed }, movesView(lookCloser)], // after all that shows something else, such as "show me the pieces"
  [/^(stop( it| playing| moving)?|pause( it)?|(stop|pause) the (animation|movement|motion)|hold it there)$/, stopPlay, isPlaying],
  [/^((play it )?slower|(play it at )?half speed|slow (it )?down)$/, () => changePace(1 / 2), isPlaying],
  [/^((play it )?faster|(play it at )?double speed|speed (it )?up)$/, () => changePace(2), isPlaying],
];

const SAVE_COMMANDS = [
  [{ exec: (words) => printAsked(words) && fileAsked(words, s.part) }, (format) => saveAloud(format, null, true)],
  [{ exec: (words) => fileAsked(words, s.part) }, (format) => saveAloud(format)],
  [{ exec: (words, text) => filesAsked(words, s.part, text) }, (formats) => saveAllAloud(formats)],
  [{ exec: fileRefused }, refuseFile],
  [{ exec: fileNamed }, (format) => saveAloud(format, whichPiece), () => Date.now() < whichFile],
  [/^(save|export|download)( (it|this|that|(the|this|my) (model|part|file)|((the|this|my) )?(?<name>design|whole thing|everything|all of it)))?( (to|on) (my|the|this) (computer|laptop|desktop|mac|pc))?$/, () => saveAloud(null), ({ groups: { name } }) => !name || !hasNamed(name, s.part)],
  [{ exec: (words, text) => pieceFileAsked(words, s.part, text) }, ({ format, piece, toPrint }) => saveAloud(format, piece, toPrint)],
];

// A browser opens its file window only after a press, so the page can only say where to press.
const ASKS_OPEN = /^(?:open|load) (?:an?|the|my|another) (?:saved )?(project|file)$/;
const sayWhereToOpen = () => say(mode === 'idle' ? 'Press “Open a project”, below the two ways to start.' : 'Press Save, then “Open a project”.');

// The list is read from the browser's storage, so only for words that may ask for one of it.
// The last part is not in it while the empty page offers it, and comes before all of them.
const partsToOpen = () => [...(lastOne ? [{ name: lastOne.part.name, offered: true }] : []), ...earlierParts.besides(s.part)];
const earlierNamed = (words) => (asksLast(words, s.part) || /^(?:open|go back to) /.test(words) ? earlierAsked(words, partsToOpen(), s.part) : null);
function sayEarlier() {
  const { length } = earlierParts.list();
  if (length) {
    showEarlier();
    return sayAloud(`There ${length > 1 ? `are ${length} earlier parts` : 'is 1 earlier part'} in this browser. Say “open the” and a name to open one.`);
  }
  // The empty page offers the last part beside the list, so that one is there all the same.
  sayAloud(lastOne ? 'Only your last part is in this browser. Say “open my last part” to go on with it.' : 'There is no earlier part in this browser yet.');
}
// "Go on with the last one" may also answer "which hole do you mean?".
const meansEarlier = (words) => building && !(asksLastAlone(words) && claudeAsks() && /\b(?:which|last|previous|earlier)\b/i.test(s.ask.text));

// "How do I turn it" may answer Claude, or be about a step they clicked on.
const howTo = (words) => howToAsked(words, s.part, meansView() && clickedStep() === null, Boolean(player), clickedStep() !== null);
const sayHowTo = (asked) => sayAloud(howToSaid(asked, {
  empty: !hasSteps(s.part), earlier: partsToOpen().length > 0, saved: lastSaved, unit: bareUnit(),
  mode: stage.dataset.mode, live: mode === 'live', get back() { return taping() ? 'Stop and save' : $('stop').textContent; },
  kept: camera.views.length, get removable() { return !$('remove-picture').hidden; }, get filed() { return Boolean((shelved?.s ?? s).filed) || taping(); },
  recordings: recorder && { home: recorder.info.home, on: recorder.on, ending: finishing || saving, listed: rec.listed, only: !building },
  invented: s.invented, guesses: Object.values(s.part.params).filter((p) => p.source === 'guess').length,
  part: s.part, own: ownModel(), pieces: viewer.pieces, apart: viewer.apart, out: viewer.out.length > 0, inside: viewer.inside, plays: Boolean(round), playing: Boolean(player),
}));

const ASKS_SAYINGS = /^(help( me)?|what (else )?can i (say|do)( (here|now))*|what can you do|show me what i can (say|do)|(show( me)?|list) the commands|i need help|how does (this( app)?|the app) work|how do i (use (this( app)?|the app)|start)|what do i do|what now)$/;
const MAY_ASK_BACK = /^(what now|how do i start)$/; // after a question of Claude's these may be about that
const SAYINGS_COMMAND = [{
  exec(plain, text) {
    const words = plain === 'what' && /\bwhat now\b/i.test(text) ? 'what now' : plain; // plain words lose a "now" at the end
    return MAY_ASK_BACK.test(words) && claudeAsks() ? null : ASKS_SAYINGS.exec(words);
  },
}, () => showSayings(true)];
const ASKS_CHECK = /^(check (it|the model)|compare( it| them| the model)?|(check|compare)( it| them| the model)? (with|to|against) the (part|pictures?|photos?|cameras?)|does (it|that|the model) (match( the (part|pictures?|photos?|cameras?))?|look right)|is (it|that|the model) right)$/;

// "It's missing a lot of the details" and "it doesn't look right" name nothing to change, so the pictures have to tell what is meant.
// Not after a click on a step, as they may mean that one.
const picturesTell = () => building && ownModel() && !s.invented && camera.views.length > 0 && clickedStep() === null && !(claudeAsks() && asksAboutFault(s.ask.text));
function checkAfter(text) {
  s.talk.push({ who: 'person', text, event: why }); // so that the check knows of it
  ask('check');
}
function compareAfter(text) {
  if (recorder?.on && WRONG.test(plainWords(text))) rec.mark(why);
  checkAfter(text);
  if (turn?.task === 'check' && !checkWanted) say(WORKING.compare);
}

// The words on the Fix it button do the same as a press on it, while it shows. After a question or a click on a step they may be about that.
const ASKS_FIX = /^(?:fix|repair) (?:it|that|this|the (?:problem|collision|overlap)s?)$/;
const meansFix = () => mayFix() && faultsShown(s.part, report?.faults).length > 0 && !claudeAsks() && clickedStep() === null;

// The same as a press on Model this view, which cannot be pressed while Claude is busy.
function lookAloud() {
  if (!$('look').disabled) return ask('look');
  sayAloud('Still working. Say it again in a moment.');
  busy(true); // once that is read, the line says again what Claude is working on
}

// Plain words have lost the "again" at their end, and "try that" alone means something else.
const retryAsked = (words, text) => words === 'retry' || (/^try( that)?$/.test(words) && /\bagain\b/i.test(text));

// Both hands on the part and the eyes off the screen: what was asked or said last, once more. "Say that" and "ask me" alone mean something else.
const ASKS_QUESTION = /^(?:what(?:'s| is| was) (?:the|your)(?: last)? question|what did you(?: just)? ask(?: me)?|(?:repeat|say|ask)(?: me)? (?:the|your)(?: last)? question)$/;
const ASKS_REPEAT = /^(?:repeat that|what did you(?: just)? say)$/;
function repeatAsked(words, text) {
  const again = /\bagain\b/i.test(text);
  if (ASKS_QUESTION.test(words) || (again && words === 'ask me')) return 'question';
  return ASKS_REPEAT.test(words) || (again && words === 'say that') ? 'answer' : null;
}
const openQuestion = () => (askHidden() ? '' : s.ask.text);
function sayAgain(what) {
  const question = openQuestion();
  if (question) return sayAloud(question);
  const last = lastSaid ?? s.talk.filter((t) => t.who === 'claude').map(({ text }) => ({ text, spoken: text })).at(-1); // the talk is still there after a reload
  if (what === 'answer' && last) return sayAloud(last.text, last.spoken);
  sayAloud(s.asks.length ? 'No question is open now.' : 'I have not asked anything yet.');
}
const REPEAT_COMMAND = [{ exec: repeatAsked }, viewOnly(sayAgain)];

const sayUnitsShown = () => sayAloud('I can show sizes in millimetres or inches. You can say sizes in centimetres too.');
// "In inches", "I want inches" and "inches please" may answer Claude or belong to a size just said, and "use feet" may answer "feet or a flat base?".
const UNITS_OR_ANSWER = /^(?:in |i want (?!to )|\w+$|(?:i want to )?(?:use|(?:switch|change|go) to) feet$)/;
const meansUnits = (words) => !UNITS_OR_ANSWER.test(words) || (!claudeAsks() && !canCancel());

const NEW_PART = [/^((new|next) part|start (over|again|from (scratch|zero))|(start|start on|begin|make|do) a new part|start the next part|(clear|delete|remove) everything|clear it all|throw it all away|delete the whole (thing|model|part))$/, nextPart];
// The page calls its files projects. With a "model holder" on the part, "make a new model" may mean that, so Claude gets it.
const NEW_PROJECT = [/^(?:new|(?:start|start on|begin|make|do) a new) (project|model)$/, nextPart, (m) => !isNameIn(m[1], { ...s.part, name: '' })];

// A question about a size, with the unit it wants the answer in, if any. The units on screen stay as they are.
const sizeQuestion = (asked) => ({
  exec(words) {
    const found = asked(words, s.part);
    return found && { found, unit: unitOfAnswer(words) };
  },
});

// These count only as the whole sentence.
const WHOLE_COMMANDS = [
  [/^put it back (to )?(the way|how) it was( before)?$/, () => putPiecesBack(), () => viewer.out.length > 0], // like "put it back"
  [{ exec: (words) => (/^bring (?:it|that|them) back$/.test(words) ? lastReturn() : null) }, onScreen((bringBack) => bringBack())],
  // "I didn't mean that", "the old one was better" and "that's worse" may also answer Claude's question.
  [{ exec: (words) => rejectsLast(words) && words }, onScreen(() => undo()), (words) => canCancel() || !claudeAsks() || !/ mean|^the old |^that(?:'s| is) worse$/.test(words)],
  [{ exec: (words) => rulerSettled(words, s.part) }, settleRuler],
  [{ exec: (words) => turnedRound(words, s.part) }, turnRound], // what follows in a longer sentence may say which way, so that goes to Claude
  [sizeQuestion(pieceSizeAsked), viewOnly(sayPieceSize)], // before the one size that a piece may have, such as its thickness
  [sizeQuestion(reachAsked), viewOnly(sayReach)], // before a size called "Reach", which may only be what was wanted
  [sizeQuestion(sizeAsked), viewOnly(sayKnownSize), ownModel],
  [sizeQuestion(plainSizeAsked), viewOnly(sayPlainSize), ownModel],
  [{ exec: (words) => copiesAsked(words, s.part) }, viewOnly(sayCopies)],
  [{ exec: (words) => howFarAsked(words, s.part) }, viewOnly(sayHowFar)],
  [{ exec: (words) => eachJointAsked(words, s.part) }, viewOnly(sayEachJoint)],
  [sizeQuestion(pivotsApartAsked), viewOnly(sayPivotsApart)], // after a size with these words in its name
  [{ exec: (words) => movingAsked(words, s.part) }, viewOnly(sayMoving), () => hasSteps(s.part)], // with no model yet Claude answers
  [{ exec: (words) => gearingAsked(words, s.part) }, viewOnly(sayGearing)],
  [{ exec: (words) => buyAsked(words, s.part) }, viewOnly(sayToBuy), () => hasSteps(s.part)], // with no model yet Claude answers
  [sizeQuestion(wholeSizeAsked), viewOnly(sayWholeSize)],
  [sizeQuestion((words, part) => fitsAsked(words, part, bareUnit())), viewOnly(sayFits)],
  [{ exec: (words) => weightAsked(words, s.part) }, viewOnly(sayWeight)],
  [{ exec: (words) => standAsked(words, s.part) }, viewOnly(sayStanding)],
  [{ exec: faultsAsked }, viewOnly(sayFaults), () => hasSteps(s.part) && !claudeAsks()], // else Claude answers
  [{ exec: (words) => liftAsked(words, s.part) || null }, viewOnly(sayLift)],
  [sizeQuestion(volumeAsked), viewOnly(sayVolume)],
  [{ exec: (words) => lastChangeAsked(words) || null }, viewOnly(sayLastChange), () => !claudeAsks()], // else it may be about the question
  [{ exec: guessesAsked }, viewOnly(sayGuesses), (asked) => asked !== 'needed' || !claudeAsks()],
  // After a question about sizes, or with a "size plate" on the part, they may be about that.
  [{ exec: (words) => sizesAsked(words) || null }, viewOnly(saySizes), () => !isNameIn('size', { ...s.part, name: '' }) && !isNameIn('sizes', { ...s.part, name: '' }) && !(claudeAsks() && /\bsizes?\b/i.test(s.ask.text))],
  // After "which pieces should be printed?" or "what material is it?" they may be part of the talk with Claude.
  [{ exec: (words) => piecesAsked(words) || null }, viewOnly(sayPieces), () => hasSteps(s.part) && !(claudeAsks() && /\b(?:pieces?|made (?:up )?of|materials?)\b/i.test(s.ask.text))],
  // Only alone: what follows "the drawer slides out 60 mm and" is mostly about the drawer too. "The lid only opens 90 degrees?" is a question.
  [{ exec: (words, text) => (text.includes('?') && !words.startsWith('limit ') ? null : limitSaid(words, s.part)) }, limitJoint],
  ...SAVE_COMMANDS,
  [{ exec: (_, text) => nameToSave(text) }, saveNamed],
  [ASKS_OPEN, viewOnly(sayWhereToOpen), (m) => building && !stepsNamed(m[1], s.part).length],
  [{ exec: (words) => (meansEarlier(words) ? earlierNamed(words) : null) }, (entry) => (entry.offered ? goOnWithLast() : openEarlier(entry))],
  [{ exec: (words) => (meansEarlier(words) && asksLast(words, s.part)) || null }, viewOnly(() => say('There is no earlier part in this browser yet.'))],
  [{ exec: (words) => asksList(words, s.part) || null }, viewOnly(sayEarlier), () => building],
  [{ exec: (_, text) => nameGiven(text) }, nameAloud],
  // An answer that is still under way would use the old name, so then Claude gets the sentence.
  [{ exec: (_, text) => pieceRenamed(text, s.part) }, onScreen(renamePiece), () => !inFlight().length],
  // "Make a new part for the lid", "start a new one" and "delete it" may mean a piece of the model, so those go to Claude.
  // Before removing a piece, so that no step with a similar name is taken for "the whole thing".
  NEW_PART,
  NEW_PROJECT,
  [REMOVING, (names) => removeNamed(names)],
  [{ exec: takenAway }, (names) => removeNamed(names)],
  [removing('lose'), (names) => removeNamed(names), () => !claudeAsks()],
  [{ exec: notWanted }, (names) => removeNamed(names), () => !claudeAsks()], // else it is an answer
  [removing('take out', (names) => canRemove(names) && !anySlides(names)), (names) => removeNamed(names)], // "take out the drawer" may mean sliding it
  [pieces(new RegExp(`^(?:${REMOVE}|take out) all (?:of )?the `), (names) => removalNamed(names, s.part, true) !== null), (names) => removeNamed(names, true)],
  [/^(?:remove|delete|get rid of) this$/, removeClicked, () => clickedStep() !== null && removalOf([clickedStep()], s.part) !== null],
  [/^hide this(?: (?:piece|part))?$/, hideClicked, () => clickedSteps().length > 0],
  [/^show (?:me )?only this(?: (?:piece|part))?$/, showClickedAlone, () => aloneSteps(clickedSteps(), s.part) !== null], // a hole alone is nothing to see
  // "From the top" starts many a sentence about the part, and answers "is that from the top or the bottom?".
  [{ exec: (words) => (/^from /.test(words) ? viewAsked(words) : null) }, movesView(turnView), () => !claudeAsks() || !/\b(?:from|where|which)\b/i.test(s.ask.text)],
  // The names on the buttons under the 3D view. "Right" is on none of them, and mostly means yes.
  [{ exec: (words) => (/^(front|back|top|bottom|left|side|3[- ]?d)$/.test(words) ? viewAsked(`${words} view`) : null) }, movesView(turnView), meansView],
  [{ exec: (words) => centerAsked(words) && words }, movesView(fitView), centersView],
  [/^(the )?inside$/, viewOnly(() => showInside(true)), meansView],
  SAYINGS_COMMAND,
  REPEAT_COMMAND,
  [{ exec: howTo }, viewOnly(sayHowTo), ({ topic }) => (topic === 'recordings' ? Boolean(recorder) : building || topic === 'mic')], // when only recording, the other buttons are of no use
  // After "should the picture on the lid go?" it is an answer.
  [{ exec: (words) => pictureToRemove(words, s.part) }, viewOnly(sayHowTo), () => building && !(claudeAsks() && /\b(?:photo|picture|image)s?\b/i.test(s.ask.text))],
  [{ exec: (words) => pressNeeded(words, s.part) }, viewOnly(sayHowTo), () => building && !claudeAsks()], // else it may be an answer
  [ASKS_CHECK, () => ask('check'), ownModel],
  [ASKS_CHECK, viewOnly(() => say('There is no model to check yet. Say what you want made, or show a part.'))],
  [{ exec: (words, text) => (ASKS_FIX.test(words) ? text : null) }, checkAfter, meansFix],
  [{ exec: (words, text) => (findsFault(words) && !text.includes('?') ? text : null) }, compareAfter, picturesTell],
  [/^(model|study) this (view|side)$/, lookAloud, canLook], // "look at this side" mostly belongs to what is said about the part
  [/^(freeze( (it|that|this|the picture))?|(let me )?measure (it|that|this)|measure on the picture)$/, freezePicture, pictureOn],
  [/^(stop listening|(don't|do not) listen|(mic|microphone) off|turn off the (mic|microphone)|turn the (mic|microphone) off|mute( (yourself|the (mic|microphone)))?)$/, viewOnly(() => turnMicOff())],
  [/^(unmute( (yourself|the (mic|microphone)))?|(mic|microphone) (back )?on|turn (back )?on the (mic|microphone)|turn the (mic|microphone) (back )?on|start listening( to me)?|listen to me)$/, viewOnly(() => turnMicOn()), meansMic],
  [/^(lights? (on|off)|turn the lights? (on|off)|turn (on|off) the lights?)$/, (m) => askLight(!/\boff\b/.test(m[0]))],
  [{ exec: (words, text) => (meansUnits(words) ? unitsAsked(words, text) : null) }, viewOnly((unit) => setUnits(unit))],
  [{ exec: (words, text) => (otherUnitsAsked(words, text) && meansUnits(words)) || null }, viewOnly(sayUnitsShown)],
  [{ exec: (words) => colourAsked(words, s.part) }, viewOnly(() => sayAloud(NO_COLOURS)), () => building && !claudeAsks()], // else it may be an answer
  [/^(read ((it|the answers) )?(aloud|out loud)|read it to me|turn on read aloud|turn read aloud on)$/, () => setAloud(true)],
  [/^talk to me$/, () => setAloud(true), () => !readsAloud()],
  [/^(stop reading( aloud| out loud)?|(don't|do not) read ((it|the answers) )?(aloud|out loud)|turn off read aloud|turn read aloud off)$/, () => setAloud(false)],
  [/^(stop talking|(be )?quiet|shush)$/, () => setAloud(false), () => readsAloud()], // else there is no voice to stop
  [{ exec: retryAsked }, viewOnly(() => tryAgain()), () => mayRetry], // like the button, it leaves the example only when it asks Claude something
];

const stillRecording = () => finishing || say('Still recording. Say "stop and save" to end it.');

const REC_COMMANDS = [
  [/^mark ((it|that|this)( as wrong)?|(a|the|this|that) problem)$/, () => rec.mark(why)],
  [/^((stop|end|finish) ((the|this) )?recording( and save( it)?)?|stop and save( it)?|save and stop|(save|save and (stop|end|finish)) ((the|this) )?recording)$/, (m, via) => (finishing && via === 'voice') || stopCamera()], // said just before pressing Stop, it is not a second press
  // A single "stop" may be meant for something else, so these end nothing.
  [/^(stop|pause( ((the|this) )?recording)?)$/, stillRecording, () => !measuring()],
  [/^(i'm|i am|we're|we are) done$/, stillRecording, () => !measuring() && !claudeAsks()], // else it is an answer
];
// Marks the problem like "mark that", but it is also a correction, so it goes on to Claude.
const WRONG = /^((no|hey) )*(that'?s|that is|this is) (wrong|not right)$/;

// The command that all of the words are, or null. As they are they go first, so "show back" is the view, and then "open lid" as "open the lid": such a command is `named`.
function commandIn(text, commands, alone = true) {
  const plain = plainWords(text);
  const asSaid = [...new Set([plain, withoutStart(plain, claudeAsks() ? s.ask.text : '')])];
  const pointing = camera.live || clickedStep() !== null;
  const named = asSaid.map((words) => withThe(words, text, s.part, pointing)).filter((words) => words && !asSaid.includes(words));
  for (const words of [...asSaid, ...named]) {
    const isNamed = named.includes(words);
    const said = asOpenOrClose(words, s.part, bareUnit());
    for (const [pattern, run, when] of commands) {
      const m = pattern.exec(said, isNamed ? words : text); // a name is taken from the text, with its capitals
      if (m && (!when || when(m, alone))) return { words, named: isNamed, viewOnly: Boolean(run?.viewOnly), movesView: Boolean(run?.movesView), onScreen: Boolean(run?.onScreen), run: (via) => run(m, via) };
    }
  }
  return null;
}

const wholeCommand = (text) => commandIn(text, [...COMMANDS, ...WHOLE_COMMANDS, ...(recorder?.on ? REC_COMMANDS : [])]);

// The command in a sentence, and what is said after it: null when the command is all of it.
function splitCommand(text) {
  const whole = wholeCommand(text);
  if (whole) return { command: whole, rest: null };
  const wanted = afterVerdict(text, claudeAsks() ? s.ask.text : '');
  const undoing = wanted ? splitCommand(wanted) : null;
  if (undoing?.command && stepsToUndo(undoing.command.words) !== null) return undoing; // the verdict is the reason, which must not undo twice
  const together = movesTogether(text, jointMove, claudeAsks() ? s.ask.text : '');
  const [first, rest] = together ? [null, together.rest] : splitSentence(text) || [];
  const command = together ? { words: together.moves.join(' and '), run: () => swingTogether(together.moves) } : first ? commandIn(first, COMMANDS, false) : null;
  if (together && rest === null) return { command, rest };
  if (command?.named) return splitCommand(`${command.words}, ${rest}`); // where "open the lid" ends and what "it" is after it is told by "the"
  if (command && rejectsLast(withoutStart(plainWords(rest)))) return { command, rest: null }; // the reason for "undo that", which must not undo twice
  if (command && asksLastAlone(withoutStart(plainWords(rest)))) return { command: null, rest };
  // In "hide the lid and handle" the handle is one more piece, that was not found. So nothing is hidden or moved, and Claude gets all of it.
  // In "look at the lid and make it thicker" Claude has to hear what "it" is.
  const near = command && closerNamed(command.words, command.words);
  const listing = command && (near || LISTS_PIECES.test(command.words)) && mayStartWithName(rest);
  const goesOn = near && /\b(?:it|its|them|they|their)\b/i.test(rest);
  const unclear = goesOn && (findsFault(plainWords(rest)) || ASKS_FIX.test(plainWords(rest))); // in "look at the lid, it doesn't look right" only the lid is meant
  return { command: unclear || ((listing || goesOn) && !splitCommand(rest).command) ? null : command, rest };
}

// "Make the wall 4 mm. New part. It is a round lid" as what comes before the new part, or '' when it comes first. Null when none is asked for.
function beforeNewPart(text) {
  const begins = (words) => commandIn(splitBefore(words, () => true)?.[0] ?? words, [NEW_PART, NEW_PROJECT]) !== null;
  return begins(text) ? '' : splitBefore(text, begins)?.[0] ?? null;
}

// After a change these may take it back, "repeat that" may mean the change, or "go back" may mean the back of the real part, so Claude gets the whole sentence.
const UNCLEAR_AFTER = /^(never ?mind|repeat that|bring (it|that|them) back|(forget|ignore) (about )?(it|that)|cancel( it)?|go back)$/;

// "Move the hole 5 mm and rotate it 90 degrees" is all about the hole, and so is "and flip it over".
const mayTurnPiece = (words) => Boolean(turnAsked(words) || overAsked(words)) && !/\bthe (?:model|view|part)\b/.test(words);

// "Make it 5 by 3, in inches", "make it 5 by 3, inches please" and "make it 5 wide and use cm" say what the numbers are in.
const mayBeUnitOfSize = (words, text) => (UNITS_OR_ANSWER.test(words) && unitsAsked(words, text) !== null) || otherUnitsAsked(words, text);

// "Make the wall 4 mm and save it as an STL" as what comes before the command and the command, or null.
function commandAfter(text) {
  const [first, rest] = splitSentence(text) || [];
  const command = first ? wholeCommand(rest) : null;
  if (!command || UNCLEAR_AFTER.test(command.words) || asksLastAlone(command.words) || rejectsLast(command.words) || findsFault(command.words) || ASKS_FIX.test(command.words) || mayBeUnitOfSize(command.words, rest) || mayTurnPiece(command.words) || colourAsked(command.words, s.part)) return null;
  return [text.includes(`${first}?`) ? `${first}?` : first, rest]; // some changes don't count as a question
}

// Whether all of a sentence is about the example on screen, as in "show me the back and zoom in" or "undo".
// While it still plays, only the view can be changed.
function keepsExample(text) {
  const { command, rest } = splitCommand(text);
  return Boolean(command?.viewOnly || (command?.onScreen && mode === 'idle')) && (rest === null || keepsExample(rest) || (command.movesView && centerAsked(plainWords(rest))));
}

// Whether all of a sentence changes known sizes of the example on screen, moves a step of it or changes how many copies it has, which needs no part of their own.
// Not while it plays, or once a camera, photo or talk session has begun: words are about their own part then.
function resizesExample(text) {
  if (!s.example || shelved || mode !== 'idle' || splitCommand(text).command) return false;
  return Boolean(wholeFactor(text, s.part) || wholeToSize(text, s.part, bareUnit()) || stepsMoved(text, s.part, bareUnit(), longestSide(report), s.ask.text) || correction(text, resized) || quickEdits(text, s.part, bareUnit(), s.ask.params, s.ask.text, s.units) || sizeBefore(text, s.part, past) || stepsCounted(text, s.part, s.ask.text) || plainEdit(text, s.part, bareUnit(), s.ask.text));
}

// The line for "no, 4 mm" or "a bit more" right after `last` was changed, or null, also when anything else has changed the model since.
function correction(text, last) {
  if (!last || Date.now() - last.at > CORRECTING || last.step !== past.at(-1) || last.model !== modelNow()) return null;
  return (last.unit && correctedSize(text, s.part, last.unit, last.name)) || steppedSize(text, s.part, last);
}

// `others` is what else the whole sentence may have been, so a part of it goes on without them.
function heard(text, { picture = null, via = 'voice', cause = why, others = [], retry = retryOffered(), previous = justSaid } = {}) {
  settleTurn();
  mayRetry = retry; // before anything below hides the button
  why = trace('heard', { text, via }, cause);
  const piece = pieceNamed(text, s.part);
  if (piece !== undefined) lastNamed = { name: piece, of: s };
  const asksSayings = commandIn(text, [SAYINGS_COMMAND]);
  // Asking what there is to say, or looking at the example, trying things out on it or changing its size, is no start on a part of their own, and the example can be saved, as from the menu.
  // One that plays over their own part makes way for such a command, which then works on that part.
  if (!asksSayings && !commandIn(text, SAVE_COMMANDS) && (shelved || !keepsExample(text)) && !resizesExample(text)) leaveExample();
  const filler = via === 'voice' && onlyFiller(text) && !answersYesNo(text, s.ask.text);
  const before = via === 'voice' && cutOff && Date.now() - cutOff.at <= JOIN ? cutOff.text : '';
  const last = resized;
  const aside = filler || commandIn(text, [REPEAT_COMMAND]) !== null; // what the page waits for, it still waits for after these
  if (!aside) resized = null;
  if (!aside) justSaid = { text, part: clone(s.part), of: s };
  if (!aside) cutOff = null; // an "um" does not come between two halves of a sentence
  if (!aside) problem(''); // an "um" must not take the Try again button away
  if (!filler && !asksSayings) showSayings(false); // with both hands on the part, going on talking puts it away
  caption(text);
  if (!filler) tell('you', text);
  const plain = plainWords(text);
  const pictures = phrase;
  phrase = null;
  if (recorder?.on) rec.heard(plain, why);
  const { command, rest } = splitCommand(text);
  if (!aside) viewMoved = command?.movesView ? Date.now() : 0;
  if (!aside) whichFile = 0; // answered, or they went on to something else
  if (command) {
    why = trace('command', { text: command.words }, why);
    command.run(via);
    if (rest === null) return;
    phrase = pictures;
    return heard(rest, { picture, via, cause, retry, previous });
  }
  // Claude gets such a sentence whole, and would make the next part out of the one the recording is about to get.
  const ending = partHeld() ? beforeNewPart(text) : null;
  if (ending !== null) {
    if (ending) {
      phrase = pictures;
      heard(ending, { picture, via, cause, retry, previous });
    }
    return nextPart();
  }
  if (recorder?.on && WRONG.test(plain)) rec.mark(why);
  if (!filler) passJudge();
  const side = sideShown(text);
  const now = side && camera.live ? camera.grab() : null;
  if (now) nameSide(side, now);
  const clicked = pointsOnly(`${before} ${text}`, s.part) ? clickedStep() : null;
  if (changeNow(text, last, clicked, previous)) return;
  const withFile = splitBefore(text, (rest) => commandIn(rest, SAVE_COMMANDS));
  const halves = commandAfter(text) ?? withFile;
  if (halves && changeNow(halves[0], last, clicked, previous)) {
    phrase = pictures;
    return heard(halves[1], { picture, via, cause, retry, previous });
  }
  if (filler) {
    // They are still thinking, so the next phrase may yet finish the one before.
    const at = Date.now();
    for (const t of s.talk) if (at - t.at <= JOIN) t.at = at;
    return;
  }
  const saves = building && withFile; // when only recording, no answer comes to save after
  if (saves) text = withFile[0]; // Claude cannot save files
  const words = { who: 'person', text, fresh: true, event: why, ...(via === 'voice' && { at: Date.now() }), ...(clicked && { clicked }), ...(others.length && !saves && { others }) };
  s.talk.push(words);
  if (saves) {
    const { words: command } = commandIn(withFile[1], SAVE_COMMANDS);
    trace('command', { text: command }, why);
    const refused = fileRefused(command);
    if (refused) askWhichFile(refused);
    else {
      const files = filesAsked(command, s.part, withFile[1])?.map((format) => ({ format }))
        ?? [{ format: fileAsked(command, s.part), toPrint: printAsked(command), ...pieceFileAsked(command, s.part, withFile[1]) }];
      toSave.push(...files.map((file) => ({ ...file, words, by: null })));
      say('I will save it after this.');
    }
  }
  if (picture) shots.push({ shot: picture, text: 'The frozen picture they just measured on.', frozen: true, words });
  else {
    const quote = text.slice(0, 60);
    const taken = [];
    if (pictures?.start) taken.push({ shot: pictures.start, text: `The camera as they began saying "${quote}".`, at: pictures.began, quote, words });
    if (camera.live) taken.push({ shot: now ?? camera.grab(), text: `The camera as they finished saying "${quote}".`, at: Date.now(), quote, main: true, words });
    shots.push(...taken);
    lately = [...lately, ...taken].slice(-LATELY);
    const moving = movementWords(text, before);
    if (moving) addMovement(moving.slice(0, 60), words);
    else if (via === 'voice') cutOff = { text, at: Date.now() };
  }
  drawUndo();
  save();
  schedule();
}

// Whether "double the size" may be about one size or piece after this sentence. It may after an unclear one that has no answer yet.
function mayMeanOne(previous) {
  if (previous?.of !== s || previous.whole) return false;
  const { text, part, unclear } = previous;
  return aboutOne(text, part, s.part) || Boolean(unclear && JSON.stringify([part.params, part.features]) === modelNow());
}

// A plain change to known sizes happens on the spot, without waiting for Claude. Returns whether the words were one.
// `last` is the size that the sentence before changed, which these words may correct or go on with.
// `clicked` is the step they point at, which "make this twice as big" is about then, and not the whole part.
// `previous` is the sentence before. When it was about one size or piece, "double the size" may be about that one, so Claude gets it.
function changeNow(text, last, clicked, previous) {
  if (turn && !canOvertake()) return false;
  const toSize = clicked ? null : wholeToSize(text, s.part, bareUnit());
  const factor = clicked ? null : toSize?.factor ?? wholeFactor(text, s.part);
  // Not on the example, which Claude does not get.
  if (factor && !s.example && saysOnlySize(text) && (last || mayMeanOne(previous))) {
    justSaid.unclear = true;
    return false;
  }
  if (factor) {
    justSaid.whole = true;
    const mending = turn?.repairing;
    makeWay();
    why = trace('edit', { line: { factor, ...toSize?.line } }, why);
    let names;
    edit(() => (names = scaleWhole(s.part, factor, toSize?.line)), [], SIZED);
    const dropped = mending || aside.length || crew.length;
    // What is still being answered, and the versions kept to fall back on, have the old scale.
    outOfScale();
    scaleOwn((part) => scaleWhole(part, factor, toSize?.line));
    dropAside();
    dropPieces();
    good.clear();
    s.talk.push({ who: 'person', text, event: why, size: names });
    say(toSize ? wholeSizedSaid(toSize) : factorSaid(factor));
    if (toSize) settleAsk(toSize.line.param);
    if (dropped) sawSomething(); // the sides they were about still need their look
    checkIfWanted();
    save();
    return true;
  }
  const move = stepsMoved(text, s.part, bareUnit(), longestSide(report), s.ask.text, clicked);
  if (move) {
    moveSteps(text, move);
    return true;
  }
  const corrected = correction(text, last);
  const before = corrected ? null : sizeBefore(text, s.part, past);
  const sized = corrected || before ? [corrected ?? before] : quickEdits(text, s.part, bareUnit(), s.ask.params, s.ask.text, s.units);
  const lines = sized ?? guessesConfirmed(text, s.part);
  if (!lines) {
    const counted = stepsCounted(text, s.part, s.ask.text);
    if (!counted) return changePlain(text);
    countSteps(text, counted);
    return true;
  }
  const step = sized?.length === 1 && stepMade(text, sized[0], s.part.params[sized[0].param], last);
  const next = sized && correctable(text, sized, (corrected && last.unit) || bareUnit()); // null after "1 mm thicker", which "a bit more" can still go on with

  const dropped = turn?.repairing;
  makeWay();
  for (const line of lines) why = trace('edit', { line }, why);
  const names = lines.map((l) => l.param);
  const scaled = setSizes(names, () => applySizes(s.part, lines, scaleSide()));
  s.talk.push({ who: 'person', text, event: why, size: names });
  say(`${sized ? sizesSaid(lines) : confirmedSaid(lines)}${scaled}`);
  const answered = lines.find((l) => l.source !== 'guess' && s.ask.params.includes(l.param)); // a guess made longer is still to be measured
  if (answered) settleAsk(answered.param);
  if (dropped) afterRepair();
  if (step || next) resized = { ...step, ...next, at: Date.now(), step: past.at(-1), model: modelNow() };
  checkIfWanted();
  save();
  return true;
}

// The same for a plain number of a step, as in "make the feet 10 mm tall", which becomes a size of its own.
function changePlain(text) {
  const found = plainEdit(text, s.part, bareUnit(), s.ask.text);
  if (!found) return false;
  const { id, path, value, unit } = found;
  const label = capital(found.label);
  const was = plainSizes(s.part.features.find((f) => f.id === id)).find((size) => String(size.path) === String(path));
  const dropped = turn?.repairing;
  makeWay();
  why = trace('edit', { line: { id, path, value, unit, source: 'said', label } }, why);
  let name;
  edit(() => (name = namePlain({ id, path }, { label, value, unit, source: 'said' })), [id], SIZED);
  s.talk.push({ who: 'person', text, event: why, size: [name] });
  const line = { param: name, value, unit, label };
  say(sizesSaid([line]));
  if (dropped) afterRepair();
  const step = stepMade(text, line, { value: was.value, unit: 'mm' });
  const next = correctable(text, [line], bareUnit());
  if (step || next) resized = { ...step, ...next, at: Date.now(), step: past.at(-1), model: modelNow() };
  checkIfWanted();
  save();
  return true;
}

// Puts steps where stepsMoved() says, as one edit.
function moveSteps(text, { name, steps, value, unit, way, centered, already }) {
  const said = centered ? `The ${name} ${isPlural(name) ? 'are' : 'is'} in the middle ${already ? 'already' : 'now'}.` : `The ${name} moved ${formatSize(value, unit)} ${way}.`;
  replaceSteps(text, { move: name, ...(centered ? { to: 'middle' } : { value, unit, way }) }, already ? [] : steps, said);
}

// Gives steps the number of copies that stepsCounted() says, as one edit.
function countSteps(text, counted) {
  replaceSteps(text, { copies: counted.name, count: counted.count }, counted.steps, countedSaid(counted));
}

// Puts these steps in the place of those with the same ids, as one edit, and says what was done. Without any, nothing had to change.
function replaceSteps(text, line, steps, said) {
  const dropped = turn?.repairing;
  makeWay();
  why = trace('edit', { line }, why);
  if (steps.length) edit(() => {
    s.part.features = s.part.features.map((f) => steps.find(({ id }) => id === f.id) ?? f);
  }, steps.map((f) => f.id));
  s.talk.push({ who: 'person', text, event: why, changed: steps.length > 0 });
  say(said);
  if (dropped) afterRepair();
  checkIfWanted();
  save();
}

// No request follows a change made on the spot, to pick up what was waiting for the repair that it ended.
function afterRepair() {
  sawSomething();
  freeAside();
}

// Clears the way for a change made on the spot. One that is all in stays, to mend its own steps, as no request follows.
function makeWay() {
  if (turn?.settling) turn.showAsk();
  else if (turn) overtake();
}

// The movement they have just shown goes with their words, when the camera saw one.
function addMovement(quote, words) {
  const shown = {
    movement: camera.movement().catch(() => null),
    text: movementText(quote),
    words,
  };
  shots.push(shown);
  shown.movement.then((blob) => blob || (shots = shots.filter((p) => p !== shown)));
}

// Until they choose, follow the unit most of their own sizes were given in.
function bareUnit() {
  if (s.units) return s.units;
  const given = Object.values(s.part.params).filter((p) => p.source !== 'guess' && Object.hasOwn(MM, p.unit));
  return given.filter((p) => p.unit === 'in').length * 2 > given.length ? 'in' : 'mm';
}

function schedule() {
  stopAgain(); // words go first
  if (finishing) failedTask = null; // and Stop waits for them
  waitingSince ||= Date.now();
  clearTimeout(timer);
  timer = setTimeout(() => {
    // Let a sentence finish, but do not wait for ever on a fast talker.
    if (midPhrase() && Date.now() - waitingSince < PATIENCE) return schedule();
    ask('talk');
  }, QUIET);
}

// What was said during an answer has waited long enough. Words that failed go when their own wait is over.
// A sentence whose full request is out already goes on at once. One whose answer is in the model has nothing to wait for, so the
// one before it is mended first, in its own undo step.
function sendWaiting() {
  if (coming.length && !coming[0].landed) overtake();
  if (!againTimer && s.talk.some((t) => isWaiting(t) && !onItsWay(t))) schedule();
}

// ---------- seeing ----------

// The newest kept side that was not studied yet.
const waiting = () => camera.views.findLast((v) => !v.sent);
const comparable = () => s.part.features.length > 0 && camera.views.length >= 3;
const modelNow = () => JSON.stringify([s.part.params, s.part.features]);
// A sharper picture of a side has the time of the one it replaced, so it is not new.
const resting = () => Boolean(auto.rest) && auto.rest.model === modelNow() && !camera.views.some((v) => v.kept > auto.rest.at);
const newPhotos = () => camera.views.filter((v) => v.added && !v.sent);
// Whether a picture that is sent stands for this kept side too. Without a live camera
// each photo was picked by hand, so one that looks much like another still goes itself.
const shows = (shot, side) => current(shot) === current(side) || ((camera.stream || !side.added || side.sent) && camera.same(shot, side));

const samePicture = (a, b) => camera.same(a, b) && camera.same(b, a);
// The side they said a picture shows. It wins over what Claude sees in it.
const saidSide = (shot) => (camera.shows(shot) ? named.findLast((n) => samePicture(n, shot))?.side : undefined);

const shownOf = (side) => (shown.get(side) ?? []).map((o) => ({ ...o, shot: current(o.shot) }));
// Whether they or Claude have named a side for sure, also in a picture that was not kept.
const sideKnown = () => [...shown.values()].some((old) => old.length > 0);
// What the model is compared with: the kept pictures, and those of a side known for sure that were not kept.
const knownViews = () => withRemembered(camera.views, [...shown.keys()].flatMap(shownOf).map((o) => o.shot).filter((shot) => camera.shows(shot) && !takenOut.has(shot)), shows);
function rememberSide(side, shot, said) {
  const old = shownOf(side);
  if (old.some((o) => o.shot === shot)) return false;
  // By age, as an answer that words overtook can come after one about a newer picture.
  const same = [...old.filter((o) => o.said === said), { shot, said }].sort((a, b) => a.shot.id - b.shot.id).slice(-SIDE_PICTURES);
  shown.set(side, [...old.filter((o) => o.said !== said), ...same]);
  return same.some((o) => o.shot === shot);
}

// A question for a side has its answer once a new picture shows that side for sure.
function markSeen(side) {
  seenAt.set(side, Date.now());
  if (claudeAsks() && !s.ask.params.length && sideAsked(s.ask.text) === side) setAsk('');
}
const seenSince = (ask, time) => !ask.params?.length && seenAt.get(sideAsked(ask.text)) >= time;

async function nameSide(side, picture) {
  const sides = shown; // a new part starts with none
  const shot = await picture.catch(() => null);
  if (!shot || sides !== shown || !camera.shows(shot)) return;
  if (REMEMBERED.includes(side)) {
    named.push({ sig: shot.sig, at: shot.at, side });
    for (const v of new Set([shot, ...camera.views.filter((o) => samePicture(shot, o))])) v.seen = { pieces: [], ...v.seen, side, sure: true, said: true };
    for (const [other, old] of shown) if (other !== side) shown.set(other, old.filter((o) => o.said || !samePicture(o.shot, shot)));
  }
  if (rememberSide(side, shot, true)) markSeen(side);
  dropHollowAsk();
  picturesChanged();
}

function forgetSides() {
  shown = new Map();
  seenAt = new Map();
  named = [];
  for (const v of camera.views) delete v.seen;
  if (!removed) return;
  delete removed.shot.seen;
  removed.sides = [];
}

// The pictures for the one check against the best sides together, while that is still to come and enough are known.
const bestSides = () => (camera.stream && !auto.together && s.part.features.length ? sidesTogether(knownViews(), report?.box) : null);

// Showing a new side is enough: Claude models it unprompted, even mid-phrase,
// since words can overtake it. While words are being answered or about to be sent, the
// look starts beside them, as if they had overtaken it already. Once a few sides are in
// and nothing new comes, it waits for a quiet moment and checks the shape against all of
// them, one time per part. After many changed steps a check goes before the waiting sides,
// beside the words too, or the sides would wait for it, and then a side goes first again.
// So does the one check against the best sides together, as soon as enough of them are known.
// A side shown during a check nobody asked for does not wait for it: the look overtakes it, as words do.
// Looks that keep changing nothing stop until the person asks for something.
// Without a live camera only added photos count, and those go on until all were sent.
// Then the model is compared with them once, and once more when later photos change it.
const photosDone = () => !camera.stream && building && mode === 'photo' && !adding && !finishing && !auto.checked && auto.changed && comparable() && !newPhotos().length;
const isCheck = (mine) => mine?.task === 'check';

// A design made from words alone has no pictures to be compared with, and there may be no next request to
// tell Claude what the kernel warns of. So once the first full design is in and they pause, it is checked by
// itself, one time, if there is any warning, and once more after each answer to words that adds or remakes
// steps or joints. Words go first, and overtake it as they do a look.
// After Stop, catchUp() begins it.
const mendOwed = () => auto.mend && s.invented && !owed && !failedTask && building && claude;
const redesigns = (mine) => mine.task === 'fill' || (mine.task === 'words' && Boolean(mine.before) && remade(mine.before, s.part, mine.touched));
const oweMend = (mine) => {
  if (s.invented && !mine.stopped && redesigns(mine)) auto.mend = true;
};
const mendDue = () => mendOwed() && !auto.over && !finishing;
const mendWaits = () => turn || aside.length || judging || crew.length || blocked || adding || midPhrase() || s.talk.some((t) => t.fresh);
const warnings = () => [...new Set((report?.problems ?? []).filter((p) => p.level === 'warning').map((p) => `${p.id}: ${p.text}`))].sort().join('\n');
const toMend = () => ![auto.mended, ''].includes(warnings());
async function mendDesign() {
  if (!mendWaits()) await engine.lookedOver();
  if (!mendDue()) return;
  settleTurn();
  if (mendWaits() || engine.busy()) return sawSomething();
  if (toMend()) return ask('check', true);
  auto.mend = false;
}

// What there is to ask for by itself as things stand now, and the time from which it may go out: a look, a check that goes
// before the waiting sides ('due'), or one for when they pause.
function nextUnasked() {
  if (mendDue()) return { what: 'mend' };
  const photo = !camera.stream && !adding && !finishing && auto.idle < IDLE_LOOKS && newPhotos()[0];
  if (failedTask || !(camera.stream || owed || photo || photosDone())) return { what: 'nothing' }; // sides kept before the camera dropped out still count
  // Timed from the side that has waited longest, or each new one would put the look off again.
  const side = photo || camera.views.find((v) => !v.sent);
  const look = owed || photo || (!auto.over && auto.idle < IDLE_LOOKS && auto.count < MOST_LOOKS && side);
  const many = camera.stream && auto.steps >= MANY_STEPS && comparable() && !(look && auto.sideFirst);
  const comparing = isCheck(turn) || aside.some(isCheck);
  if (!comparing && !owed && !auto.over && !resting() && (many || bestSides())) return { what: 'due', from: 0 };
  if (look) return { what: 'look', from: owed ? 0 : side.kept + SETTLE };
  return auto.checked || resting() || !comparable() ? { what: 'pause' } : { what: 'check', from: 0 };
}

function sawSomething() {
  clearTimeout(auto.timer);
  const { what, from } = nextUnasked();
  if (what === 'nothing') return;
  if (what === 'pause') return tellPaused();
  if (what === 'mend') {
    auto.timer = setTimeout(mendDesign, RETRY);
    return;
  }
  auto.timer = setTimeout(() => {
    const now = nextUnasked();
    if (now.what !== what || now.from > from) return sawSomething(); // what it was for is done, or gone
    const fresh = what === 'look';
    const since = Date.now() - auto.last;
    const over = fresh && !owed && isCheck(turn) && canWait(turn);
    const inTheWay = fresh && !owed ? aside.some((mine) => !isCheck(mine)) : aside.length > 0;
    const talking = turn && !over ? turn.task === 'words' : !owed && s.talk.some((t) => t.fresh);
    const beside = talking && what !== 'check' && !owed && building && claude && !blocked && s.part.features.length > 0;
    if (inTheWay || (judging && !(judging.late && fresh)) || crew.length || (((turn && !over) || talking) && !beside) || (adding && !camera.stream) || (!owed && since < (what === 'check' ? 9000 : BETWEEN))) return sawSomething();
    if (what === 'check' && midPhrase()) return sawSomething();
    auto.last = Date.now();
    if (fresh) {
      auto.count++;
      auto.idle++; // until it changes something
      auto.told = false;
    }
    if (over) overtake('a new side');
    ask(fresh ? 'look' : 'check', true, beside);
  }, what === 'check' ? 4000 : Math.max(RETRY, from - Date.now()));
}

// Says once per pause that a new side waits only because the looks have stopped.
// Until its turn comes, whatever is being asked, said or read goes first.
function tellPaused() {
  const stopped = auto.idle >= IDLE_LOOKS || auto.count >= MOST_LOOKS;
  if (auto.told || !stopped || auto.over || finishing || !building || !claude || blocked || mode !== 'live' || !camera.live || !waiting()) return;
  if (turn || aside.length || crew.length || midPhrase() || s.talk.some((t) => t.fresh) || lineTaken()) {
    auto.timer = setTimeout(sawSomething, RETRY);
    return;
  }
  auto.told = true;
  say(PAUSED);
}

// A sentence whose picture is known not to show the part gets the last one before it that does.
async function withPart(taken) {
  const lost = taken.filter((p) => p.main && p.shot && !camera.shows(p.shot));
  if (!lost.length) return taken;
  const spoken = await Promise.all(lately.map(async (p) => ({ shot: await Promise.resolve(p.shot).catch(() => null), at: p.at })));
  const earlier = [...spoken, ...camera.views.map((v) => ({ shot: v, at: v.kept }))]
    .filter((p) => p.shot && camera.shows(p.shot)).sort((a, b) => a.at - b.at);
  const found = new Map();
  for (const p of lost) {
    const last = earlier.findLast((o) => o.at <= p.at);
    if (!last) continue;
    const ago = Math.round((p.at - last.at) / 1000);
    const when = ago > 10 ? `${ago} seconds` : 'a moment';
    found.set(p, { ...p, shot: last.shot, instead: true, text: `The part ${when} before they said "${p.quote}". It was out of view while they spoke.` });
  }
  // Nor does the picture they began on go along when it is empty too.
  const useless = new Set([...found.keys()].map((p) => p.quote));
  return taken.filter((p) => p.main || !p.shot || !useless.has(p.quote) || camera.shows(p.shot)).map((p) => found.get(p) ?? p);
}

// For judging two models, photos go cut to the part where it is known where that is. All other requests get them whole, which scored better (TRIED.md, T-041b).
const cutToPart = (pics) => Promise.all(pics.map(async (p) => {
  const cut = p.shot && (await cutPart(p.shot).catch(() => null));
  return cut ? { ...p, ...cut, text: `${p.text} Cut close around the part.` } : p;
}));

async function pictures(task, said, shots, sides, movement) {
  const out = [];
  const room = Math.min(MOST_PICTURES, claude?.maxImages ?? MOST_PICTURES);
  // Shown without a word, it goes last and has a place of its own, unless there is hardly room for the part and its model.
  const moved = room > 3 && (await movement?.picture.catch(() => null));
  const places = moved ? room - 1 : room;
  const add = (shot, text, side = shot && saidSide(shot)) => {
    if (!shot || out.some((o) => o.shot && shows(o.shot, shot))) return false;
    return out.push({ shot, blob: shot.blob, text: side ? `${text} They said this is ${SIDE_NAMES[side].toLowerCase()}.` : text });
  };
  const addSide = (v) => add(v, `Another side of the part, ${v.seen ? seenAs(v.seen) : 'seen a little earlier'}.${takenAfter(v, camera.views, sideKnown())}`);
  if (sides) {
    await engine.settled();
    const model = await viewer.sheet(hasInside(s.part));
    const most = (claude?.maxImages ?? sides.length + 1) - (model ? 1 : 0);
    sides.slice(0, Math.max(0, most)).forEach(addSide);
    if (model) out.push({ blob: model, text: modelText(s.part), model: true });
    return out;
  }
  // Words that name the side are quoted with their own picture already.
  const sideOf = ({ shot, quote }) => (shot && !(quote && sideShown(quote)) ? saidSide(shot) : null);
  const addTaken = (p) => {
    const { shot, text, instead } = p;
    if (add(shot, text, sideOf(p)) || !shot) return;
    // One picture standing in for a sentence may belong to another one too: it goes once and says both.
    const twin = out.find((o) => o.shot && shows(o.shot, shot));
    if ((instead || twin.instead) && !twin.text.includes(text)) twin.text += ` ${text}`;
  };
  const taken = await withPart(await Promise.all(shots.filter((p) => !p.movement).map(async (p) => ({ ...p, shot: await p.shot }))));
  let main = taken.findLast((p) => p.main && p.shot) ?? taken.at(-1);
  // Whoever has pressed Stop is no longer showing the part: that room goes to the sides still waiting, or to those the model is compared with.
  if (!main && camera.live && !(finishing && (task === 'check' || unseen()))) main = { shot: await camera.grab(), text: 'The camera right now.' };
  const photos = camera.stream ? [] : newPhotos();
  let cut = null;
  if (main?.shot?.close && task !== 'rough' && (task === 'words' || !photos.length)) {
    const near = await cutPart(main.shot).catch(() => null);
    cut = near
      ? { blob: near.blob, text: 'A closer cut of that same picture, around the part, for small details.' }
      : { blob: main.shot.close, text: 'A closer cut of that same picture, where the part is being moved, for small details and for reading a ruler.' };
  }
  if (main?.shot) {
    const same = ['look', 'fill', 'check'].includes(task) ? camera.views.filter((v) => shows(main.shot, v)) : [];
    const side = same.find((v) => v.seen);
    // The kept sides it stands for do not go themselves, so it says for them which was shown first.
    const first = same.map((v) => shownFirst(v, camera.views, sideKnown())).find(Boolean) ?? '';
    add(main.shot, `${main.text}${side ? ` This side was ${seenAs(side.seen)}.` : ''}${first}`, sideOf(main));
    out[0].instead = main.instead;
    if (cut) out.push(cut);
  }
  if (task === 'words' && said.length > 1) {
    // Each sentence may point at something else, so it keeps its own picture.
    const most = Math.min(room, out.length + 2);
    for (const p of [...taken.filter((o) => o.frozen), ...taken.toReversed().filter((o) => o.main)]) if (out.length < most) addTaken(p);
  }
  if (task !== 'rough') {
    // Like the closer cuts it goes without a shot: a place in it is no place in a picture of the camera.
    for (const { movement, text } of shots.filter((p) => p.movement).slice(-MOVEMENTS)) {
      const blob = await movement;
      if (blob && out.length < room) out.push({ blob, text });
    }
  }
  // Words go at once, also when the camera has dropped out and there is no picture.
  const enough = (task === 'rough' && out.length) || (task === 'words' && (out.length || camera.stream));
  let reminders = 0;
  for (const side of new Set(said.flatMap((t) => sidesMentioned(t.text)))) {
    if (reminders === REMINDERS || out.length >= room) break;
    const known = shownOf(side).filter((o) => camera.shows(o.shot));
    const best = known.findLast((o) => o.said) ?? known.at(-1);
    if (add(best?.shot, `${SIDE_NAMES[side]}, as they showed it earlier.`, best?.said && side)) reminders++;
  }
  if (task === 'words' && reminders < REMINDERS && out.length < room) {
    for (const name of new Set(said.flatMap((t) => piecesNamed(t.text, s.part, camera.views)))) {
      const found = pictureNamed(name, s.part, camera.views);
      if (!found || out.some((o) => o.shot && shows(o.shot, found.shot))) continue;
      const text = `The ${found.name}, as they showed it earlier.`;
      const near = await cutPiece(found.shot, found.box).catch(() => null);
      // Like every cut it goes without its shot: boxes in the answer would be those of the cut.
      if (near) out.push({ blob: near, text });
      else add(found.shot, text);
      break;
    }
  }
  if (enough) {
    // To answer a complaint, or words about a piece it has made, Claude has to see its own model.
    const about = task === 'words' && s.part.features.length && said.some((t) => saysWrong(t.text) || piecesNamed(t.text, s.part).length);
    settleTurn(); // or the picture shows another place than the words beside it
    if (about && out.length < room && !engine.busy()) {
      const model = await viewer.sheet(hasInside(s.part)).catch(() => null);
      if (model) out.push({ blob: model, text: modelText(s.part), model: true });
    }
    return out;
  }
  const quick = task === 'rough' || task === 'words';
  await (quick ? Promise.race([engine.settled(), wait(GLIMPSE)]) : engine.settled());
  settleTurn();
  const model = s.part.features.length && !engine.busy() ? await viewer.sheet(hasInside(s.part)) : null;
  // Whole photos come before any closer cut; those that do not fit go in the next look.
  for (const v of photos) if (out.length < Math.max(1, room - (model ? 1 : 0))) add(v, NEW_SIDE);
  if (model) out.push({ blob: model, text: modelText(s.part), model: true });
  if (photos.length) {
    for (const [i, { shot }] of [...out].entries()) {
      if (shot?.close && (shot === main?.shot || photos.includes(shot))) out.push({ blob: shot.close, text: `A closer cut of picture ${i + 1}, for small details and for reading a ruler.` });
    }
  }
  // The sides this look is for go before the others, so the limit drops them last.
  const newest = (task === 'look' || task === 'fill') && waiting();
  if (newest) {
    for (const v of toStudy(camera.views.filter((o) => !o.sent))) {
      if (add(v, newSide(v, camera.views, sideKnown())) && v === newest && v.close) out.push({ blob: v.close, text: 'A closer cut of that same new side, for small details.' });
    }
    // Another whole side tells more than a closer cut of the camera, unless that cut shows the newest side.
    const known = knownBefore(newest, camera.views);
    if (cut && out.length + (moved && known ? 1 : 0) > places && !camera.same(main.shot, newest)) out.splice(out.indexOf(cut), 1);
    if (known) add(known.view, known.text);
  }
  for (const p of taken.toReversed()) addTaken(p);
  if (task === 'check') {
    const sent = out.filter((o) => o.shot).map((o) => o.shot);
    const covered = sent.flatMap((shot) => [saidSide(shot) && { side: saidSide(shot) }, shot.seen, ...camera.views.filter((v) => shows(shot, v)).map((v) => v.seen)].filter(Boolean));
    const { others, again } = picturesToCheck(knownViews().filter((v) => !sent.some((shot) => shows(shot, v))), covered);
    others.forEach(addSide);
    // Another side tells more than a closer cut of the camera, and that more than a side sent twice.
    if (cut && out.length > room) out.splice(out.indexOf(cut), 1);
    again.forEach(addSide);
  } else {
    // Without a live camera the photos are all there is, so they go every time.
    const there = out.filter((o) => o.shot).map(({ shot }) => shot.seen ?? camera.views.find((v) => v.seen && shows(shot, v))?.seen);
    const left = camera.views.filter((v) => (!v.sent || !camera.live) && !out.some((o) => o.shot && shows(o.shot, v)));
    sidesFirst(left, there).forEach(addSide);
  }
  const chosen = out.slice(0, places);
  if (moved) chosen.push({ blob: moved, text: UNSAID_MOVEMENT });
  return chosen;
}

// ---------- asking Claude ----------

// One request. When only recording, everything Claude would have been given is
// written down exactly as it would have been sent, and goes nowhere.
async function send({ task, pics = [], effort, lastAsk = '', mine, causes = [], seen = report, part = s.part, talk = s.talk, others = [], unfinished = [], piece }) {
  mine.pics = pics; // by number, for the answer to point at
  for (const { shot } of pics) if (shot && shot.id > (latest?.id ?? 0)) latest = shot;
  // The boxes are those of the whole picture, so they say nothing about a cut from it.
  const partIn = ({ blob, shot }) => (blob === shot?.blob ? (shot.box ?? boxOf(shot.seen?.boxes)) : null);
  const blobs = await Promise.all(pics.map((p) => (p.model ? p.blob : brighten(p.blob, partIn(p)))));
  if (!going(mine)) return;
  const input = { part, talk, others, unfinished, pictures: pics.map((p) => p.text), report: seen, rebuilding: engine.busy(), task, lastAsk, asks: s.asks, units: bareUnit(), piece, real: !s.invented, standIn: task === 'quick' ? mine.stand.id : standInsOf(mine.stand).map(({ id }) => id), standInJoints: task === 'quick' ? [] : standInsOf(mine.stand).flatMap(({ joints }) => [...joints]).filter((id) => part.joints?.some((j) => j.id === id)) };
  const prompt = buildPrompt(input);
  const model = task === 'check' ? CHECK_MODEL : USUAL;
  if (recording()) {
    const n = String(++requests).padStart(3, '0');
    mine.number ??= n; // a repair is part of the same request
    const files = pics.map((p, i) => ({ file: keepFile(`requests/${n}-${i + 1}.jpg`, blobs[i]), text: p.text, taken: p.shot?.event ?? null }));
    const file = keepFile(`requests/${n}.json`, new Blob([JSON.stringify({ ...input, pictures: files, effort, model, sent: building, prompt }, null, 2)]));
    mine.event = trace('request', { task, piece: piece?.id, file, pictures: files.length, effort, model, sent: building, causes }, causes[0]);
    mine.first ??= mine.event; // the request itself, not its repair
  }
  if (!building) return;
  const began = performance.now();
  let first = null;
  let answeredBy = model;
  const gone = () => !going(mine);
  mine.sentAt = Date.now(); // until it says something, changes the model or ends
  const lineIn = lineReader((line) => {
    if (task === 'quick') return gone() ? undefined : takeQuick(line, mine);
    if (coming.includes(mine) && !line.empty && !line.seen) {
      mine.held.push(line);
      return landWords(mine);
    }
    if (mine.stand && !gone()) beginFull(line, mine);
    if (crew.includes(mine) || mine === judging) mine.held.push(line); // it counts as a whole, once it is all there
    else if (aside.includes(mine) && !line.stop && !line.empty && !line.seen) { // what a picture shows holds whatever was said since
      mine.held.push(line);
      if (turn && fitsBeside(mine)) goOnBeside(mine);
      else freeAside();
    } else if (mine === turn && mine.now) beneath(() => takeLate([line], mine));
    else if (aside.includes(mine) || coming.includes(mine) || mine === turn) {
      mine.lines?.push(line);
      takeSaid(line, mine, task === 'repair');
    }
  }, (text) => {
    if (gone()) return;
    trace('line', { line: text, result: 'error', error: 'not readable as JSON' }, mine.event);
    const error = `this line was not valid JSON and was skipped, send it again: ${text.slice(0, 600)}`;
    mine.errors.push(error);
    if (coming.includes(mine)) mine.misread.push(error);
  });
  try {
    const full = await claude.ask({
      prompt, images: blobs, effort, model, signal: mine.stop.signal,
      onModel(which) {
        answeredBy = which ?? model;
        if (serverGone) unblock(); // it is back
      },
      onText(t) {
        first ??= performance.now() - began;
        mine.spoke ||= Boolean(t);
        lineIn.push(t);
      },
    });
    trace('reply', { ms: Math.round(performance.now() - began), first_ms: Math.round(first ?? 0), model: answeredBy, text: full }, mine.event);
    if (!gone()) lineIn.push(full, true);
  } finally {
    mine.sentAt = null;
    if (task !== 'quick' && !coming.includes(mine)) inPlace(mine, () => settleJoints(mine)); // also what came before it broke off
  }
}

function newStandIn() {
  const used = [s.part, ...past, ...future].flatMap((p) => p.features.map((f) => f.id));
  let id;
  do id = `new_${++standIns}`; while (used.some((other) => isStandIn(id, other)));
  return { id, before: null, begun: false, sent: new Set(), sizes: new Set(), joints: new Set(), older: [], of: [], after: null }; // `joints`: those it gave to pieces that had none. `older`: the others that the same request replaces. `of`: the sentences it is for. `after`: those that the first of them finishes, when their answer had begun
}

const standInsOf = (stand) => (stand ? [stand, ...stand.older] : []);

// Returns the ids of the steps and joints taken out.
const takeOutStandIns = (stand, sent = new Set(), part = s.part) => standInsOf(stand).flatMap(({ id, sizes, joints }) => {
  const loose = [...joints].filter((joint) => part.joints?.some((j) => j.id === joint));
  loose.forEach((joint) => applyLine(part, { remove: joint }));
  return [...loose, ...dropStandIns(part, id, sent, sizes)];
});

// With the undo step it made, and what a full answer that failed had put into that.
function takeBackStandIn(stand) {
  beneath(() => {
    if (past.at(-1) === stand.before) s.part = past.pop();
    else takeOutStandIns(stand);
  });
}

// Goes out beside the words of `mine`, so that something shows while those are worked out. It is not
// the turn, so nothing waits for it, and what it changes belongs to the undo step of the words.
async function askQuick(mine, { stand, said, part, talk } = mine) {
  stand.of = said;
  if (finishing) return; // whoever pressed Stop waits for the full answers
  const quick = {
    words: mine, // the request it belongs to
    task: 'quick', stop: new AbortController(), stand, said, part, touched: new Set(), errors: [], sent: new Map(),
    expected: clone(part), // `part` with its own lines in it, which are no change that someone made meanwhile
    sized: new Set(), slid: new Set(), turned: new Set(), limited: new Set(), flipped: new Set(), removed: new Set(), typed: new Map(), fixed: new Set(), emptied: new Set(),
    get before() { return this.words.before; },
    set before(was) {
      this.words.before = was;
      if (this.words.stand) this.words.stand.before = was; // words that still wait have no stand-in of their own request yet
    },
    get notes() { return this.words.notes; },
    set notes(were) { this.words.notes = were; },
  };
  quicks.push(quick);
  mine.quicks?.push(quick);
  try {
    await send({ task: 'quick', effort: 'low', mine: quick, part, talk, causes: said.map((t) => t.event).filter(Boolean) });
  } catch (e) {
    // The words themselves are still being answered, so nobody has to know.
    if (going(quick)) trace('error', { where: 'Quick stand-in', text: `${e.code ?? ''} ${e.message ?? ''}`.trim() }, quick.event);
  } finally {
    quicks = quicks.filter((other) => other !== quick);
  }
}

// Words that failed are asked again as they were, apart from those said since.
const questionsFor = (waiting) => [...Map.groupBy(waiting, (t) => tried.get(t))].flatMap(([failed, said]) => (failed ? [said] : questionsFrom(said, s.ask.text)));

// Asks a quick question for each group of sentences in `waiting`, side by side, and adds the stand-in of each to `stands`.
// `covered` are the words that have an answer on its way. Returns the words that are asked about: only "okay" makes no question.
function askEach(mine, waiting, covered, stands) {
  const asked = [];
  for (const said of questionsFor(waiting)) {
    const stand = newStandIn();
    stands.push(stand);
    askQuick(mine, { stand, said, part: clone(s.part), talk: talkAbout(said, [...covered, ...asked]) });
    asked.push(...said);
  }
  return asked;
}

// Those of this stand-in and the others with it, or all of them.
function endQuick(stand = null) {
  const ended = quicks.filter((quick) => !stand || standInsOf(stand).includes(quick.stand));
  quicks = quicks.filter((quick) => !ended.includes(quick));
  ended.forEach((quick) => quick.stop.abort());
}

// The conversation for a quick question about `said`. The words in `covered` have an answer on its way, so they are not new to it.
const talkAbout = (said, covered) => s.talk.filter((t) => !t.fresh || said.includes(t) || covered.includes(t)).map((t) => (t.fresh && covered.includes(t) ? { ...t, fresh: false } : t));

// Words that have to wait for the answer in flight get their stand-ins now, each time some are due.
// A first sketch is quick enough by itself.
function askAhead() {
  if (!turn || !building || blocked || turn.task === 'rough' || !s.part.features.length) return;
  const covered = [...turn.said, ...(standing?.said ?? []), ...(ahead?.said ?? []), ...coming.flatMap(({ said }) => said)]; // words that kept their stand-in when they failed are tried again when no other request is running
  const fresh = s.talk.filter((t) => isWaiting(t) && !covered.includes(t));
  const failed = fresh.findIndex((t) => tried.has(t)); // those are asked again as they were
  const { joined, after } = joinNewest(failed < 0 ? fresh : fresh.slice(0, failed), covered);
  covered.push(...joined);
  const waiting = fresh.filter((t) => !joined.includes(t));
  if (questionsFor(waiting).length) { // a remark goes with the next sentence, or with the full question
    // `lines` is what its quick answers have put in, and `from` and `to` are the part without and with that.
    ahead ??= { said: [], stands: [], quicks: [], lines: [], before: null, notes: null, from: null, to: null };
    const at = ahead.stands.length;
    ahead.said.push(...askEach(ahead, waiting, covered, ahead.stands));
    if (after) ahead.stands[at].after = after;
  }
  askComing();
}

// Whether sentences can have a full request each, side by side. Not while a whole model is on its way that takes the place
// of the sketch they are about.
const sideBySide = () => building && !blocked && !(owed && aside.length) && s.part.features.length > 0;

// The sentences of `waiting` that go in the next request. Words that failed go first and by themselves, also as the one try while
// Claude cannot be asked. Otherwise it is the first question, with all that shares a stand-in with it. Only remarks go together.
function firstQuestion(waiting) {
  if (!building || (owed && aside.length) || !s.part.features.length) return waiting;
  const failed = tried.get(waiting.find((t) => tried.has(t)));
  if (failed) return waiting.filter((t) => tried.get(t) === failed);
  const [first] = sideBySide() ? questionsFrom(waiting, s.ask.text) : [];
  if (!first) return waiting;
  const shared = [...(ahead?.stands ?? []).map((stand) => stand.of), standing?.said ?? []].filter((of) => of.some((t) => first.includes(t))).flat();
  return waiting.filter((t) => first.includes(t) || shared.includes(t));
}

// The newest full request may be about half a sentence, with the other half in `waiting`. Until its answer has begun it is
// stopped, and askComing() sends one for both in its place. Returns the words that `joined` it, or else those that the first
// of `waiting` goes on `after`.
function joinNewest(waiting, covered) {
  const newest = coming.at(-1);
  const last = ahead?.stands.at(-1);
  if (!newest || (last && !coming.some((mine) => mine.stand === last))) return { joined: [] }; // another sentence came between
  const { stand, said } = newest;
  const [group = []] = questionsFrom([...said, ...waiting], s.ask.text);
  const joined = group.slice(said.length);
  if (!questionsFrom(joined, s.ask.text).length) return { joined: [] }; // a remark is no reason to ask anew
  if (newest.over || said.some((t) => tried.has(t)) || newest.held.length || newest.lines.length) return { joined: [], after: said };
  trace('overtaken', { task: newest.task, by: 'the rest of the sentence' }, newest.event);
  coming.pop();
  newest.stop.abort();
  endQuick(stand);
  stand.of = group;
  ahead.said.push(...joined);
  // What it has put in stays until the full answer, which replaces it. A new one would not know that from its own.
  const shows = ahead.lines.some(({ quick }) => quick.stand === stand) || ahead.quicks.some((quick) => quick.stand === stand && quick.touched.size);
  if (!shows) askQuick(ahead, { stand, said: group, part: clone(s.part), talk: talkAbout(group, covered.filter((t) => !group.includes(t))) });
  return { joined };
}

// Sends the full request of each group in `ahead` too, as far as there is room. Not beside anything but words, as that
// may still change what they are about, nor beside a repair, which may be half applied.
function askComing() {
  if (!ahead || turn?.task !== 'words' || turn.ended || !sideBySide()) return;
  for (const stand of ahead.stands) {
    if (1 + coming.filter((mine) => !mine.over).length >= MOST_AT_ONCE) return;
    if (!coming.some((mine) => mine.stand === stand)) ask('talk', false, false, stand);
  }
}
// Whether it still needs an answer. One that was given up after Stop does not, until the recording is saved.
const isWaiting = (t) => Boolean(t.fresh) && !(finishing && givenUp.has(t));
const onItsWay = (t) => [turn, ...coming].some((mine) => mine?.said.includes(t));
// Whether all of its answer is in the model already, on top of the one in flight: see landWords().
const isIn = (t) => coming.some((mine) => mine.landed && mine.over && !mine.held.length && mine.said.includes(t));

// The turn is over. The next sentence takes its place in the same step. What its answer has said so far is in already, or goes in now.
function endTurn() {
  const landed = turn?.onTop ?? [];
  if (turn?.ended && turn.said.length && turn.before) answerOf.set(turn.before, turn);
  turn = coming.shift() ?? null;
  if (!turn) {
    sortUndo();
    return busy(false);
  }
  const mine = turn;
  mine.onTop = landed.filter((other) => other !== mine);
  mine.joined ||= mine.onTop.length > 0;
  if (!blocked) failedTask = null; // Stop waits for this one, also after one that failed
  if (mine.stand) takeAhead(mine);
  busy(true);
  for (const line of mine.held.splice(0)) {
    beginFull(line, mine);
    mine.lines.push(line);
    takeSaid(line, mine);
  }
  mine.free?.();
  askComing();
}

// One that failed is tried again after later sentences are in, and its undo step lies above theirs. Once all is answered
// each goes to its place, so that Undo takes back the sentence said last first. The model itself stays as it is.
function sortUndo() {
  const steps = past.map((part) => ({ part, sentence: answerOf.get(part)?.sentence }));
  const sorted = sortSteps(steps, s.part, (part, at, above) => {
    const mine = answerOf.get(past[at]);
    const since = orderOf(noted.filter(({ sentence }) => !above.includes(sentence)));
    const sent = new Map();
    for (const given of mine.heldBack) { // it gave way to a sentence that is above it now
      const { goesIn, replaces } = judgeSaid(given, mine, false, part, since);
      const line = goesIn && asTheyLeftIt(given, { ...mine, ...leftAt(at, mine) }, part);
      if (!line) continue;
      part = withRoom(part, line, replaces);
      applySent(part, clone(line), sent);
    }
    settleSent(part, sent, leftAt(at, mine).turned);
    return part;
  });
  if (!sorted) return;
  const made = new Map(sorted.map(({ from, part }) => [past[from], clone(part)]));
  past = sorted.map(({ from }) => past[from]);
  rewriteSteps(past, (part) => made.get(part));
}

// The words are asked anew, so what has landed of their answers is taken out, unless it `stays` as no one asks again.
function dropComing(stays = false) {
  const dropped = coming;
  coming = [];
  const landed = dropped.filter((mine) => mine.landed);
  if (turn) turn.onTop = turn.onTop.filter((mine) => !landed.includes(mine));
  if (landed.length && !stays) beneathAhead(() => landed.reverse().forEach(takeOutLanded));
  for (const mine of dropped) {
    mine.stop.abort();
    mine.free?.();
  }
}

function takeOutLanded({ before, alone, said }) {
  if (past.includes(before)) { // otherwise beneathLanded() has it off
    const bare = withoutChange(s.part, alone.from, alone.to);
    if (!bare) return said.forEach((t) => delete t.fresh); // they changed it by hand, so it stays and is not asked again
    s.part = bare;
    forgetStep(before, alone.from, alone.to);
  }
  forgetOrder(said);
  said.forEach((t) => delete t.changed);
}

// What has come of the answer to a later sentence goes into the model at once, as an undo step of its own. The one in flight stays
// the turn: see beneathLanded(). The stand-in gives way to it line by line, and what is left of that goes once the answer has `ended`, or
// at the first change when it can't be told apart. An answer that refuses waits from there on, as it would end the others with it.
function landWords(mine, ended = false) {
  const { stand } = mine;
  const apart = Boolean(withoutAhead());
  if (mine.held.some((line) => line.stop)) return;
  if (stand && !apart && ahead.before && stand.joints.size) return; // they may have turned that joint, which giveWay() keeps
  noteLanded(mine);
  mine.beside = true;
  inOneBuild(() => inPlace(mine, () => {
    if (stand && (ended || (!apart && mine.held.some(beginsFull)))) {
      endQuick(stand);
      mine.stand = null;
      leaveAhead([stand], apart);
      takeOutStandIns(stand, stand.sent).forEach((id) => good.delete(id));
      rebuild();
    }
    const was = clone(s.part);
    for (const line of mine.held.splice(0)) {
      beginFull(line, mine);
      if (mine.stand) ahead.lines = ahead.lines.filter((own) => own.quick.stand !== stand || !sameThing(own.line, line));
      mine.lines.push(line);
      takeSaid(line, mine);
    }
    if (ended) settleJoints(mine);
    noteOwn(mine, was);
    if (turn.onTop.includes(mine) || !(ended || mine.lines.some(beginsFull))) return; // one that only said something has no place yet
    turn.onTop.splice(placeOnTop(mine), 0, mine);
    turn.joined = mine.joined = true;
  }));
  mine.beside = false;
  if (ended && mine.before) auto.changed = true;
  draw();
  save();
}

const sameThing = (a, b) => ['param', 'feature', 'joint'].some((kind) => a[kind] && b[kind] && (kind === 'param' ? a.param === b.param : a[kind].id === b[kind].id || (kind === 'joint' && a.joint.group === b.joint.group)));

// The answer to a later sentence broke off: what it had put in goes at once, as its words are tried again. Its stand-in stays until its turn.
function takeOutHalf(mine) {
  if (!mine.landed) return;
  const { stand, own } = mine;
  mine.landed = false;
  mine.beside = true;
  inOneBuild(() => inPlace(mine, () => {
    Object.assign(mine, { stand: null, from: own?.from ?? null, to: own?.to ?? null });
    const out = takeOutAnswer(mine);
    mine.stand = stand;
    if (!out) return; // they changed it by hand since
    turn.onTop = turn.onTop.filter((other) => other !== mine);
    mine.lines = [];
    if (stand) {
      stand.begun = false;
      stand.sent.clear();
    }
    rebuild();
  }));
  mine.beside = false;
  draw();
  save();
}

// One in `coming` has ended or failed, which makes room for another. It goes on once those before it are done.
async function untilTurn(mine) {
  mine.over = true;
  askComing();
  while (coming.includes(mine)) await new Promise((free) => (mine.free = free));
}
const isAhead = (quick) => Boolean(ahead?.quicks.includes(quick));

// The full request `mine` for those words starts, so the stand-ins of its sentences are its own from here on. The rest stays ahead.
// `left` is that of words before them that failed and go along: one undo step for all.
function takeAhead(mine, left) {
  const own = ahead.stands.filter((stand) => stand === mine.stand || stand.of.some((t) => mine.said.includes(t)));
  if (own.length < ahead.stands.length || mine.onTop.length || mine.before) { // what has landed goes on top of its stand-in
    const apart = Boolean(withoutAhead());
    return beneath(() => {
      if (own.length) takeSome(mine, own, apart);
      takeLeft(mine, left);
    });
  }
  const { stands: [stand, ...others], quicks: asked, lines, before, from, to } = ahead;
  handQuicks(asked, lines, mine);
  ahead = null;
  stand.older.push(...others);
  stand.before = before ?? stand.before;
  mine.stand = stand;
  if (before && past.at(-1) === before) mine.before = before;
  if (from) mine.own = { from, to, step: before };
  takeLeft(mine, left);
}

function takeLeft(mine, left) {
  if (!left) return;
  mine.own = null; // that is without what the words before them put in
  const { stand } = mine;
  if (stand) stand.older.push(...standInsOf(left));
  else mine.stand = left;
  if (past.at(mine.before ? -2 : -1) !== left.before) return;
  if (mine.before) past.pop();
  mine.before = mine.stand.before = left.before;
}

function handQuicks(asked, lines, mine) {
  mine.quickLines.push(...lines.filter(({ line }) => !line.joint));
  for (const quick of asked) {
    quick.words = mine;
    quick.touched.forEach((id) => mine.touched.add(id));
  }
}

// Called by beneath(), which puts what is left in `ahead` on top again. `apart`: whether it has taken all of that off.
function takeSome(mine, stands, apart) {
  const [stand, ...others] = stands;
  const { before } = ahead;
  const own = leaveAhead(stands, apart);
  handQuicks(own.quicks, own.lines, mine);
  mine.stand = stand;
  stand.older.push(...others);
  const half = mine.before; // the undo step of what is in of its answer already, which its stand-in joins
  if (half) {
    stand.before = half;
    if (!apart || past.at(-1) !== half) return;
    putOnTop(own);
    if (!own.before) return;
    past.pop();
    mine.own = { ...mine.own, to: own.to };
    return;
  }
  if (apart) {
    putOnTop(own);
    mine.before = stand.before = own.before;
    if (own.from) mine.own = { from: own.from, to: own.to, step: own.before };
    return;
  }
  // They changed the part by hand since, so the stand-ins can't be told apart: the step there is, if any, goes to this request.
  stand.before = before ?? stand.before;
  if (before && past.at(-1) === before) mine.before = before;
}

// Takes these stand-ins out of `ahead`, but not out of the model, and returns their quick answers with the lines of those.
function leaveAhead(stands, apart) {
  const { before } = ahead;
  const isOwn = (quick) => stands.includes(quick.stand);
  const own = { quicks: ahead.quicks.filter(isOwn), lines: ahead.lines.filter(({ quick }) => isOwn(quick)), before: null };
  ahead.stands = ahead.stands.filter((other) => !stands.includes(other));
  ahead.said = ahead.said.filter((t) => !stands.some(({ of }) => of.includes(t)));
  ahead.quicks = ahead.quicks.filter((quick) => !isOwn(quick));
  ahead.lines = ahead.lines.filter(({ quick }) => !isOwn(quick));
  if (!apart) {
    if (before) for (const other of ahead.stands) other.before = clone(before); // in the model, but with no undo step of its own
    Object.assign(ahead, { lines: [], before: null, notes: null, from: null, to: null });
  }
  if (!ahead.stands.length) ahead = null;
  return own;
}

function dropAhead() {
  if (!ahead) return;
  const { stands } = ahead;
  ahead = null;
  for (const stand of stands) {
    endQuick(stand);
    takeOutStandIns(stand);
  }
}

// The part without what the quick answers for the words that wait have put in, or null when nothing of that is on top.
const withoutAhead = () => (ahead?.before && past.at(-1) === ahead.before && ahead.from ? withoutChange(s.part, ahead.from, ahead.to) : null);

// The report on the part without that, as a stand-in is no fault of the answer that is still being worked in. Null when it cannot be built.
async function ownReport() {
  const bare = withoutAhead();
  return bare ? engine.problemsOf(bare).then((problems) => ({ ...report, problems }), () => null) : report;
}

// Makes a change of an earlier answer as if the words that wait had no stand-in yet, and puts that on top again.
// So each keeps an undo step of its own, and neither undoes the other. Not once they changed the part by hand since.
// The same for answers that went in beside the one in flight, to a look or to later words: its lines were written without knowing of them.
// Once they changed the part by hand above those, the change is made right away: see stepsAbove().
const beneath = (change) => beneathAhead(() => beneathLanded(change));
function beneathAhead(change) {
  const early = ahead;
  const bare = withoutAhead();
  if (!bare) return change();
  past.pop();
  return changeBare(bare, change, () => ahead === early && putOnTop(early));
}

function changeBare(bare, change, putBack) {
  const outer = builds;
  s.part = bare;
  builds = [];
  try {
    return change();
  } finally {
    const asked = builds;
    builds = outer;
    putBack();
    if (asked.length) rebuild(asked.flat());
    draw();
  }
}

// `first` is the first of them to be put on top again.
function beneathLanded(change, first = 0) {
  const under = turn;
  const landed = under?.onTop.slice(first) ?? [];
  const steps = landed.map((mine) => mine.before).filter(Boolean);
  if (!landed.length || under.bare || steps.some((before, i) => past.at(i - steps.length) !== before)) return change();
  const bare = landed.reduceRight((part, { alone }) => part && withoutChange(part, alone.from, alone.to), s.part);
  if (!bare) return change();
  past.splice(past.length - steps.length);
  forgetOrder(landed.flatMap((mine) => mine.said)); // each is judged anew on its way back
  under.bare = true;
  return changeBare(bare, change, () => {
    under.bare = false;
    if ((turn === under || under.putOff) && !under.stopped) landed.filter((mine) => under.onTop.includes(mine)).forEach(putLanded);
  });
}

// Where one that lands goes in `turn.onTop`: words beneath those said after them, and a look on top, as it may know of all that is there.
function placeOnTop(mine) {
  const at = mine.task === 'words' ? turn.onTop.findIndex((other) => other.task === 'words' && other.sentence > mine.sentence) : -1;
  return at < 0 ? turn.onTop.length : at;
}

// Makes a change of an answer that goes in beside the turn, under what has landed on top of it. For one that has changed nothing yet, see placeOnTop().
const inPlace = (mine, change) => (mine.beside && turn ? beneathAhead(() => beneathLanded(change, firstAbove(mine))) : beneath(change));
const firstAbove = (mine) => (turn.onTop.indexOf(mine) + 1) || placeOnTop(mine);

// Where the undo steps begin that belong above that of `mine`, or -1. There are none while beneath() has the later changes off, only
// when it can't, as with a change by hand on top of them.
function placeAbove(mine) {
  if (mine.before) {
    const at = past.indexOf(mine.before) + 1;
    return at && at < past.length ? at : -1;
  }
  const owner = mine.words ?? mine;
  if (!turn || isAhead(mine) || !(owner === turn || owner.beside)) return -1;
  const places = turn.onTop.slice(owner === turn ? 0 : firstAbove(owner)).map(({ before }) => past.indexOf(before)).filter((at) => at >= 0);
  return places.length ? Math.min(...places) : -1;
}

function stepsAbove(mine) {
  const at = placeAbove(mine);
  return at < 0 ? [] : past.slice(at);
}

// The undo step of an answer goes below those of later sentences.
function beginStep(mine, before) {
  const at = placeAbove(mine);
  if (at < 0) remember((mine.before = before));
  else remember((mine.before = clone(past[at])), at);
}

// Puts what has come in of an answer beside the turn on top again, judged anew: what the turn has changed since wins,
// and what had to give way to something that is gone by now comes in after all. Of two sentences the later one wins. No undo point while nothing of it shows.
function putLanded(mine) {
  const was = s.part;
  mine.alone = null;
  const words = mine.task === 'words';
  if (words) mine.errors = [...mine.misread]; // what a line lacked may have come with the earlier answer
  const { wanted, overtaken } = words ? { wanted: mine.lines } : sortLate(mine.late, mine.part, asItStands(mine));
  if (overtaken) notCompared(mine);
  s.part = clone(was);
  const sent = new Map();
  const waiting = words || mine.ended ? [] : unusedSizes(wanted, was); // words put a size in as it comes
  for (const given of wanted) {
    if (mine.sealed.has(given) || (waiting.includes(given) && !mine.done.has(given)) || !CHANGES.some((kind) => given[kind] !== undefined)) continue;
    const judged = words && judgeSaid(given, mine);
    if (judged) noteHeld(mine, given, judged.goesIn);
    if (judged && !judged.goesIn) continue;
    mine.done.add(given);
    const line = asTheyLeftIt(words ? given : withOwnLabel(given, s.part), mine);
    if (!line) continue;
    const old = s.part.params[line.param];
    if (judged) makeRoom(line, judged.replaces);
    const res = applySent(s.part, clone(line), sent);
    if (judged && res.kind === 'error') mine.errors.push(res.text);
    if (judged) noteSaid(mine, res, judged.changes);
    if (!res.changed) continue;
    if (['feature', 'joint', 'tie'].includes(res.kind)) mine.touched.add(res.id);
    if (res.kind === 'param' && old) scaleGuesses(s.part, res.name, old, scaleSide(), mine.sized, new Set([...mine.touched, ...mine.slid]));
  }
  settleSent(s.part, sent, mine.turned);
  takePose();
  mine.before = JSON.stringify({ ...s.part, notes: was.notes }) === JSON.stringify(was) ? null : was;
  if (mine.before) past.push(was);
  mine.alone = { from: clone(was), to: clone(s.part) };
  mine.own = { from: mine.known ? changedByOthers(was, mine.known.from, mine.known.to) : clone(was), to: clone(s.part), step: mine.known ? mine.own?.step : mine.before };
  if (mine.from) Object.assign(mine, { from: mine.known ? withoutChange(was, mine.known.from, mine.known.to) : clone(was), to: clone(s.part) }); // for judge()
}

// Where that cannot be done, as they changed the part by hand since or it is a repair, what the answer changes goes into the undo steps
// after its own as well, or undoing one of those would take it back too. For a `line` to words see saidIntoSteps().
function intoLaterSteps(mine, was, line) {
  if (!mine.joined || (mine.task === 'words' && !mine.ended)) return;
  rewriteSteps(stepsAbove(mine), (part) => withLater(part, was, s.part, line, mine.ended));
}

// In place, as others hold on to them.
function rewriteSteps(steps, change) {
  if (!steps.length) return;
  const made = steps.map(change);
  for (const [i, part] of steps.entries()) {
    if (made[i] === part) continue;
    for (const key of Object.keys(part)) delete part[key];
    Object.assign(part, made[i]);
  }
  stored = [];
}

// The same for a line to words. Each of those steps gets what is left of the line there: a later sentence or a change by hand
// holds it back only in the steps after that, so a line may go into some of them and not into the part. Returns whether it went into any.
function saidIntoSteps(given, mine) {
  if (!(mine.joined || mine.beside) || !CHANGES.some((kind) => given[kind] !== undefined)) return false;
  const at = placeAbove(mine);
  if (at < 0) return false;
  const steps = past.slice(at);
  const made = new Map(steps.map((part, i) => [part, withSaid(part, at + i, given, mine)]));
  if (steps.every((part) => JSON.stringify(made.get(part)) === JSON.stringify(part))) return false;
  if (!mine.before) {
    beginStep(mine);
    mine.said.forEach((t) => (t.changed = true));
  }
  rewriteSteps(steps, (part) => made.get(part));
  return true;
}

function withSaid(part, at, given, mine) {
  const above = turn.onTop.filter(({ before }) => past.indexOf(before) >= at).map(({ sentence }) => sentence);
  const { goesIn, replaces } = judgeSaid(given, mine, false, part, orderOf(noted.filter(({ sentence }) => !above.includes(sentence))));
  const line = goesIn && asTheyLeftIt(given, { ...mine, ...leftAt(at, mine) }, part);
  if (!line) return part;
  const now = withRoom(clone(part), line, replaces);
  for (const name of paramsUsed(line.feature ?? line.joint ?? line.tie ?? {}, s.part)) { // withLater() left it out until something used it
    if (!Object.hasOwn(now.params, name)) applyLine(now, clone(mine.lines.findLast(({ param }) => param === name) ?? { param: name, ...s.part.params[name] }));
  }
  const old = now.params[line.param];
  const res = applySent(now, clone(line), sentTo(part, mine));
  if (res.kind === 'param' && res.changed && old) scaleGuesses(now, res.name, old, scaleSide(), mine.sized, new Set([...mine.touched, ...mine.slid]));
  return withLater(part, part, now, line);
}

// The joints that the lines of an answer have set in an undo step, until settleSteps().
function sentTo(part, mine) {
  if (!mine.sentAbove.has(part)) mine.sentAbove.set(part, new Map());
  return mine.sentAbove.get(part);
}

function settleSteps(mine) {
  const at = placeAbove(mine);
  if (at < 0) return;
  for (const [i, part] of past.slice(at).entries()) if (mine.sentAbove?.get(part)?.size) settleSent(part, mine.sentAbove.get(part), leftAt(at + i, mine).turned);
  mine.sentAbove = new Map();
  stored = [];
}

function putOnTop(early) {
  if (!early.lines.length) return void Object.assign(early, { before: null, notes: null, from: null, to: null });
  early.before = s.part;
  past.push(s.part);
  s.part = clone(s.part);
  const known = new Map(early.quicks.map((quick) => [quick, clone(quick.part)]));
  const sent = new Map();
  for (const { line, quick } of early.lines) {
    if (line.joint) {
      const { joint } = line;
      const own = s.part.joints?.find((j) => j.id === joint.id) ?? s.part.joints?.find((j) => j.group === joint.group); // the earlier answer may have made its own
      const theirs = own ? reachLine({ joint: { ...joint, id: own.id } }, s.part) : joint.axis && firstJointLine(line, s.part, joint.id); // the later words decide on this too
      if (theirs) applySent(s.part, theirs, sent);
      continue;
    }
    const old = s.part.params[line.param];
    const resized = old && quick.part.params[line.param]; // the later words decide on a size
    if (!resized && !stillWanted([line], known.get(quick), s.part).length) continue;
    applyLine(known.get(quick), clone(line));
    const res = applyLine(s.part, clone(line));
    if (res.kind === 'param' && res.changed && old) scaleGuesses(s.part, res.name, old, scaleSide(), quick.sized, quick.touched);
  }
  if (sent.size) settleSent(s.part, sent);
  early.from = clone(early.before);
  early.to = clone(s.part);
}

// How far a joint goes or stands open, but nothing else of it. What they set by hand since the words were sent stays.
function takeReach(line, quick) {
  const kept = asTheyLeftIt(line, quick);
  const reach = kept && reachLine(kept, s.part);
  if (!reach) return;
  const { min, max, now } = kept.joint;
  const { id, group } = reach.joint;
  if (isAhead(quick)) ahead.lines.push({ line: { joint: { id, group, min, max, now } }, quick });
  take(reach, quick);
  if (!isAhead(quick)) return beneath(() => settleJoints(quick));
  const was = clone(s.part);
  settleJoints(quick);
  noteChange(ahead, was);
}

// A joint for a piece that has none, until the full answer sends its own: see giveWay().
function takeFirstJoint(line, quick) {
  const { stand } = quick;
  const first = firstJointLine(line, s.part, `${stand.id}_${line.joint.group}`.slice(0, 40));
  if (!first || !asTheyLeftIt(first, quick)) return;
  stand.joints.add(first.joint.id);
  if (isAhead(quick)) ahead.lines.push({ line: { joint: { ...first.joint, now: undefined } }, quick });
  take(first, quick);
}

// The full answer sends a joint for a piece that has one of a quick answer. That one takes over its id, so that the new one
// replaces it and what they set by hand stays. Returns whether the id changed.
function giveWay({ joint }, mine) {
  if (mine.beside && mine.task === 'words') return false; // the stand-in of an earlier sentence is still needed there: see judgeSaid()
  const own = joint && s.part.joints?.find((j) => j.group === joint.group);
  const stand = own && [...standInsOf(turn?.stand), ...(ahead?.stands ?? []), ...standInsOf(mine.stand)].find(({ joints }) => joints.has(own.id));
  if (!stand) return false;
  const others = s.part.joints.filter((j) => j !== own);
  if (applyLine({ ...clone(s.part), joints: clone(others) }, { joint }).kind !== 'joint') return false; // it stays until a line that makes sense
  stand.joints.delete(own.id);
  if (own.id === joint.id) return false;
  for (const r of new Set([...inFlight(), mine])) for (const ids of [r.turned, r.limited, r.flipped]) if (ids?.has(own.id)) ids.add(joint.id);
  if (others.some((j) => j.id === joint.id)) s.part.joints = others;
  else own.id = joint.id;
  return true;
}

// Only sizes, stand-ins, steps and joints that were there, and a joint for a piece without one: what it says is left to the full answer.
function takeQuick(line, quick) {
  if (line.joint) return s.part.joints?.some((j) => j.id === line.joint.id) ? takeReach(line, quick) : takeFirstJoint(line, quick);
  const { stand, part, expected } = quick;
  const id = line.feature?.id;
  const size = typeof line.param === 'string';
  if (!size && !isStandIn(stand.id, id) && !part.features.some((f) => f.id === id)) return;
  if (!stillWanted([line], expected, s.part).length) return;
  if (size && !Object.hasOwn(part.params, line.param)) stand.sizes.add(line.param);
  applyLine(expected, clone(line));
  // Those for later words run beside this one, and they decide on a size that was there already.
  for (const later of size ? quicks.slice(quicks.indexOf(quick) + 1) : []) {
    if (Object.hasOwn(later.part.params, line.param)) applyLine(later.expected, clone(line));
  }
  (isAhead(quick) ? ahead.lines : quick.words.quickLines).push({ line, quick });
  take(line, quick);
}

const CHANGES = ['param', 'feature', 'joint', 'tie', 'motion', 'remove', 'note', 'rename'];

const beginsFull = (line) => ['param', 'feature', 'joint', 'tie', 'motion', 'remove', 'stop'].some((kind) => line[kind] !== undefined);

// From the first line of the full answer that changes the model, the quick one is over.
function beginFull(line, mine) {
  const { stand } = mine;
  if (!stand || !beginsFull(line)) return;
  stand.begun = true;
  if (line.feature) stand.sent.add(line.feature.id);
  endQuick(stand);
}

// The full answer is all in, so what it left of the stand-in goes.
function settleStandIn(mine) {
  const { stand } = mine;
  if (!stand) return;
  endQuick(stand);
  mine.stand = null;
  if (mine.stopped) return;
  const gone = takeOutStandIns(stand, stand.sent);
  gone.forEach((id) => good.delete(id));
  if (gone.length) rebuild();
  if (mine.joined) {
    for (const part of stepsAbove(mine)) takeOutStandIns(stand, stand.sent, part);
    stored = [];
  }
  const { before } = stand;
  const at = before ? past.indexOf(before) : -1;
  if (at >= 0 && JSON.stringify({ ...(past[at + 1] ?? s.part), notes: before.notes }) === JSON.stringify(before)) {
    past.splice(at, 1); // nothing is left to undo
    mine.before = null;
    mine.said.forEach((t) => delete t.changed);
  } else if (before) auto.changed = true;
  if (gone.length || before) draw();
}

// Words that failed with others after them leave nothing in the model, so that the next try is an undo step of its own.
function takeOutFailed(mine) {
  beneath(() => {
    if ((!mine.stand || mine.stand.begun) && takeOutAnswer(mine)) rebuild();
    settleStandIn(mine);
  });
}

// Words are acted on at once, with just the picture each sentence ended on.
// Working in everything the pictures show takes far longer, so that is asked
// for apart from them. A look that starts `beside` them leaves everything about the words alone.
// With `next`, the stand-in of a sentence in `ahead`, it is for that sentence, and goes out while others are being answered.
async function ask(task, unprompted = false, beside = false, next = null) {
  if (task === 'check' && !unprompted && building && (turn || aside.length || judging || crew.length)) {
    checkWanted = true;
    drawUndo();
    return say(`I will ${s.invented ? 'check' : 'compare'} it after this.`);
  }
  if (!beside && !next) {
    clearTimeout(timer);
    stopAgain(); // words that wait for their next try go now
  }
  if (building && !claude) await connecting;
  if (building && !claude) notSaved();
  if (building && !claude) return problem('Claude is not available here, so nothing can be modelled from talk. Open this page from claude.ai while signed in.');
  if (!beside && !next && turn && (blocked || !(task === 'talk' && overtake()) || turn)) { // whatever was said meanwhile goes in the next one. Overtaken, the turn may go to a sentence that was sent already
    if (task === 'talk') askAhead();
    return;
  }
  if (building && blocked && Date.now() < nextTry && !(serverGone && task === 'talk')) return tryLater(task);
  const ended = !beside && task === 'talk' && s.talk.some(isWaiting) && aside.find((mine) => mine.free);
  if (ended) { // it goes into the model first, or it would wait through one sentence after another. Then it asks for these words itself
    ended.wordsNext = true;
    return ended.free();
  }
  if (!unprompted) auto.idle = 0;
  if (task !== 'talk') dropAside(task === 'look' && !owed ? aside.filter((mine) => !isCheck(mine)) : aside);
  passJudge();
  leaveExample();
  if (!beside) {
    if (!next) problem('');
    waitingSince = 0;
  }
  const { steps, changed, mend } = auto;
  const together = task === 'check' && unprompted && Boolean(bestSides());
  const early = together || (task === 'check' && unprompted && steps >= MANY_STEPS);
  if (task === 'check') {
    checkWanted = false;
    Object.assign(auto, { checked: true, steps: 0, changed: false, sideFirst: true, mend: false });
  }
  failedTask = null;
  const wanted = task;
  const waiting = unprompted ? [] : s.talk.filter(isWaiting);
  const said = next ? next.of : task === 'talk' ? firstQuestion(waiting) : waiting;
  if (!next && standing && said.length < waiting.length && !standing.said.some((t) => said.includes(t))) { // its words get another with their own question
    const stand = standing;
    standing = null;
    endQuick(stand);
    takeBackStandIn(stand);
    forgetOrder(stand.said);
    rebuild();
  }
  for (const t of said) if (!numbers.has(t)) numbers.set(t, ++lastNumber);
  const unfinished = next?.after ?? loose.filter((t) => said[0]?.at - t.at <= JOIN); // only speech has a time, so nothing typed is joined
  const blank = !s.part.features.length;
  if (blank) s.invented = !camera.stream && !camera.views.length && mode !== 'photo';
  if (task === 'talk' && !said.length) task = 'look';
  if (task === 'look' && owed) task = 'fill';
  if (building && blank && (task === 'talk' || (task === 'look' && !auto.begun))) task = 'rough';
  if (building && task === 'talk') task = 'words';
  if (task === 'look' || task === 'fill') auto.sideFirst = false;
  if (task === 'fill' && !auto.pieces && byPiece()) claude?.ahead?.(TOGETHER + 1); // and one for words
  const quick = task === 'rough' || task === 'words';
  settleTurn();
  const mine = {
    task, unprompted, asked: !unprompted && wanted !== 'talk', // what follows their words by itself, with pictures left over, they did not ask for
    askedAt: Date.now(), stop: new AbortController(), before: null, notes: null, touched: new Set(), sized: new Set(), slid: new Set(), errors: [], ask: null, said, sentence: Math.max(0, ...said.map((t) => numbers.get(t))), mends: new Set(), edits, report: null,
    uncompared: task === 'check' && { steps, changed, together, mend },
    part: clone(s.part), talk: talkAbout(said, s.talk.filter(isIn)), held: [], now: null, late: [], done: new Set(), // what it was given, what it says once overtaken, the part it then landed on, its lines since, and those of them taken
    heldBack: new Set(), // its lines that gave way to a later sentence
    lines: [], quickLines: [], whole: false, // what it has said so far, what its quick answers have put in, and whether a whole model took the place of the sketch it was asked about: see takeSketchPlace()
    own: null, // the part without and with all that it has changed since it was sent, and its first undo point: see noteAll()
    alone: null, known: null, sealed: new Set(), // the part without and with what it has changed since it landed, the same for what is an undo point already, and the lines of that
    naming: [...unfinished, ...said].some((t) => asksForName(t.text)),
    turned: new Set(), limited: new Set(), flipped: new Set(), removed: new Set(), typed: new Map(), fixed: new Set(), emptied: new Set(), // joints moved, joints given an end, joints and ties turned round, steps removed, numbers in a step typed over, sizes set and groups removed whole by hand since it was sent
    sent: new Map(), sentAbove: new Map(), // the joints in its lines, until settleJoints(), also for each undo step above its own
    onTop: [], beside: false, misread: [], // the answers that went in while it was the turn, whether it is going in as one of those, and its lines that could not be read
    sketch: null, redone: new Set(), // the rough sketch made since, if it was given an empty part, and the steps that answers to words have redone since
  };
  if (beside || task === 'words') {
    const stands = [...standInsOf(turn?.stand), ...(ahead?.stands ?? []), ...(beside ? [] : standInsOf(standing))];
    const idsOf = (some) => [...mine.part.features.map((f) => f.id).filter((id) => some.some((stand) => isStandIn(stand.id, id))), ...some.flatMap(({ joints }) => [...joints])];
    if (beside) mine.stoodIn = new Set(idsOf(stands));
    // Every other sentence without its answer yet: those of the turn, those that wait for it, and those about to be sent.
    mine.others = s.talk.filter((t) => isWaiting(t) && !said.includes(t) && !isIn(t)).map((t) => ({ text: t.text, ids: idsOf(stands.filter((stand) => stand.of.includes(t))) }));
  }
  if (beside) aside.push(mine);
  else if (next) coming.push(Object.assign(mine, { stand: next }));
  else turn = mine;
  const gone = () => !going(mine);
  if (ahead && said.length && task !== 'words') takeAhead(mine);
  if (task === 'words' && !next) {
    const left = standing?.said.some((t) => said.includes(t)) ? standing : null; // tried again: it is in the model already
    standing = null;
    const covered = said.filter((t) => left?.said.includes(t) || ahead?.said.includes(t));
    if (ahead) takeAhead(mine, left);
    else if (left) beneath(() => takeLeft(mine, left));
    if (!mine.stand) {
      mine.stand = newStandIn();
      askQuick(mine);
    }
    if (left) for (const quick of quicks) if (standInsOf(left).includes(quick.stand)) Object.assign(quick, { words: mine, touched: mine.touched }); // see stopWords()
    const others = said.filter((t) => !covered.includes(t)); // said just before this one began
    if (covered.length && !finishing) askEach(mine, others, covered, mine.stand.older); // before this request goes out, as its prompt names them
  }
  if (!beside && !next) { // the words may be about to bring back a step they have just removed
    for (const id of good.keys()) if (!s.part.features.some((f) => f.id === id)) good.delete(id); // removed since: the same id is now a new step
    if (building) busy(true);
  }
  // Before waiting: what is said meanwhile goes in the next one. A rough sketch has no joints, so a movement waits for the request after it.
  // The pictures of a sentence that still waits stay for its own request.
  const own = () => {
    const others = s.talk.filter((t) => t.fresh && !said.includes(t));
    return shots.filter((p) => !others.includes(p.words));
  };
  const sent = own().filter((p) => (p.movement ? task !== 'rough' && !beside && !together : !unprompted));
  // One shown without a word goes with a look. While they talk it stays for their sentence, or for the look after it.
  const silent = ['look', 'fill'].includes(task) && !beside && !midPhrase() && !s.talk.some((t) => t.fresh) && !sent.some((p) => p.movement);
  const movement = silent ? camera.endedMovement() : null;
  const gather = () => pictures(task, said, beside ? [] : own(), together && sidesTogether(knownViews(), report?.box), movement).catch(() => []);
  if (together) auto.together = true;
  const gathered = gather();
  if (task === 'words' && !next) askAhead(); // the other sentences that wait go out beside it
  let pics = await gathered;
  while (pics.some((p) => takenOut.has(current(p.shot)))) pics = await gather(); // taken out while the others were gathered
  if (task === 'check') await everyWarning(mine); // its answer is held against this report
  if (gone()) return;
  if (task === 'check') auto.mended = warnings();
  mine.report = report; // the pictures waited for the last build
  mine.given = pics;
  let ok = false;
  const began = Date.now();
  try {
    const causes = [...said.map((t) => t.event), ...pics.map((p) => p.shot?.event)].filter(Boolean);
    await send({ task, pics, effort: task === 'check' ? 'medium' : 'low', lastAsk: s.ask.text, mine, part: mine.part, talk: mine.talk, others: mine.others, unfinished: unfinished.map((t) => t.text), causes: said.length ? causes : [...causes, why].filter(Boolean) });
    if (aside.includes(mine)) {
      await land(mine);
      lasted.add(task, Date.now() - began);
    }
    if (coming.includes(mine)) {
      landWords(mine, true);
      await untilTurn(mine);
    }
    if (next && mine === turn) beneath(() => settleJoints(mine));
    mine.now = null; // a repair is about the part as it is
    if (mine.dropped || (mine !== turn && !mine.beside && !mine.passed)) return void askNext(mine); // dropped instead of put in
    if (!mine.beside) beneath(() => settleStandIn(mine));
    ok = mine.ended = true;
  } catch (e) {
    if (gone()) return;
    movement?.giveBack();
    trace('error', { where: 'Claude', text: `${e.code ?? ''} ${e.message ?? ''}`.trim() }, mine.event);
    said.forEach((t) => tried.set(t, said));
    if (coming.includes(mine)) {
      takeOutHalf(mine);
      await untilTurn(mine);
      if (mine !== turn) return;
      beneath(() => settleJoints(mine));
    }
    if ((mine.stand || mine.landed) && coming.length) takeOutFailed(mine);
    else if (mine.stand) {
      endQuick(mine.stand);
      if (mine.stand.before) standing = { ...mine.stand, said };
    }
    if (aside.includes(mine) && !cannotAsk(e.code)) {
      // The session has moved on without it, so nothing waits for another try.
      dropAside([mine]);
      sawSomething();
      return askNext(mine) || checkIfWanted();
    }
    if (mine === turn) notCompared(mine);
    failedTask = wanted;
    if (serverGone && e.code !== 'not_running') unblock();
    if (!block(e)) {
      // Showing a side or saying it once is enough, as both hands may be on the part.
      const words = wanted === 'talk' && said.length > 0;
      const again = finishing ? words && !said.every((t) => triedLast.has(t)) : words || unprompted;
      if (mine === turn && again && !blocked && (['live', 'talk'].includes(mode) || taping()) && passes(e)) {
        if (finishing) said.forEach((t) => triedLast.add(t));
        tryAgainSoon();
      } else if ((finishing && words && !blocked) || !awaitsTry()) {
        if (finishing) said.forEach((t) => givenUp.set(t, errorCopy(e)));
        problem(errorCopy(e), true);
        notSaved(({ words }) => said.includes(words) || (owed && !words.fresh));
      }
    }
    if (blocked) {
      nextTry = Date.now() + Math.min(pause, resetTime(e.message)?.wait ?? pause);
      tryLater(wanted);
    }
    if (aside.includes(mine)) return dropAside([mine]);
  }
  passOn(mine);
  if (ok) {
    misses = 0;
    if (blocked) unblock();
    said.forEach((t) => delete t.fresh);
    for (const file of toSave) if (said.includes(file.words)) file.by = mine;
    if (building && said.length && !mine.before && !mine.stopped) loose = [...unfinished, ...said].slice(-2);
    shots = shots.filter((p) => !sent.includes(p));
    if (!quick) {
      // The rest of the photos get their look, whatever this one changed or found empty.
      if (!camera.stream && pics.some((p) => p.shot?.added && !p.shot.sent)) auto.idle = 0;
      // A check that went before the waiting sides leaves them their look.
      if (!early) for (const v of removed ? [...camera.views, removed.shot] : camera.views) if (pics.some((p) => p.shot && shows(p.shot, v))) v.sent = true;
      picturesChanged();
    }
    if (task === 'rough') auto.begun = true;
    if (!mine.stopped) tellAside(mine);
    if (!mine.stopped && task !== 'words') owed = task === 'rough' && s.part.features.length ? mine.before : null;
    if (task === 'fill' && !mine.stopped) auto.pieces ??= 'due';
    oweMend(mine);
    let asked = null;
    mine.showAsk = () => {
      // Not shown twice: they may have answered it since.
      if (asked && asked.ask === mine.ask && (mine.ask || asked.before === mine.before)) return;
      asked = { ask: mine.ask, before: mine.before };
      if (!building || mine.stopped) return;
      const was = why;
      why = mine.event ?? why;
      if (mine.ask && !seenSince(mine.ask, began)) setAsk(mine.ask.text, mine.ask.params, true);
      // Words, or a look that found nothing to say, leave the last question standing.
      else if (task !== 'words' && (mine.before || !unprompted) && !hollowWaits()) setAsk(task === 'rough' && camera.live ? 'Turn it slowly, so every side shows.' : '');
      why = was;
    };
    if (mine.passed) { // words are still being answered, and go on
      handOn(mine);
      return draw();
    }
    if (mine.beside) return endBeside(mine);
    mine.settling = true;
    if (landEnded()) return; // it takes over what is left of this one, with the repair
    if (!askNext(mine)) sendWaiting(); // these words overtake the rebuild
    await engine.settled();
    mine.settling = false;
    if (mine !== turn) return;
    mine.showAsk(); // before the repair, which words may cut short
    if (task !== 'rough') await repair(mine);
    while (mine === turn && !mine.stopped && besideBroken()) await repair(mine);
    if (mine !== turn) return;
    if (task === 'words') oweMend(mine); // a step that could not be read at first came with the repair
    if (task === 'check' && mine.before) {
      mine.settling = true; // words need not wait for the warnings
      sendWaiting();
      await everyWarning(mine);
      mine.settling = false;
      if (mine !== turn) return;
    }
    const kept = await keepEarlier(mine);
    if (kept) await engine.settled();
    if (mine !== turn) return;
    if (kept) dropLater(mine.ask);
    if (!kept) mine.showAsk();
    else if (!hollowWaits()) setAsk(''); // it was about the model that is gone
    askHollow(mine);
    why = mine.event ?? why;
    keepModel(mine, s.part);
    lasted.add(task, Date.now() - began);
  }
  endTurn();
  save();
  draw();
  saveIfReady(); // before anything else begins to change the part
  if (ok) judge(mine);
  if (ok && auto.pieces === 'due' && byPiece() && !finishing) makePieces();
  // Words that failed before this one was done keep their wait.
  // After Stop, one that is given up holds up no others.
  const goesOn = ok || (finishing && !blocked && !againTimer);
  const more = (goesOn ? !againTimer : againTimer || mine.wordsNext) && (s.talk.some((t) => isWaiting(t) && !said.includes(t) && !onItsWay(t) && (goesOn || !tried.has(t))) || (ok && shots.some((p) => !onItsWay(p.words))));
  if (more) schedule();
  sawSomething(); // also with more to send: a side may be studied beside it
  freeAside();
  checkIfWanted();
}

const textsOf = (talk) => talk.filter((t) => t.who === 'person' && !t.note).map((t) => t.text);
function guessedHollow(said) {
  const seen = [...camera.views.map((v) => v.seen), ...(shown.get('inside')?.length ? [{ side: 'inside' }] : [])];
  return hollowGuesses({ part: s.part, report, seen, said: textsOf(said) });
}

const hollowShown = () => Boolean(s.hollowAsk) && s.ask.text === s.hollowAsk.text;
// Looks that ask nothing leave the question standing until the person has said something.
const hollowWaits = () => hollowShown() && !s.hollowAsk.heard;

// Takes the question away once the inside is known, from a picture or from what they `said` to it, or the hollow is gone.
function dropHollowAsk(said = []) {
  if (hollowShown() && !guessedHollow(said).some((f) => f.id === s.hollowAsk.id)) setAsk('');
}

// The guide has Claude make a moulded body hollow without seeing inside, so the page asks about it, once for each part.
// Not in a design, where Claude chooses, and not while words wait that are no reply to it.
function askHollow(mine) {
  if (mine.said.length && hollowShown()) s.hollowAsk.heard = true;
  dropHollowAsk(mine.said);
  if (s.hollowAsk || s.invented || !camera.views.length) return;
  if (mine.ask || mine.stopped || !building || owed || s.talk.some((t) => t.fresh)) return;
  const [body] = guessedHollow(s.talk);
  if (!body) return;
  s.hollowAsk = { id: body.id, text: hollowQuestion(nameInside(body)) };
  setAsk(s.hollowAsk.text);
}

// Saves the files whose change is in the model: answered, mended, and no longer a rough sketch.
async function saveIfReady() {
  const ready = () => (turn || owed ? [] : toSave.filter(({ words }) => !words.fresh));
  if (ready().length && engine.busy()) await engine.settled(); // what could not be built is told with the file
  const files = ready();
  toSave = toSave.filter((file) => !files.includes(file));
  const different = new Map();
  for (const { format, piece, toPrint, words } of files) {
    const key = `${kindToSave(format, piece, toPrint)} ${JSON.stringify(piece ?? '')}${piece && toPrint ? ' to print' : ''}`; // a piece to print lies flat, so it is another file
    different.set(key, { format, piece, toPrint: toPrint || different.get(key)?.toPrint, words });
  }
  for (const together of Map.groupBy(different.values(), ({ words }) => words).values()) {
    const [{ format, piece, toPrint }] = together;
    if (together.length > 1) saveAllAloud(together.map((file) => file.format));
    else saveAloud(format, piece, toPrint);
  }
}

// Forgets those files, as the change they were to come after failed.
function notSaved(which = () => true) {
  const lost = toSave.filter(which);
  if (!lost.length) return;
  toSave = toSave.filter((file) => !lost.includes(file));
  say(lost.length > 1 ? 'The files were not saved.' : 'The file was not saved.');
}

// The comparison they asked for meanwhile. Waiting sentences, and filling in a rough sketch, go first.
function checkIfWanted() {
  saveIfReady();
  if (checkWanted && !turn && !aside.length && !judging && !crew.length && !owed && !blocked && !s.talk.some((t) => t.fresh)) ask('check');
}

// Puts the model as this request left it in the recording.
function keepModel(mine, part) {
  if (!building || !recording() || !mine.number || !part.features.length) return;
  const name = `models/${mine.number}`;
  const data = new Blob([JSON.stringify(part, null, 2)]);
  // Not waited for: recording never holds the session up.
  viewer.sheet(hasInside(part)).then((picture) => trace('model', { file: keepFile(`${name}.jpg`, picture), part: keepFile(`${name}.json`, data) }, mine.event)).catch(() => {});
}

// Signed out, not installed, the server gone, or the plan is used up: every request would fail, so what they say waits.
function block(e) {
  if (!cannotAsk(e.code) && !usedUp(e)) return false;
  serverGone = e.code === 'not_running';
  pause = usedUp(e) ? USED_UP : serverGone ? nextPause() : SIGNED_OUT;
  clearTimeout(againTimer);
  againTimer = 0;
  blocked = errorCopy(e);
  problem(blocked);
  return true;
}
function unblock() {
  clearTimeout(tryTimer);
  blocked = '';
  serverGone = false;
  nextTry = 0;
  problem('');
}
function tryLater(task) {
  failedTask ??= task;
  clearTimeout(tryTimer);
  tryTimer = setTimeout(tryNow, nextTry - Date.now());
}
function tryNow() {
  const waiting = s.talk.some(isWaiting);
  nextTry = 0;
  if (blocked && !waiting && !failedTask) return claude?.check ? claude.check().then((state) => cannotAsk(state) || unblock()) : unblock();
  ask(waiting ? 'talk' : (failedTask ?? 'talk'), !waiting && Boolean(againTimer));
}
function tryAgain() {
  givenUp.clear();
  tryNow();
}
// Requests side by side fail together, so one that fails while the next try is waited for already does not make that wait longer.
const awaitsTry = () => Boolean(againTimer) || Date.now() < nextTry;
function nextPause() {
  if (!awaitsTry() || !misses) misses++;
  return AGAIN[Math.min(misses, AGAIN.length) - 1];
}
function tryAgainSoon() {
  problem('Claude did not answer. Trying again.', true);
  const wait = nextPause();
  clearTimeout(againTimer);
  // Someone in the middle of a sentence is let finish, so it goes along.
  againTimer = setTimeout(() => (midPhrase() && s.talk.some((t) => t.fresh) ? schedule() : tryNow()), wait);
}
function stopAgain() {
  if (!againTimer) return;
  clearTimeout(againTimer);
  againTimer = 0;
  failedTask = null;
  problem('');
}

// Someone who talks without a break would never see their pictures worked in if
// each sentence started that over. So words overtake it: it is thought through
// on the side. Once it is changing the part, it is let finish.
// A repair that has changed nothing yet is dropped: the next request is told
// about the refused step, or that its earlier version was kept. An answer that is all
// in, with only the rebuild still running, is done: what is left of it is handed on.
const canWait = (mine) => mine.unprompted && !mine.ended && !mine.before && !mine.notes && !mine.sent.size;
const canOvertake = () => turn.settling || turn.repairing || canWait(turn);
function overtake(by) {
  if (!canOvertake()) return false;
  trace('overtaken', { task: turn.settling ? 'rebuild' : turn.repairing ? 'repair' : turn.task, ...(by && { by }) }, turn.event);
  passOn(turn);
  if (turn.settling) handOn(turn);
  else if (turn.repairing) {
    turn.stop.abort();
    keepGood(turn);
  } else if (turn.task === 'rough') {
    turn.stop.abort(); // the words get a rough shape of their own
    auto.count--;
    auto.idle--;
  } else aside.push(turn);
  const was = turn;
  endTurn();
  if (was.ended) judge(was);
  return true;
}

function handOn(mine) {
  mine.showAsk(); // it stands unless the next answer brings another
  if (mine.task !== 'rough') { // a sketch is not mended, but filled in
    unmended.touched.push(...mine.touched);
    unmended.sentences.push(mine.sentence);
    unmended.errors.push(...mine.errors);
    unmended.first ??= mine.before;
    unmended.last = mine.before ?? unmended.last;
  }
  keepWhenBuilt(mine);
}

function keepWhenBuilt(mine) {
  const part = clone(s.part);
  engine.caughtUp().then(() => keepModel(mine, part));
  save();
}

// All lines of the turn are in, so the looks that went in beside it stay as they are: see seal(). Their broken steps are mended along with
// those of the turn. Later words that have landed get a turn of their own, and what is on top of them stays there until then.
function passOn(mine) {
  const at = mine.onTop.findIndex((other) => other.task === 'words');
  for (const { touched, errors, before } of mine.onTop.splice(0, at < 0 ? mine.onTop.length : at)) {
    unmended.touched.push(...touched);
    unmended.errors.push(...errors.splice(0));
    unmended.first ??= mine.before ?? before;
    unmended.last = before ?? unmended.last;
  }
}

function endBeside(mine) {
  mine.showAsk();
  keepWhenBuilt(mine);
  judge(mine);
  sawSomething();
}

const replaces = (mine) => mine.task === 'fill' || Boolean(owed); // owed: the words have made a rough sketch since
// Whether it was to replace a sketch that words have redesigned since.
const outdated = (mine, redone = mine.redone) => replaces(mine) && redesigned(mine.sketch ?? mine.part, withoutAhead() ?? s.part, redone, new Set([...(mine.stoodIn ?? []), ...mine.removed]));

// Lets one that has ended go into the model before a repair or the next words are sent, so that those are about the
// model with it. That takes no request. Not while an answer is still being written. Returns whether one lands: one that
// no longer fits is dropped before the turn is handed on, so that the turn goes on by itself.
const FINISHED = 'a finished look';
function landEnded() {
  if (turn && !canOvertake()) return false;
  for (let late; (late = aside.find((mine) => mine.free && outdated(mine))); ) dropLate(late);
  const ended = aside.find((mine) => mine.free);
  if (!ended) return false;
  if (turn) overtake(FINISHED);
  ended.free();
  return true;
}

// The words that let this answer go first are asked for as soon as it is in, or was dropped. Returns whether there were any.
function askNext(mine) {
  if (!mine.wordsNext || !s.talk.some(isWaiting)) return false;
  ask('talk');
  return true;
}

// Lets what was overtaken go on, now that no other request is running (ask() does so between two requests for words): at the end if
// it has ended, and otherwise from its first line, unless it replaces a sketch.
// One at a time: the other goes on when this one is done.
function freeAside() {
  if (turn || landEnded()) return;
  const begun = aside.find((mine) => mine.held.length && !replaces(mine));
  if (begun) beneath(() => resume(begun));
}

// What it found goes onto the part as it is now, except where that has changed since.
// The lines still to come are held against the same part, so its own do not count as changes.
function resume(mine) {
  seal(mine);
  comeBack(mine);
  takeLate(mine.held.splice(0), mine);
}

// The part to hold its lines against: with all that others and they themselves have changed so far, but nothing of its own.
function asItStands(mine) {
  const part = [mine.alone, mine.known].reduce((now, own) => (own ? changedByOthers(now, own.from, own.to) : now), clone(s.part));
  // An angle, an end or a way set by hand is kept by take(), so it alone is no reason to drop the rest of the joint's line.
  // Nor is one that only followed a size: rebuild() brings tied pieces together again, and an end may push a piece along.
  for (const joint of part.joints ?? []) {
    const was = (mine.turned.has(joint.id) || mine.limited.has(joint.id) || mine.flipped.has(joint.id) || joint.ends || part.ties?.length) && mine.part.joints?.find((j) => j.id === joint.id);
    if (was) joint.now = was.now;
    if (was && mine.limited.has(joint.id)) Object.assign(joint, { min: was.min, max: was.max, ends: was.ends });
    if (was && mine.flipped.has(joint.id)) joint.axis = was.axis;
  }
  for (const [i, tie] of (part.ties ?? []).entries()) {
    const was = mine.flipped.has(tie.id) && mine.part.ties?.find((t) => t.id === tie.id);
    if (was && was.joints?.length === tie.joints?.length) part.ties[i] = tiedAs(tie, was);
  }
  return part;
}

// All its late lines are judged together each time, as one may need another. A new size waits for the
// first line that uses it, or for the end of the answer.
function takeLate(lines, mine, ended = false) {
  mine.late.push(...lines);
  mine.now = asItStands(mine);
  if (mine.whole) {
    mine.now = withoutStandIns(mine.now, mine);
    letSizesStand(mine.late, mine);
  }
  const { wanted, overtaken } = sortLate(mine.late, mine.part, mine.now);
  if (mine.whole && mine.late.some((line) => !mine.done.has(line) && !wanted.includes(line) && !line.ask && asTheyLeftIt(line, mine))) return askAnew(mine);
  if (overtaken) notCompared(mine); // so the model is compared again as it is now
  const waiting = ended ? [] : unusedSizes(wanted, mine.now);
  for (const line of wanted) {
    if (mine.done.has(line) || waiting.includes(line)) continue;
    mine.done.add(line);
    takeSaid(line, mine);
  }
}

// Keeps what it has changed, which `was` is the part from just before.
function noteOwn(mine, was) {
  mine.alone = { from: mine.alone ? changedByOthers(was, mine.alone.from, mine.alone.to) : was, to: clone(s.part) };
}

// The same for any answer, over all its undo points, for when it is cut off: see takeBackHalf(). What a quick answer changes is its words'.
function noteAll(mine, was) {
  if (isAhead(mine)) return; // `ahead` has that itself
  const owner = mine.words ?? mine;
  const { own } = owner;
  const from = own ? changedByOthers(was, own.from, own.to) : { ...was, notes: owner.notes ?? was.notes };
  owner.own = { from, to: clone(s.part), step: own?.step ?? owner.before };
}

// What it changed beside an earlier answer stays as it is, as later words know of it. What still comes gets an undo point of its own.
function seal(mine) {
  if (mine.alone) mine.known = { from: mine.known ? changedByOthers(mine.alone.from, mine.known.from, mine.known.to) : mine.alone.from, to: mine.alone.to };
  mine.alone = mine.before = mine.notes = null;
  mine.sealed = new Set(mine.done);
}

function comeBack(mine) {
  mine.beside = false;
  aside = aside.filter((other) => other !== mine);
  turn = mine;
  busy(true);
  noteLanded(mine);
}

function noteLanded(mine) {
  if (!mine.landed) trace('landed', { task: mine.task, lines: mine.held.length }, mine.event);
  mine.landed = true; // words may overtake it again
}

// Whether a picture answer can go in beside the answer in flight. Not beside a first sketch, nor a joint that only stands in
// until the words bring theirs, nor once that answer is all in and only being built, which is soon over. A repair of it takes long again.
const fitsBeside = (mine) => (!turn.ended || turn.mending) && turn.task !== 'rough' && !replaces(mine) && !standInsOf(turn.stand).some(({ joints }) => joints.size);

// Puts in what has come so far, as an undo point of its own on top. The answer in flight stays the turn: see beneathLanded().
function goOnBeside(mine, ended = false) {
  if (mine.before && !turn.onTop.includes(mine)) seal(mine);
  mine.beside = true;
  noteLanded(mine);
  inPlace(mine, () => {
    takeLate(mine.held.splice(0), mine, ended);
    if (ended) settleJoints(mine);
    if (!mine.before || turn?.onTop.includes(mine) !== false) return;
    turn.onTop.splice(placeOnTop(mine), 0, mine);
    turn.joined = true; // so not all that is different by its end is its own
  });
}

// Those that had to wait until the repair was sent.
function letInBeside() {
  for (const mine of aside.filter(fitsBeside)) {
    if (mine.free) mine.free();
    else if (mine.held.length) goOnBeside(mine);
  }
}

function landBeside(mine) {
  goOnBeside(mine, true);
  mine.ended = true;
  aside = aside.filter((other) => other !== mine);
  if (!mine.before) unmended.errors.push(...mine.errors.splice(0));
}

// For one that has ended. A rough sketch is replaced, unless words have redesigned it: what it found goes onto the part it was given, and sizes and
// joint angles they have set since are kept, and steps they have removed stay away. What they said since is
// asked for again on top if it had changed the part, or had set a size on the spot that is now gone or guessed anew.
// Words that are being answered do not hold it up. Without a word of their answer yet they are asked anew, about the
// model it brings, and otherwise their answer goes on with that model.
async function land(mine) {
  if (replaces(mine) && changesModel(mine) && canMakeRoom(turn) && !outdated(mine)) {
    if (!turn.spoke) stopWords(turn);
    else if (takeSketchPlace(mine, turn)) return;
  }
  while (turn && aside.includes(mine) && !fitsBeside(mine)) {
    if (turn.settling && outdated(mine)) return dropLate(mine);
    if (turn.settling) overtake(FINISHED); // only its rebuild is still running
    else await new Promise((free) => (mine.free = free));
    mine.free = null;
  }
  if (!aside.includes(mine)) return;
  if (turn) return landBeside(mine);
  if (outdated(mine)) {
    dropLate(mine);
    if (!mine.wordsNext) freeAside(); // or the words that follow would wait for another
    return checkIfWanted();
  }
  if (!replaces(mine)) {
    return beneath(() => {
      resume(mine);
      settleJoints(mine);
    });
  }
  comeBack(mine);
  beneath(() => replaceSketch(mine));
}

// Before a recording is saved: ends the running question, and puts in each answer that is all in and only waited for it, in the
// order they were asked. Nothing is asked and nothing is waited for, so stopTurn() has to follow, which drops the others.
function landAllEnded() {
  const ended = aside.filter((mine) => mine.free).sort((a, b) => a.askedAt - b.askedAt);
  if (!ended.length) return;
  settleTurn();
  if (turn?.task === 'rough' && turn.before && !turn.ended) { // what there is of the sketch is replaced like a whole one
    tellAside(turn);
    owed = turn.before;
  }
  const { mend } = auto;
  turn?.stop.abort();
  notCompared(turn);
  turn = null;
  for (const mine of ended) {
    if (outdated(mine)) traceLate(mine);
    else if (replaces(mine) && !wordsSince(mine)) {
      comeBack(mine);
      beneath(() => replaceSketch(mine));
    } else {
      if (replaces(mine)) fillAround(mine);
      beneath(() => {
        resume(mine);
        settleJoints(mine);
      });
    }
    if (!isCheck(mine)) countAsStudied(mine);
    owed = turn = null;
    mine.free();
  }
  auto.mend = mend;
}

// The answers that have changed the part and are still being written, the last one to begin first. What has come in of one about
// a rough sketch is better than the sketch.
const halfDone = () => (owed ? [] : [turn, ...coming.filter((mine) => !mine.over), ...aside].filter((mine) => mine && !mine.ended && !mine.free && !mine.stopped && (mine.own || mine.before)).sort((a, b) => b.askedAt - a.askedAt));

// The part without what such an answer has changed so far, or null when that cannot be told from what others changed since, or is no model.
function withoutHalf({ before, own }) {
  const step = own?.step ?? before;
  const part = step && past.at(-1) === step ? step : own && withoutChange(s.part, own.from, own.to);
  return part && hasSteps(part) ? part : null;
}

// Takes that out of the model, with its undo points. Returns whether it did.
function takeBackHalf(mine) {
  if (!withoutHalf(mine)) return false;
  const { from, to, step } = mine.own ?? { step: mine.before };
  Object.assign(mine, { from, to, before: step });
  if (!takeOutAnswer(mine)) return false;
  while (past.length && JSON.stringify(past.at(-1)) === JSON.stringify(s.part)) past.pop(); // a later undo point of the same answer
  good.clear();
  rebuild();
  draw();
  return true;
}

function sayTakenBack() {
  const text = 'The last change was not finished, so I saved the model from before it.';
  say(text);
  s.talk.push({ who: 'claude', text });
}

// What they asked for stays as far as it has come, unless the part has more wrong with it than without that.
async function takeBackIfWorse(mine) {
  const without = withoutHalf(mine);
  if (!without) return;
  const worse = !hasSteps(s.part) || await Promise.all([without, s.part].map((part) => engine.problemsOf(clone(part))))
    .then(([before, after]) => gotWorse({ problems: before }, { problems: after }, true), () => false);
  if (worse && takeBackHalf(mine)) sayTakenBack();
}

// Whether something they said that it does not know of has changed the part. replaceSketch() has that asked again.
const wordsSince = (mine) => s.talk.some((t) => t.who === 'person' && (t.changed || t.size) && !mine.talk.includes(t));

// Makes its answer one that leaves alone what words have changed on the sketch, for when they can't be asked again. One that was
// given an empty part does not know the sketch, so the steps it does not send go.
function fillAround(mine) {
  if (!mine.sketch || !changesModel(mine)) return;
  const own = new Set(mine.held.map((l) => l.feature?.id));
  mine.held.push(...mine.sketch.features.filter((f) => !own.has(f.id)).map(({ id }) => ({ remove: id })));
  mine.part = mine.sketch;
}

const changesModel = (mine) => mine.held.some((l) => l.param || l.feature || l.joint || l.tie || l.remove);

const thatChange = (lines) => lines.filter((l) => ['param', 'feature', 'joint', 'tie', 'motion', 'remove', 'rename', 'note'].some((kind) => l[kind] !== undefined));

// Words that are still being answered. Each sentence is put off once at most, or it might never be answered.
const canMakeRoom = (mine) => mine?.task === 'words' && !mine.ended && !mine.said.some((t) => putOff.has(t));

// Puts a whole model in the place of the sketch while `words` are being answered, all in one step. What those have changed
// so far goes on top of it again as an undo step of its own, and the rest of their answer follows. When some of it no longer
// fits, or sentences before them have to be asked again, they are asked anew. Returns whether it is in: not when the words
// are making something else of the sketch, or what they changed cannot be told from what was done by hand since.
function takeSketchPlace(mine, words) {
  const redone = words.before ? stepsRedone(words.before, withoutAhead() ?? s.part) : [];
  if (outdated(mine, new Set([...mine.redone, ...redone]))) return false;
  return beneath(() => inOneBuild(() => {
    const { params } = s.part;
    const byHand = (name) => words.to && params[name] && JSON.stringify(params[name]) !== JSON.stringify(words.to.params[name]);
    const lines = thatChange(words.lines).map((line) => (typeof line.param === 'string' && byHand(line.param) ? { param: line.param, ...params[line.param] } : line));
    if (!takeOutAnswer(words)) return false;
    noteLanded(mine);
    replaceSketch(mine);
    aside = aside.filter((other) => other !== mine);
    words.whole = true;
    words.part = withoutStandIns(words.part, words); // they are gone from the model as well
    if (s.talk.findIndex((t) => t.fresh) < s.talk.indexOf(words.said[0])) stopWords(words); // in the order they were said
    else takeLate(lines, words);
    if (turn === words) {
      putQuickBack(words);
      mine.passed = true;
    } else comeBack(mine);
    return true;
  }));
}

// The part without the stand-ins of these words, to hold the lines of their answer against.
function withoutStandIns(part, { stand, part: given }) {
  const stands = standInsOf(stand);
  const isNew = (name) => stands.some(({ sizes }) => sizes.has(name)) && !Object.hasOwn(given.params, name);
  return {
    ...part,
    params: Object.fromEntries(Object.entries(part.params).filter(([name]) => !isNew(name))),
    features: part.features.filter((f) => !stands.some(({ id }) => isStandIn(id, f.id))),
    ...(part.joints && { joints: part.joints.filter((j) => !stands.some(({ joints }) => joints.has(j.id))) }),
  };
}

// What the quick answers have put in shows until the full one begins to change the model.
function putQuickBack(words) {
  if (!words.stand || words.stand.begun) return;
  const lines = words.quickLines.map(({ line }) => line);
  letSizesStand(lines, words);
  const wanted = stillWanted(lines, words.part, words.now);
  for (const { line, quick } of words.quickLines) if (wanted.includes(line)) take(line, quick);
}

// A size that they gave holds for the whole model too, whatever that one guesses for it.
function letSizesStand(lines, { part, now }) {
  for (const { param, source } of lines) {
    if (RANK[source] > RANK.guess && part.params[param] && now.params[param]) now.params[param] = part.params[param];
  }
}

// Builds once for all that `change` does, so that nothing halfway is ever on show.
function inOneBuild(change) {
  if (builds) return change();
  builds = [];
  try {
    return change();
  } finally {
    const asked = builds;
    builds = null;
    if (asked.length) rebuild(asked.flat());
  }
}

// Takes out what an answer to words has changed so far, with its stand-ins and its undo step. Returns false, and
// leaves all as it is, when that cannot be told from what was done by hand since.
function takeOutAnswer(mine) {
  const { before, from, to, stand } = mine;
  const { name, named, forgotten } = s.part;
  const alone = Boolean(before) && past.at(-1) === before;
  const bare = alone ? before : from ? withoutChange(s.part, from, to) : s.part;
  if (!bare) return false;
  if (alone) past.pop();
  else if (from) forgetStep(before, from, to);
  if (!before && mine.notes) bare.notes = mine.notes;
  s.part = bare;
  forgetNotes(bare, forgotten);
  if (named && !bare.named) Object.assign(bare, { name, named });
  if (stand) {
    takeOutStandIns(stand);
    stand.before = null;
  }
  Object.assign(mine, { before: null, notes: null, from: null, to: null, own: null, alone: null, known: null }); // what still comes gets an undo step of its own
  mine.sent.clear();
  mine.said.forEach((t) => delete t.changed);
  forgetOrder(mine.said);
  return true;
}

// Takes one change out of the undo points: its own, and what it did in those since.
function forgetStep(before, from, to) {
  const at = past.indexOf(before);
  rewriteSteps(at < 0 ? past.slice() : past.slice(at + 1), (p) => withoutChange(p, from, to) ?? p);
  past = past.filter((p) => p !== before);
}

// Stops words that are still being answered about a sketch that a whole model replaces. They and their pictures count
// as sent only once answered, so they go out again by themselves, with the new model. A quick question in flight goes on for them.
function stopWords(mine) {
  const { stand, said } = mine;
  trace('overtaken', { task: mine.task, by: 'the whole model' }, mine.event);
  said.forEach((t) => putOff.add(t));
  waitingSince = Date.now() - PATIENCE; // they have waited already
  dropComing(); // the sentences after them are asked anew too, about the same model
  mine.putOff = true; // what landed on top of it stays
  mine.stop.abort();
  beneathAhead(() => {
    turn = mine; // for beneathLanded()
    beneathLanded(() => {
      turn = null;
      takeOutAnswer(mine);
    });
  });
  passOn(mine);
  if (!stand) return;
  const running = quicks.filter((quick) => standInsOf(stand).includes(quick.stand));
  if (running.length) standing = Object.assign(stand, { said: running.flatMap((quick) => quick.said) }); // the others get a new one
}

// The answer was about the sketch, and does not fit the model that has taken its place.
function askAnew(words) {
  stopWords(words);
  busy(false);
  rebuild();
  draw();
  save();
  sendWaiting();
}

// Those put aside learn what this answer made of the sketch that they may be about to replace.
function tellAside(mine) {
  const now = withoutAhead() ?? s.part;
  for (const other of aside) {
    if (mine.task === 'rough' && !other.part.features.length) other.sketch = clone(now);
    if (mine.task === 'words' && mine.before) stepsRedone(mine.before, now).forEach((id) => other.redone.add(id));
  }
}

const traceLate = (mine) => trace('dropped', { task: mine.task, lines: mine.held.length, why: 'words have redesigned the sketch since' }, mine.event);

// The words have made another model of the sketch since, so theirs stays as it is and is no rough shape any more.
function dropLate(mine) {
  traceLate(mine);
  dropAside([mine]);
  countAsStudied(mine);
  owed = null;
  save();
  draw();
  sawSomething();
}

function replaceSketch(mine) {
  if (!changesModel(mine)) return;
  const now = s.part;
  remember((mine.before = clone(now)));
  s.part = clone(mine.part);
  forgetNotes(s.part, now.forgotten);
  const used = takeOut(s.part, [...mine.removed], [...mine.emptied]);
  if (now.name !== mine.part.name) s.part.name = now.name;
  if (now.named) s.part.named = true;
  for (const line of mine.held) take(line, mine);
  dropGuesses(s.part, used);
  for (const [name, p] of Object.entries(now.params)) {
    const was = mine.part.params[name];
    const decided = JSON.stringify(p.refused) !== JSON.stringify(was?.refused); // on what the ruler read
    if (s.part.params[name] && p.source !== 'guess' && (p.value !== was?.value || p.unit !== was.unit || p.source !== was.source || decided)) s.part.params[name] = p;
  }
  for (const [name, at] of mine.typed) if (now.params[name]) nameSize(s.part, at, now.params[name], name);
  fitLimits(s.part);
  for (const theirs of now.joints ?? []) {
    const { id, now: angle } = theirs;
    const { min, max } = asWritten(theirs);
    const own = s.part.joints?.find((j) => j.id === id);
    if (own && mine.limited.has(id)) applyLine(s.part, { joint: { ...own, min, max } });
    if (own && mine.flipped.has(id)) applyLine(s.part, { joint: { ...asWritten(s.part.joints.find((j) => j.id === id)), axis: theirs.axis } });
    const joint = s.part.joints?.find((j) => j.id === id); // a new one when its ends have changed
    if (joint && (mine.turned.has(id) || angle !== mine.part.joints?.find((j) => j.id === id)?.now)) {
      joint.now = Math.min(Math.max(angle, joint.min), joint.max);
      mine.turned.add(id);
    }
  }
  for (const theirs of now.ties ?? []) {
    const own = mine.flipped.has(theirs.id) && s.part.ties?.find((t) => t.id === theirs.id);
    if (own && String(own.joints) === String(theirs.joints)) applyLine(s.part, { tie: tiedAs(own, theirs) });
  }
  settleJoints(mine);
  const madeLonger = (name) => now.params[name]?.source === 'guess' && now.params[name].value !== mine.part.params[name]?.value;
  for (const t of s.talk) {
    if (t.who !== 'person' || mine.talk.includes(t)) continue;
    if (!t.changed && ![t.size ?? []].flat().some((name) => !s.part.params[name] || madeLonger(name))) continue;
    t.fresh = true;
    forgetOrder([t]);
    delete t.changed; // its next answer decides anew
    delete t.size;
  }
  rebuild([...mine.touched]);
  draw();
}

// A check that was cut short or overtaken has not compared the model as it is, so what it was for still counts, once.
function notCompared(mine) {
  if (!mine?.uncompared) return;
  auto.steps += mine.uncompared.steps;
  auto.changed ||= mine.uncompared.changed;
  if (mine.uncompared.together) auto.together = false;
  if (mine.uncompared.mend) Object.assign(auto, { mend: true, mended: '' });
  mine.uncompared = null;
}

function dropAside(which = aside) {
  aside = aside.filter((mine) => !which.includes(mine));
  for (const mine of which) {
    notCompared(mine);
    mine.dropped = true; // what has come in of it stays
    mine.stop.abort();
    mine.free?.();
  }
  drawFix();
}

// A step that went along with its body to another group stays there, or it would change the piece it has left.
function inItsGroup(step, group, part) {
  if (step.group === group) return step;
  const failed = (f) => report.problems.some((p) => isError(p) && p.id === f.id);
  const hasBody = part.features.some((f) => f.id !== step.id && f.group === group && !f.off && isBody(f) && !failed(f));
  return hasBody ? { ...step, group } : step;
}

// Puts back the last version that built of each step the answer left broken, with the sizes
// only that version used. Part of the same answer, so it is no undo point of its own, and
// the undo points since then get it too, or Undo would bring the broken step back.
function keepGood(mine) {
  const kept = [];
  const now = clone(s.part);
  const params = { ...s.part.params, ...mine.since?.params, ...mine.before?.params };
  const from = past.indexOf(mine.since ?? mine.before);
  const parts = [...(from < 0 ? [] : past.slice(from + 1)), s.part];
  for (const id of mine.touched) {
    const at = s.part.features.findIndex((f) => f.id === id);
    const was = good.get(id);
    if (at < 0 || !was || !report?.problems.some((p) => isError(p) && p.id === id)) continue;
    if (JSON.stringify(was) === JSON.stringify(s.part.features[at])) continue; // a size broke it, not its new version
    for (const part of parts) {
      const i = part.features.findIndex((f) => f.id === id);
      if (i < 0) continue;
      part.features[i] = inItsGroup(clone(was), part.features[i].group, part);
      for (const name of paramsUsed(was, { params })) if (!Object.hasOwn(part.params, name)) part.params[name] = clone(params[name]);
    }
    kept.push(nameInside(was));
  }
  if (!kept.length) return;
  noteChange(mine, now);
  stored = []; // the undo points were changed in place
  const text = `I kept the earlier ${kept.join(' and ')}, because the new version could not be built.`;
  say(text);
  s.talk.push({ who: 'claude', text });
  rebuild();
  draw();
}

// Whether something is wrong with what went in beside a repair, which did not know of it.
const besideBroken = () => unmended.errors.length > 0 || Boolean(report?.problems.some((p) => !p.meets && unmended.touched.includes(p.id)));

// One go at fixing steps the CAD kernel refused, and one for what lands meanwhile. No loops: what is still wrong
// afterwards goes back to its last good version, or shows in the steps list.
async function repair(mine) {
  unmended.touched.forEach((id) => mine.touched.add(id));
  unmended.sentences.forEach((n) => mine.mends.add(n));
  mine.errors.unshift(...unmended.errors);
  const { first, last } = unmended;
  unmended = nothingLeft();
  const isOwn = (id) => mine.touched.has(id) && !(mine.task === 'words' && isOfLater(order, id, mine.sentence, mine.mends)); // a later sentence mends its own when it gets the turn
  const badIn = (made) => made?.problems?.filter((p) => !p.meets && (p.id === null || isOwn(p.id))) ?? []; // pieces that meet wait for the next request
  let bad = badIn(report);
  if (bad.length && withoutAhead()) {
    bad = badIn(await ownReport());
    if (mine !== turn) return;
  }
  if (!mine.errors.length && !(mine.touched.size && bad.length)) return;
  mine.since = first;
  if (!mine.before && last && past.at(-1) === last) mine.before = last; // nothing changed since, so this still belongs to that answer
  const problems = [...bad, ...mine.errors.map((text) => ({ id: null, level: 'error', text }))];
  mine.errors = [];
  mine.turned.clear(); // it is sent the part as they left it
  mine.stood = clone(s.part.joints ?? []);
  mine.limited.clear();
  mine.flipped.clear();
  mine.removed.clear();
  mine.fixed.clear();
  mine.emptied.clear();
  mine.repairing = true; // until it changes something
  mine.mending = true; // until its answer is all in
  sendWaiting();
  try {
    const sent = send({ task: 'repair', effort: 'medium', mine, part: withoutAhead() ?? clone(s.part), talk: s.talk.filter((t) => !t.fresh), causes: [mine.event].filter(Boolean), seen: { ...report, problems } });
    if (mine === turn) letInBeside();
    await sent;
  } catch {
    /* whatever it changed before it failed stays */
  } finally {
    mine.repairing = mine.mending = false;
  }
  if (mine === turn && !mine.stopped) passOn(mine);
  await engine.settled();
  if (mine !== turn || mine.stopped) return;
  keepGood(mine);
  await engine.settled();
}

// ---------- piece by piece ----------

// Off unless switched on in this browser: measured, it was slower and no better (D-009 in DECISIONS.md).
const byPiece = () => store.get(`${STORE}-pieces`) === true;

// Once the first full pass is in, each piece is worked out again from its own pictures,
// several at the same time. Words do not wait for any of it.
function makePieces() {
  if (!camera.views.length) return; // after a later answer, once a side is kept
  auto.pieces = 'done';
  const found = piecesOf(s.part, camera.views);
  if (found.length < 2) return;
  crew = found.map(({ id }) => ({ id, task: 'piece', stop: new AbortController(), said: [], held: [], errors: [], before: null, notes: null, touched: new Set(), sized: new Set(), slid: new Set(), turned: new Set(), limited: new Set(), flipped: new Set(), removed: new Set(), typed: new Map(), fixed: new Set(), emptied: new Set(), sent: new Map() }));
  const queue = [...crew];
  const next = async () => {
    for (let mine = queue.shift(); mine; mine = queue.shift()) {
      if (!going(mine)) continue;
      await makePiece(mine).catch((e) => going(mine) && pieceFailed(mine, e.message));
      if (!going(mine)) continue;
      crew = crew.filter((m) => m !== mine);
      if (crew.length) continue;
      sawSomething(); // looks and checks have waited for the pieces
      checkIfWanted();
    }
  };
  for (let i = 0; i < TOGETHER; i++) next();
}

function dropPieces() {
  const were = crew;
  crew = [];
  if (auto.pieces) auto.pieces = 'done';
  were.forEach((mine) => mine.stop.abort());
}

const pieceFailed = (mine, text) => trace('error', { where: `Piece ${mine.id}`, text }, mine.event);

async function piecePictures(piece) {
  const room = Math.min(MOST_PICTURES, claude.maxImages ?? MOST_PICTURES);
  const same = (a, b) => plainWords(a.replaceAll('_', ' ')) === plainWords(b.replaceAll('_', ' '));
  const names = [piece.id, piece.name, piece.group].filter(Boolean); // the box of a mere detail would leave the rest out
  const photos = await Promise.all(piece.pictures.map(async (shot) => {
    const boxes = Object.entries(shot.seen?.boxes ?? {});
    const box = names.map((name) => boxes.find(([of]) => same(of, name))?.[1]).find(Boolean);
    const cut = box && (await cutPiece(shot, box).catch(() => null));
    const text = `${cut ? 'This piece, cut from a picture of the part' : 'A side of the part'}${shot.seen ? `, ${seenAs(shot.seen)}` : ''}.`;
    return { shot, blob: cut || shot.blob, text };
  }));
  const model = engine.busy() ? null : await viewer.sheet(hasInside(s.part));
  return [...photos.slice(0, Math.max(1, room - 1)), ...(model ? [{ blob: model, text: modelText(s.part), model: true }] : [])].slice(0, room);
}

async function makePiece(mine) {
  const found = piecesOf(s.part, camera.views).find((p) => p.id === mine.id); // as it is by now
  if (!found?.pictures.length) return;
  const { pictures: _, ...piece } = found;
  settleTurn();
  Object.assign(mine, { piece, part: clone(s.part) });
  mine.turned.clear();
  mine.limited.clear();
  mine.flipped.clear();
  mine.removed.clear();
  mine.fixed.clear();
  mine.emptied.clear();
  const talk = s.talk.filter((t) => !t.fresh);
  const pics = await piecePictures(found);
  if (!going(mine)) return;
  await send({ task: 'piece', piece, pics, effort: 'low', mine, part: mine.part, talk, causes: pics.map((p) => p.shot?.event).filter(Boolean) });
  // Never in the middle of another answer, or one undo would take back some of both.
  while (going(mine) && turn?.before) await wait(RETRY);
  if (going(mine)) await landPiece(mine);
}

// Puts the whole answer in at once, as one undo point, or nothing of it when a line of it is
// no good. What has changed since it was asked for stays as it is.
async function landPiece(mine) {
  const draft = clone(s.part);
  const names = {};
  const lines = [];
  const late = [];
  for (const given of mine.held) {
    if (given.say || given.ask) continue; // several at once would talk over each other, and over the answer to their words
    if (given.seen || given.empty) continue; // the sides are known, and a cut is not the picture it came from
    const { line, reason } = lineForPiece(given, mine.piece, draft, names);
    if (!line) trace('line', { line: given, result: 'refused', changed: false, error: reason }, mine.event);
    else if (late.push(line) && asTheyLeftIt(line, mine) && stillWanted(late, mine.part, s.part).includes(line)) {
      const res = applyLine(draft, line);
      if (res.kind === 'error' && !line.remove) mine.errors.push(res.text);
      lines.push(line);
    }
  }
  if (mine.errors.length) return pieceFailed(mine, mine.errors.join('; '));
  const wanted = stillWanted(late, mine.part, s.part);
  for (const line of lines) if (!mine.stopped && wanted.includes(line)) take(line, mine);
  beneath(() => settleJoints(mine));
  if (!mine.before || mine.stopped) return save();
  rebuild([...mine.touched]);
  const landed = JSON.stringify(s.part); // with the joints where rebuild() has put them
  draw();
  save();
  await engine.caughtUp();
  if (!going(mine)) return;
  if (report?.problems.some((p) => isError(p) && mine.touched.has(p.id))) {
    if (past.at(-1) === mine.before && JSON.stringify(s.part) === landed) {
      s.part = past.pop();
      good.clear();
      rebuild();
      draw();
      save();
      return pieceFailed(mine, 'the new version could not be built, so the earlier one was kept');
    }
    keepGood(mine);
  }
  keepModel(mine, clone(s.part));
}

// The model is held the way they hold the part, unless they turned it themselves just now.
// A side they name goes before that, but not while they are dragging.
function turnTo(side, named = false) {
  if (!building || player || viewer.dragging || ['edge', 'details', 'inside'].includes(side)) return;
  if (named) viewer.letGo();
  if (!viewer.held) viewer.look(side);
}

// A check that began by itself for the warnings of a design, so each of them counts, also those of the joints.
const mendsDesign = (mine) => isCheck(mine) && mine.unprompted && s.invented;
const everyWarning = (mine) => (mendsDesign(mine) ? engine.lookedOver() : engine.checked());

// Nobody asked for what a check changes, so one that leaves the part worse than it was is taken
// back, with its undo point. Not when the person changed the part meanwhile, or had words in
// the same request: that would be lost.
async function keepEarlier(mine) {
  const every = mendsDesign(mine);
  if (!onlyChecked(mine) || !gotWorse(mine.report, report, every)) return false;
  const own = await ownReport();
  if (mine !== turn || !onlyChecked(mine) || !gotWorse(mine.report, own, every)) return false;
  why = trace('kept', { before: faults(mine.report, every), after: faults(own, every) }, mine.first) ?? why;
  beneath(() => takeBack(mine.before, mine, 'I kept the earlier model, the new one did not hold together.'));
  return true;
}

// Whether all that is different since this request was sent is what a check nobody had words in has changed.
function onlyChecked({ task, stopped, before, said, edits: had, part, joined }) {
  return task === 'check' && !stopped && !joined && before?.features.length > 0 && !said.length && had === edits && JSON.stringify(before) === JSON.stringify(part);
}

// Keeps `from` and `to`, the part without and with what this comparison has changed so far. What
// others changed between two of its lines is in both, so it never counts as the comparison's. The same for a stand-in put in
// ahead, and for words about a sketch that a whole model may replace before they are answered.
const isNoted = (mine) => isCheck(mine) || mine === ahead || (mine.task === 'words' && Boolean(owed || mine.whole));
function noteChange(mine, was) {
  if (!isNoted(mine)) return;
  mine.from = !mine.to ? was : JSON.stringify(was) === JSON.stringify(mine.to) ? mine.from : mine.from && withoutChange(was, mine.from, mine.to);
  mine.to = clone(s.part);
}

// `mixed`: others changed the part too, so the undo points since then lose what the check did as well.
function takeBack(part, { before, from, to }, text, mixed = false) {
  const at = past.indexOf(before);
  s.part = part;
  good.clear();
  if (mixed) past = past.map((p, i) => (i > at && withoutChange(p, from, to)) || p);
  past = past.filter((p) => p !== before);
  say(text);
  s.talk.push({ who: 'claude', text });
  rebuild();
  draw();
}

// A model can build well and still look less like the part. So Claude is asked once which of the two
// matches the photos better, and the check is taken back when that is the earlier one. When others changed
// the part too, both models are built apart from the one on show, and only what the check did is taken back.
// What is made from words alone has no photos to be held against.
async function judge(check) {
  const { before, given, from, to } = check;
  if (s.invented || !isCheck(check) || check.stopped || check.said.length || !from?.features.length) return;
  const late = !onlyChecked(check) || aside.length > 0 || crew.length > 0 || s.talk.some((t) => t.who === 'person' && !check.talk.includes(t));
  const now = JSON.stringify(s.part);
  const undone = () => {
    const part = withoutChange(s.part, from, to);
    return part && JSON.stringify(part) !== JSON.stringify(s.part) ? part : null;
  };
  if (late && !undone()) return;
  const [old, made] = late ? [from, to] : [before, s.part];
  const { steps, sizes } = changedNames(old, made);
  const sent = given.find((p) => p.model);
  const photos = photosToJudge(given);
  if (!(late || sent) || !photos.length || !(steps.length || sizes.length)) return;
  const mine = (judging = { task: 'judge', late, stop: new AbortController(), held: [], errors: [], turned: new Set(), limited: new Set(), flipped: new Set(), removed: new Set(), typed: new Map(), fixed: new Set(), emptied: new Set(), sent: new Map() });
  try {
    const picture = async (part) => viewer.sheet(hasInside(part), await engine.unseen(part));
    const earlier = late ? await picture(old) : sent.blob;
    const sheet = late ? await picture(made) : await viewer.sheet(hasInside(made));
    const real = await cutToPart(photos.map((shot) => ({ shot, blob: shot.blob, text: `A photo of the real part${shot.seen ? `, ${seenAs(shot.seen)}` : ''}.` })));
    if (mine !== judging) return;
    if (earlier && sheet) {
      const pics = [
        ...real,
        { blob: earlier, text: `BEFORE. ${modelText(old)}`, model: true },
        { blob: sheet, text: `AFTER. ${modelText(made)}`, model: true },
      ];
      await send({ task: 'judge', pics, effort: 'low', mine, causes: [check.first].filter(Boolean) });
    }
  } catch (e) {
    if (mine !== judging) return;
    trace('error', { where: 'Claude', text: `${e.code ?? ''} ${e.message ?? ''}`.trim() }, mine.event);
    mine.held = [];
  }
  const better = mine.held.find((l) => ['before', 'after', 'same'].includes(l.better))?.better;
  while (better === 'before' && mine === judging && turn) await wait(RETRY); // never in the middle of another answer
  if (mine !== judging) return;
  const back = beneath(() => {
    const mixed = late || !onlyChecked(check) || JSON.stringify(s.part) !== now;
    const kept = better !== 'before' ? null : mixed ? undone() : midPhrase() ? null : before;
    if (better) why = trace('judged', { better, kept: Boolean(kept) }, mine.event) ?? why;
    if (!kept) return false;
    takeBack(kept, check, 'I kept the earlier model, it matched the pictures better.', mixed);
    dropLater(check.ask);
    if (!hollowWaits() && (!mixed || s.ask.params.some((name) => !s.part.params[name]))) setAsk(''); // it was about the model that is gone
    return true;
  });
  if (back) {
    save();
    await engine.settled();
    if (mine !== judging) return;
    keepModel(mine, s.part);
  }
  judging = null;
  sawSomething(); // looks and checks have waited for it
  checkIfWanted();
}

// The best photo of each side, as many as fit beside the two models.
function photosToJudge(given) {
  const known = knownViews();
  const views = known.length ? known : given.filter((p) => p.shot).map((p) => p.shot);
  const { others } = picturesToCheck(views);
  const sides = others.filter((v, i) => !v.seen || others.findIndex((o) => o.seen?.side === v.seen.side) === i);
  return sides.slice(0, Math.max(0, Math.min(JUDGED_SIDES, (claude.maxImages ?? MOST_PICTURES) - 2)));
}

// Makes room for something new. A late one goes on, as it leaves alone what is changed meanwhile.
function passJudge() {
  if (!judging?.late) dropJudge();
}

function dropJudge() {
  judging?.stop.abort();
  judging = null;
}

// Whether a line adds to a group they have removed whole, or needs it or its joint.
function needsRemoved({ feature, joint, tie, motion }, mine, part) {
  const thing = feature ?? joint ?? tie;
  if (thing && groupsIn(thing).some((group) => mine.emptied.has(group))) return true;
  const moved = [motion?.moves ?? []].flat().flatMap((m) => m?.together ?? [m]).map((m) => m?.joint);
  return [...[tie?.joints ?? []].flat(), ...moved].some((id) => !part.joints?.some((j) => j.id === id));
}

// The line without what would undo a change made by hand since its request was sent, or null if nothing is left of it.
// A name they typed stays however long ago that was, unless what they said since asks for another.
function asTheyLeftIt(line, mine, part = s.part) {
  if (typeof line.rename === 'string' && part.named && !(mine.naming && part.name === mine.part.name)) return null;
  if (mine.stoodIn?.has((line.feature ?? line.joint)?.id ?? line.remove)) return null; // it saw only the stand-in, which is not its to mend
  if (mine.removed.has(line.feature?.id) || (mine.emptied.size && needsRemoved(line, mine, part))) return null;
  const size = mine.fixed.has(line.param) && part.params[line.param];
  if (size && (RANK[line.source] ?? RANK.guess) >= RANK[size.source]) return null; // applyLine() keeps it from a weaker one, and shows what a ruler says
  if (line.feature) return mine.typed.size ? { ...line, feature: withTyped(line.feature, mine.typed, part) } : line;
  const tie = mine.flipped.has(line.tie?.id) && part.ties?.find((t) => t.id === line.tie.id);
  if (tie && String(tie.joints) === String(line.tie.joints)) return { ...line, tie: tiedAs(line.tie, tie) };
  const joint = line.joint && part.joints?.find((j) => j.id === line.joint.id);
  if (!joint) return line;
  const { id, axis, now, min, max } = asWritten(joint);
  return { ...line, joint: { ...line.joint, ...(mine.turned.has(id) && { now }), ...(mine.limited.has(id) && { min, max }), ...(mine.flipped.has(id) && { axis }) } };
}

// A note does not show, so it is no undo point of its own: `mine.notes` keeps the notes from before
// the answer's first one, and undoing a later change of the same answer takes its notes back too.
const take = (line, mine) => (isAhead(mine) || mine.beside ? takeOn(line, mine) : beneath(() => takeOn(line, mine)));

// Puts in a line of a full answer. One to words may come after the answers to later sentences, as those that fail are tried
// again: then it leaves alone what these have changed. A repair is sent the part with the later answers in it, so what it says of
// theirs is left out before beneath() takes them off, or it would stay behind when they are undone.
function takeSaid(line, mine, mends = false) {
  if (mine.task !== 'words') return void take(line, mine);
  const leaveOut = () => void trace('line', { line, result: 'outdated', changed: false }, mine.event);
  if (mends && changesLater(order, line, mine.sentence, mine.mends)) return leaveOut();
  const put = () => {
    const { goesIn, replaces, changes } = judgeSaid(line, mine, mends);
    if (!mends) noteHeld(mine, line, goesIn);
    const res = goesIn ? takeOn(line, mine, replaces) : leaveOut();
    const below = !mends && saidIntoSteps(line, mine);
    noteSaid(mine, res ?? (goesIn && below ? {} : null), changes); // held back by a change by hand, it still counts in the undo steps before that
  };
  if (mine.beside) put();
  else beneath(put);
}

const noteHeld = ({ heldBack }, line, goesIn) => void (goesIn ? heldBack.delete(line) : heldBack.add(line));

// A joint that it was told of makes no room for its own, unless that only stands in for an earlier sentence.
function judgeSaid(line, mine, mends = false, part = s.part, since = order) {
  const judged = judgeOrder(since, line, mine.sentence, part, mine.mends);
  const { replaces } = judged;
  const standsIn = [...standInsOf(turn?.stand), ...(ahead?.stands ?? [])].some(({ joints }) => joints.has(replaces));
  const known = mends || (!standsIn && mine.part.joints?.some((j) => j.id === replaces));
  return { ...judged, replaces: known ? null : replaces };
}

function noteSaid({ sentence }, res, changes) {
  if (!res || res.kind === 'error' || !changes.length) return;
  noted.push({ changes, sentence });
  noteOrder(order, changes, sentence);
}

function startOrder() {
  order = newOrder();
  noted = [];
}

// What the answer to these words has changed is taken out again, so it holds back no other.
function forgetOrder(said) {
  const gone = said.map((t) => numbers.get(t));
  noted = noted.filter(({ sentence }) => !gone.includes(sentence));
  order = orderOf(noted);
}

function orderOf(all) {
  const made = newOrder();
  for (const { changes, sentence } of all) noteOrder(made, changes, sentence);
  return made;
}

// A step may have the same id, so it is only looked for among the joints.
function withoutJoint(part, id) {
  const { features, ...rest } = clone(part);
  const bare = { ...rest, features: [] };
  applyLine(bare, { remove: id });
  return { ...bare, features };
}

// `replaces` is the id of a joint that makes room for the one in the line, unless that is no good.
function makeRoom(line, replaces) {
  s.part = withRoom(s.part, line, replaces);
}

function withRoom(part, line, replaces) {
  if (!part.joints?.some((j) => j.id === replaces)) return part; // giveWay() may have given it the new id
  const bare = withoutJoint(part, replaces);
  return applyLine(clone(bare), line).kind === 'error' ? part : bare;
}

// Returns how it went, or null when nothing was left of the line. For `replaces` see makeRoom().
function takeOn(given, mine, replaces = null) {
  settleTurn();
  const renamed = mine.task !== 'quick' && giveWay(given, mine);
  const line = asTheyLeftIt(mine.said.length ? given : withOwnLabel(given, s.part), mine);
  if (!line) return null;
  const before = mine.before ?? { ...clone(s.part), notes: mine.notes ?? [...s.part.notes] };
  const had = s.part.features.length;
  const old = s.part.params[line.param];
  const was = clone(s.part);
  makeRoom(line, replaces);
  const res = applySent(s.part, line, mine.sent);
  if (renamed && res.kind === 'joint') res.changed = true;
  why = trace('line', { line, result: res.kind, changed: Boolean(res.changed || res.moves), ...(res.kind === 'error' && { error: res.text }) }, mine.event) ?? why;
  const visible = res.changed && res.kind !== 'note';
  if (visible && !mine.before) beginStep(mine, before);
  else if (res.changed) mine.notes ??= before.notes;
  if (visible || res.kind === 'stop') loose = [];
  if (res.changed || res.moves) mine.repairing = false; // never cut off half applied
  if (visible || res.moves || ['say', 'stop'].includes(res.kind)) {
    mine.sentAt = null;
    drawWaited();
  }
  if (res.kind === 'error') mine.errors.push(res.text);
  if (res.kind === 'say') {
    say(res.text);
    s.talk.push({ who: 'claude', text: res.text });
  }
  if (res.kind === 'ask') mine.ask = res;
  if (res.kind === 'empty') {
    // The MODEL picture and the closer cuts have no shot, so they are passed over.
    for (const n of res.numbers) {
      const shot = current(mine.pics[n - 1]?.shot);
      if (shot && !takenOut.has(shot)) camera.drop(shot);
    }
  }
  if (res.kind === 'seen') {
    for (const { picture, ...seen } of res.pictures) {
      const shot = current(mine.pics[picture - 1]?.shot);
      if (!shot || takenOut.has(shot)) continue;
      const kept = camera.views.filter((v) => shows(shot, v));
      const said = saidSide(shot);
      for (const v of new Set([shot, ...kept])) {
        // A line sent again to settle the side may leave out the boxes; the picture is the same, so they still hold.
        const known = v.seen?.sure && v.seen.open !== undefined && !seen.sure ? v.seen : { ...(v.seen?.boxes && { boxes: v.seen.boxes }), ...seen };
        const theirs = v.seen?.said ? v.seen.side : said;
        v.seen = theirs ? { ...known, side: theirs, sure: true, said: true } : known;
      }
      if (seen.sure && !said && REMEMBERED.includes(seen.side) && rememberSide(seen.side, shot, false)) markSeen(seen.side);
      // The camera's own picture is often not kept itself, so the event names the kept side it stands for.
      trace('seen', { picture, view: (kept.includes(shot) ? shot : kept[0])?.id ?? null, ...seen }, mine.event);
      if (!seen.sure) continue;
      rec?.seen(said ?? seen.side, mine.event);
      // By the time an older picture is answered they may be holding the part another way.
      if (latest && shows(shot, latest)) turnTo(said ?? seen.side);
    }
    dropHollowAsk();
    picturesChanged();
  }
  if (res.kind === 'stop') {
    const { mend } = auto;
    dropAhead();
    if (aside.includes(mine)) stopTurn();
    else dropAside();
    auto.mend = mend;
    dropPieces();
    // The rough shape was of the same thing, so it goes as well.
    const back = owed ?? mine.before;
    if (back) {
      forgetNotes(back, s.part.forgotten);
      s.part = back;
    } else if (mine.notes) s.part.notes = mine.notes;
    good.clear();
    past = past.includes(back) ? past.slice(0, past.indexOf(back)) : past;
    dropComing(); // the words after it are asked anew
    if (owed) startOrder();
    else forgetOrder(mine.said);
    owed = null;
    toSave = [];
    checkWanted = false;
    mine.stopped = true;
    s.later = null;
    setAsk('');
    say(res.text);
    s.talk.push({ who: 'claude', text: res.text });
    rebuild();
    draw();
  }
  if (res.kind === 'param') mine.sized.add(res.name); // chosen knowing the new scale, also when it stays the same
  if (res.kind === 'joint' || res.kind === 'tie' || res.kind === 'motion') mine.slid.add(res.id);
  if (!res.changed) return res;
  if (!['check', 'quick'].includes(mine.task)) { // what a check mends needs no check of its own, and a stand-in is replaced
    const isStep = res.kind === 'feature' || (res.kind === 'remove' && s.part.features.length < had);
    if (isStep) auto.steps++;
    if (isStep || res.kind === 'param') auto.changed = true;
  }
  if (['param', 'feature', 'joint', 'tie', 'motion', 'remove'].includes(res.kind)) mine.said.forEach((t) => (t.changed = true));
  if (['feature', 'joint', 'tie'].includes(res.kind)) {
    mine.touched.add(res.id);
    mine.words?.touched?.add(res.id); // a quick answer's also count for the full request of its words
  }
  const resized = res.kind === 'param' && !res.isNew && mine.task !== 'piece' ? [res.name, ...scaleGuesses(s.part, res.name, old, scaleSide(), mine.sized, new Set([...mine.touched, ...mine.slid]))] : [];
  if (resized.length) noteScale([res.name], { [res.name]: old }, mine);
  const ghosts = res.kind === 'feature' ? [res.id] : [...new Set(resized.flatMap((name) => stepsUsing(s.part, name)))];
  if (['param', 'feature', 'joint', 'tie', 'motion', 'remove'].includes(res.kind)) {
    auto.idle = 0;
    if (mine.task !== 'piece') rebuild(ghosts); // a piece is shown whole, by landPiece()
  }
  noteChange(isAhead(mine) ? ahead : mine, was);
  intoLaterSteps(mine, was, line);
  if (mine.now) noteOwn(mine, was);
  if (visible || (mine.words ?? mine).own) noteAll(mine, was);
  draw();
  return res;
}

// The first full version of a design is shown and saved closed, unless their words ask for another pose.
const standsClosed = (mine) => mine.task === 'fill' && s.invented && !mine.given?.some((p) => p.shot) && !s.talk.some((t) => t.who === 'person' && asksToSeeOpen(t.text));

// Moves the joints that an answer turned, once it is all in, with everything tied to them.
function settleJoints(mine) {
  if (!going(mine) || mine.stopped) return;
  if (mine === turn && mine.now) takeLate([], mine, true);
  if (!(mine.before || mine.sent.size)) return;
  const before = mine.before ?? { ...clone(s.part), notes: mine.notes ?? [...s.part.notes] };
  if (standsClosed(mine)) closeSent(s.part, mine.sent, mine.stood ?? mine.part.joints);
  const was = clone(s.part);
  const moved = settleSent(s.part, mine.sent, mine.turned);
  mine.sent.clear();
  if (mine.task === 'words') settleSteps(mine);
  if (!moved) return;
  if (!mine.before) beginStep(mine, before);
  intoLaterSteps(mine, was);
  loose = [];
  mine.said.forEach((t) => (t.changed = true));
  auto.idle = 0;
  if (mine.task !== 'piece') rebuild();
  if (mine.now) noteOwn(mine, was);
  noteAll(mine, was);
  draw();
}

function stopTurn() {
  settleTurn();
  const { mend } = auto;
  loose = [];
  checkWanted = false;
  unmended = nothingLeft();
  clearTimeout(timer);
  clearTimeout(tryTimer);
  if (serverGone) {
    unblock(); // the next request finds out again
    failedTask = null;
  }
  stopAgain();
  misses = 0;
  clearTimeout(auto.timer);
  toSave = toSave.filter(({ words }) => !words.fresh && !turn?.said.includes(words));
  endQuick();
  dropComing(true);
  startOrder();
  ahead = null;
  standing = null;
  turn?.stop.abort();
  notCompared(turn);
  turn = null;
  dropAside();
  auto.mend = mend; // the check they stopped does not come back by itself
  dropJudge();
  dropPieces();
  s.talk.forEach((t) => delete t.fresh);
  shots = [];
  busy(false);
}

// Keep the conversation going without a round trip: once the asked size is
// known, ask for the next guess.
function settleAsk(name) {
  if (!s.ask.params.includes(name)) return;
  if (s.invented) return setAsk('');
  const [next] = openGuesses(s.part);
  if (next) setAsk(`Next, measure this: ${next[1].label.toLowerCase()}.`, [next[0]]);
  else setAsk('Every size is known. Turn it to show a side I have not seen.');
}

// ---------- showing ----------

// Not while they are in the box, or the letters they are typing would go.
function showName() {
  if (document.activeElement !== $('part-name')) $('part-name').value = s.part.name;
}

function drawUndo() {
  $('undo').disabled = !past.length && !canCancel();
  drawFix();
  drawSayings();
}

// One check at a time, also when it waits its turn or goes on beside words.
const drawFix = () => ($('fix').disabled = checkWanted || [turn, ...aside].some(isCheck));

// The part as a recording saves it. How far a joint is turned is only a way to look at it.
const asFiled = (part) => JSON.stringify({ ...part, joints: part.joints?.map(({ now: _, ...joint }) => joint) });
// `true` was kept by an earlier version, which did not remember the part.
const changedSinceFiled = () => typeof s.filed === 'string' && s.filed !== asFiled(s.part);

// Only recording always begins afresh, so there is nothing to tell then.
function drawStartNote() {
  $('start-note').hidden = !building || s.example || !s.part.features.length;
  const can = Boolean(rec && building && s.filed && !s.example && s.part.features.length);
  rec?.carryOn(can);
  const here = can && !rec.offersCarryOn(); // the panel has its own right after a recording
  $('carry-on-start').hidden = !here;
  const kept = changedSinceFiled() ? 'Your changes since the recording are not saved in it.' : 'The last one is saved.';
  $('start-note').textContent = s.filed ? `Start begins a new part. ${kept}${here ? ' Carry on goes on with it.' : ''}`
    : `Start goes on with ${s.part.name}. Press New part first to begin another one.`;
}

const goOnText = () => `Go on with ${lastOne.part.name || 'your last part'}`;

// They did not ask for the part that is there when the page opens, so it says what it is.
function drawLastPart() {
  $('go-on').hidden = !lastOne || s.example || stage.dataset.mode !== 'idle';
  if (lastOne) $('go-on').lastElementChild.textContent = goOnText();
  if (lastPart && (stage.dataset.mode !== 'idle' || asFiled(s.part) !== lastPart)) lastPart = null;
  $('last-tag').hidden = !lastPart || !$('rough-tag').hidden; // they stand in the same place
  if (!lastPart) return;
  const sameYear = new Date(changedAt).getFullYear() === new Date().getFullYear();
  const day = changedAt && new Date(changedAt).toLocaleDateString([], { month: 'short', day: 'numeric', ...(!sameYear && { year: 'numeric' }) });
  $('last-tag').firstElementChild.textContent = `Your last part: ${s.part.name}${day ? `, changed ${day}` : ''}`;
}

function draw() {
  showName();
  drawUndo();
  $('redo').disabled = !future.length;
  drawLooks();
  drawStopped();
  $('sample-tag').hidden = !s.example;
  drawOwn();
  $('rough-tag').hidden = !owed || !s.part.features.length;
  drawLastPart();
  $('hints').hidden = !s.example && isPart(s.part);
  drawStartNote();
  drawOther();
  $('compare').hidden = !claude || !s.part.features.length || !(camera.live || camera.views.length);
  $('units').textContent = bareUnit();
  $('units').setAttribute('aria-label', `Sizes in ${bareUnit() === 'in' ? 'inches' : 'millimetres'}. Press to change.`);
  viewer.setUnits(bareUnit());
  const marks = picked?.by === stepsAndSizes() ? picked : undefined;
  panel.draw({ part: s.part, units: bareUnit(), problems: report?.problems, faults: report?.faults, asked: askHidden() ? [] : s.ask.params, picked: marks?.sizes, plain: marks?.id ? plainRows(marks) : [], designed: s.invented, fixable: mayFix() });
  if (player) panel.pose(playedValues());
  const open = s.invented ? [] : openGuesses(s.part);
  $('save-note').hidden = !open.length;
  document.querySelector('[data-save=pieces]').hidden = !(report?.bodies > 1);
  filmButton().hidden = !canFilm();
  if (open.length) $('save-note').textContent = `Still guesses: ${open.map(([, p]) => p.label.toLowerCase()).join(', ')}.`;
}

function caption(text, partial = false) {
  $('heard').textContent = text;
  $('heard').className = partial ? 'partial' : '';
}
function tell(who, text) {
  const list = $('log');
  if (s.example || (who === 'cad' && list.lastChild?.textContent === text)) return;
  list.append(Object.assign(document.createElement('li'), { className: who, textContent: text }));
  if (list.children.length > SHOWN_LINES) list.firstChild.remove();
  scrollTalk();
}
const scrollTalk = () => ($('log').scrollTop = $('log').scrollHeight);
// The start screen shows the conversation about a part of their own, not beside the example.
function drawOwn() {
  if ($('side').hasAttribute('data-own') === !s.example) return;
  $('side').toggleAttribute('data-own', !s.example);
  scrollTalk();
}
// The conversation so far, for a part that comes back or is opened.
function showTalk() {
  $('log').replaceChildren();
  const said = s.talk.filter((t) => t.who !== 'undo' && !t.note);
  for (const { who, text } of said.slice(-SHOWN_LINES)) tell(who === 'claude' ? 'cad' : 'you', text);
}
function say(text) {
  if (text) trace('shown', { where: 'said', text }, why);
  if (text) tell('cad', text);
  if (text && text !== s.ask.text && !Object.values(WORKING).includes(text)) lastSaid = { text, spoken: text };
  clearTimeout(readTimer);
  readUntil = text ? Date.now() + Math.min(READ_MOST, Math.max(READ_LEAST, text.length * READ)) : 0;
  $('said').textContent = text;
  drawWaited();
}

// For what they asked, or what the page asks them: with Read aloud on, they may not be looking.
function sayAloud(text, spoken = text) {
  say(text);
  if (lastSaid?.text === text) lastSaid.spoken = spoken;
  speak(spoken);
}

// Whether a sentence is still being read, or a question or the way out of a broken step stands on that line.
function lineTaken() {
  const now = $('said').textContent;
  return Date.now() < readUntil || now.endsWith('?') || Boolean(refused && now === refused.text);
}

function offerLight() {
  if (offeredLight || lit() || mode !== 'live' || finishing || lineTaken()) return;
  offeredLight = true;
  say(TOO_DARK);
}

// What was just said stays until it can be read: until then only the dots show that work goes on.
function busy(on) {
  clearTimeout(readTimer);
  clearInterval(waitedTimer);
  if (on) waitedTimer = setInterval(drawWaited, 200);
  $('said').classList.toggle('busy', on);
  const left = readUntil - Date.now();
  if (on && left > 0) readTimer = setTimeout(sayWorking, left, why);
  else if (on) sayWorking(why);
  else if (saysWorking()) say('');
  drawWaited();
  $('look').disabled = on; // Compare can be pressed: it waits its turn
  drawUndo();
}

const saysWorking = () => Object.values(WORKING).includes($('said').textContent);

// Beside the line and not in it, as a screen reader announces every change of that.
function drawWaited() {
  const ms = turn?.sentAt && saysWorking() ? Date.now() - turn.sentAt : 0;
  const text = ms < SHOW_WAITED ? '' : `, ${Math.floor(ms / 1000)} s${ms < LONG_WAIT ? '' : '. This can take up to a minute'}`;
  if ($('waited').textContent !== text) $('waited').textContent = text;
  drawCancel();
}

function drawCancel() {
  const button = $('cancel');
  const on = $('said').classList.contains('busy') && cancellable().some((mine) => Date.now() - mine.askedAt >= SHOW_CANCEL);
  if (button.hidden === !on) return;
  const focused = document.activeElement === button;
  button.hidden = !on;
  if (focused) $('words').focus();
}

function workingOn({ task }) {
  if (task === 'rough' || !s.part.features.length) return WORKING.shape;
  if (task === 'words') return WORKING.words;
  const pictured = !s.invented && (camera.stream || camera.views.length);
  if (task === 'check') return pictured ? WORKING.compare : WORKING.design;
  return pictured ? WORKING.pictures : WORKING.details;
}

function sayWorking(cause) {
  const text = workingOn(turn);
  trace('shown', { where: 'said', text }, cause);
  readUntil = 0;
  $('said').textContent = text;
}

const lastingBlock = () => (serverGone && recorder?.on ? '' : blocked); // the recorder has its own sentence for that

function problem(text, retry = false) {
  const lasting = lastingBlock();
  if (text && (text !== blocked || lasting)) trace('shown', { where: 'problem', text }, why);
  passing = { text, retry };
  drawProblem();
}

const retryOffered = () => !$('problem').hidden && !$('retry').hidden;

function drawProblem() {
  const { text, retry } = passing;
  const lasting = lastingBlock();
  const shown = [lasting, text && text !== blocked ? text : trouble, s.example ? '' : unkept].filter(Boolean).join(' ');
  const line = $('problem').firstElementChild;
  $('problem').hidden = !shown;
  if (line.textContent !== shown) line.textContent = shown; // or it is read aloud again at every sentence
  $('retry').hidden = !(retry || blocked);
  drawSayings();
}

function drawOther() {
  const shown = Boolean(otherPart) && !s.example && isPart(s.part) && otherPart !== asFiled(s.part);
  $('reload').hidden = Boolean(recorder?.on || $('start').disabled); // a reload would end a recording, also one that is starting or being saved
  if (shown === !$('other-tab').hidden) return;
  if (shown) trace('shown', { where: 'other-tab', text: OTHER_TAB }, why);
  $('other-tab').firstElementChild.textContent = shown ? OTHER_TAB : '';
  $('other-tab').hidden = !shown;
}

// Nothing they show counts after Stop, so in a session with a camera no question is put to them then.
// Whether a body is hollow they can say in words, so that one is.
const asksLater = () => filming && (finishing || saving);
const askHidden = () => asksLater() && !hollowShown();

// Keeps a question with the part, and the steps it names, for when they carry on.
function keepForLater(text, params) {
  if (!s.part.features.length) return; // it asks what the part is
  const spaced = (t) => ` ${wordsOf(t).join(' ')} `;
  const steps = s.part.features.filter((f) => spaced(text).includes(spaced(stepName(f)))).map((f) => f.id);
  s.later = { text, params, steps };
}

// The check that asked it was taken back.
function dropLater(ask) {
  if (ask && s.later?.text === ask.text) s.later = null;
}

function askKept() {
  const { later } = s;
  s.later = null;
  if (!later) return;
  const open = openGuesses(s.part).map(([name]) => name);
  if (later.params.length && !later.params.some((name) => open.includes(name))) return;
  if (later.steps.every((id) => s.part.features.some((f) => f.id === id))) setAsk(later.text, later.params);
}

function setAsk(text, params = [], fromClaude = false) {
  const held = Boolean(text) && asksLater() && text !== s.hollowAsk?.text;
  if (held) keepForLater(text, params);
  else if (text && !asksLater()) s.later = null; // this one is newer
  if (!held || !hollowShown()) s.ask = { text, params };
  drawSayings();
  if (fromClaude && text) {
    s.asks = [...s.asks, text].slice(-ASKS);
    resized = null; // a number may be the answer now
  }
  if (held) {
    $('ask').hidden = !hollowShown();
    return;
  }
  if (text) trace('shown', { where: 'ask', text, params }, why);
  $('ask').hidden = !text;
  $('ask-text').textContent = text;
  if (text && !s.example) speak(text);
}

function setUnits(unit) {
  s.units = unit;
  draw();
  save();
}

const strip = new Map(); // each picture shown, and its button
function stripButton(v) {
  const b = document.createElement('button');
  const img = document.createElement('img');
  img.src = v.url;
  img.alt = '';
  b.append(img);
  b.onclick = () => openMeasure(v);
  strip.set(v, b);
  return b;
}

let scrolledTo = null; // where the person left the row, or null while it follows the newest picture
let rowWidth = 0; // as last placed: 0 while the row is hidden
function placeRow() {
  const row = $('views');
  rowWidth = row.clientWidth;
  if (!strip.size || (rowWidth && row.scrollWidth <= rowWidth)) scrolledTo = null;
  row.scrollLeft = scrolledTo ?? row.scrollWidth;
}
$('views').addEventListener('scroll', ({ target: row }) => {
  if (!rowWidth || row.clientWidth !== rowWidth) return; // moved by a new width, not by the person
  scrolledTo = row.scrollLeft + rowWidth < row.scrollWidth - 2 ? row.scrollLeft : null;
});
new ResizeObserver(placeRow).observe($('views')); // also when it is shown again, as hiding it can lose its place

// Pictures that stay keep their element, so they are not decoded again.
function drawViews(views, back = false) {
  for (const [v, b] of strip) {
    if (views.includes(v)) continue;
    b.remove();
    strip.delete(v);
  }
  views.forEach((v, i) => {
    const b = strip.get(v) ?? stripButton(v);
    b.setAttribute('aria-label', `Measure on picture ${i + 1}`);
    const there = $('views').children[i];
    if (there !== b) $('views').insertBefore(b, there ?? null);
  });
  placeRow();
  offerRemove();
  picturesChanged();
  if (!back) sawSomething(); // a reload is no reason to ask Claude
}

// ---------- speaking ----------

const wordsOf = (t) => t.toLowerCase().match(/[a-z0-9]+/g) ?? [];

const readsAloud = () => $('aloud').getAttribute('aria-pressed') === 'true';
const showAloud = (on) => $('aloud').setAttribute('aria-pressed', String(on));
function setAloud(on) {
  showAloud(on);
  store.set(`${STORE}-aloud`, on);
  if (on) speak((!askHidden() && s.ask.text) || 'I will read out what to measure next.');
  else hush();
}

function speak(text) {
  if (!readsAloud() || !globalThis.speechSynthesis) return;
  hush();
  const u = new SpeechSynthesisUtterance(text);
  const mine = { words: new Set(wordsOf(text)), until: Infinity };
  spoken = [...spoken.filter((x) => x.until > Date.now()), mine];
  u.onend = u.onerror = () => fade(mine);
  speechSynthesis.speak(u);
}
// The mic is a little behind, so the words count for a moment after the voice stops.
function fade(x) {
  x.until = Math.min(x.until, Date.now() + 1500);
}
function hush() {
  globalThis.speechSynthesis?.cancel();
  spoken.forEach(fade); // the browser reports a cut-off sentence late, or never
}
// The mic hears the page's own voice; drop phrases made of what it just said.
function echo(text) {
  const w = wordsOf(text);
  return w.length > 1 && spoken.some(({ words, until }) => Date.now() <= until && w.filter((x) => words.has(x)).length / w.length > 0.7);
}

// ---------- camera, photos, measuring ----------

const awake = createAwake();
let mode = 'idle';
function setMode(m) {
  if (m !== 'measure') mode = m;
  stage.dataset.mode = m;
  $('tools').hidden = m === 'idle' || m === 'playing' || m === 'measure';
  $('flip').hidden = m !== 'live';
  $('light').hidden = m !== 'live';
  if (mode !== 'live') setLight(false);
  $('stop').hidden = !['live', 'talk', 'photo'].includes(m) || (m === 'photo' && taping());
  $('stop').textContent = recorder && mode === 'photo' ? 'Back to start' : 'Stop';
  $('measure').hidden = m !== 'measure';
  $('skip').hidden = m !== 'playing';
  scrollTalk(); // it can't be scrolled while it is hidden
  drawSayings();
  drawLastPart();
}

// A white frame around the camera picture, for the screen to light the part with.
const lit = () => 'light' in stage.dataset;
function setLight(on) {
  stage.toggleAttribute('data-light', on);
  $('light').setAttribute('aria-pressed', String(on));
  if (on && $('said').textContent === TOO_DARK) say('');
}
function askLight(on) {
  if (on && mode !== 'live') return say('The light works while the camera is on.');
  setLight(on);
}

// With the mic alone: what they want is made from their words. `carryOn` goes on with the part on screen.
function starting(on) {
  $('start').disabled = $('talk').disabled = on;
  drawOther();
}

// Said before the first words, so that Claude waits with the right guide. Nothing waits for this.
function expectPart(real) {
  if (building) connecting.then(() => claude?.expect?.(real));
}

async function startTalk({ carryOn = false } = {}) {
  if ($('start').disabled) return;
  leaveExample();
  if (!recorder) voice.start(); // has to run inside the click
  starting(true);
  let mic;
  try {
    if (!carryOn && s.filed) newPart();
    expectPart(s.part.features.length ? !s.invented : camera.views.length > 0);
    if (recorder && building) {
      mic = await recorder.askMic();
      if (carryOn) lookAgain();
      resetRecording();
      await recorder.start({ mic, model: $('view'), redraw: viewer.redraw, onPress: pressed });
      trace('build live', { on: building });
      s.filed = false;
      rec.started();
    }
  } catch (e) {
    mic?.getTracks().forEach((t) => t.stop());
    $('idle-note').textContent = `Recording could not start: ${e.message}`;
    return;
  } finally {
    starting(false);
  }
  filming = false;
  awake.hold();
  $('idle-note').textContent = '';
  setMode('talk');
  if (recorder) voice.start();
  if (!s.part.features.length) setAsk('What should we make?');
  draw();
}

const pressed = (id, label) => (why = trace('press', { control: id, label }));

function resetRecording() {
  if (blocked) {
    unblock();
    failedTask = null;
  }
  if (building) claude?.check?.().then((code) => block({ code }));
  requests = 0;
  partsKept = 0;
  why = null;
}

// Allowing the camera reloads the page once.
const justAsked = () => Date.now() - (store.get(`${STORE}-camera`) ?? 0) < 60000;

const startAgain = (carryOn) => `press “${$(carryOn ? 'carry-on-start' : 'start').textContent}” again`;
const NO_CAMERA_NEEDED = 'A photo or “Start talking” works without a camera.';

async function startCamera({ carryOn = false } = {}) {
  leaveExample();
  expectPart(true);
  if (recorder) return startRecording(carryOn);
  if (store.get(`${STORE}-camera-ok`) || justAsked()) voice.start(); // has to run inside the click
  store.set(`${STORE}-camera`, Date.now());
  $('idle-note').textContent = 'Allow the camera, then the microphone.';
  try {
    await camera.start();
  } catch (e) {
    voice.stop();
    $('idle-note').textContent = cameraProblem(e, {
      again: startAgain(carryOn),
      refused: `The camera is not allowed yet. Allow it, then ${startAgain(carryOn)}. In the Claude phone app, open this page in your browser instead, or use a photo.`,
      without: NO_CAMERA_NEEDED,
    }) || `The camera could not start: ${e.message}`;
    return;
  }
  s.invented = false;
  awake.hold();
  store.set(`${STORE}-camera-ok`, true);
  $('still').hidden = true;
  $('idle-note').textContent = '';
  setMode('live');
  voice.start();
  if (!s.part.features.length) setAsk('Hold the part up and tell me what it is.');
  draw();
}

async function usePhotos(files, fromStart) {
  leaveExample();
  if (fromStart && s.filed) { // as Start does
    if (keepsRecorded('add the photo')) return;
    newPart();
  }
  s.invented = false;
  const unread = [];
  adding++;
  for (const file of files) {
    try {
      const shot = await camera.addPhoto(file);
      if (!camera.stream) {
        $('still').src = shot.url;
        $('still').hidden = false;
        setMode('photo');
      }
      shots.push({ shot, text: 'A photo they just added.', main: true });
    } catch {
      unread.push(file.name);
    }
  }
  adding--;
  const which = unread.length > 1 ? `${unread.length} photos could not be opened: ${unread.join(', ')}.` : `${unread} could not be opened.`;
  const failed = unread.length && `${which} Try a JPEG or PNG.`;
  if (unread.length === files.length) return problem(failed);
  if (!camera.stream) auto.checked = false;
  if (!s.part.features.length && !s.ask.text) setAsk('Tell me what it is and any size you know.');
  if (building && !claude) await connecting; // or ask() would wait for it, and clear the message after it is shown
  ask('look');
  if (failed) problem(failed);
}

// ---------- recording ----------

const rec = recorder && createRecordPanel({
  recorder,
  building: () => building,
  onBuild(on) {
    building = on;
    store.set(`${STORE}-record-only`, !on);
    trace('build live', { on }, why);
    if (!on) unblock();
    if (!on) notSaved();
    $('idle-note').textContent = '';
    layOut();
    draw();
  },
  async onDevice(id, again) {
    store.set(`${STORE}-device`, id);
    try {
      await camera.start();
      await recorder.camera(camera.stream);
      problem('');
      draw();
    } catch (e) {
      problem(cameraProblem(e, { again }) || `That camera could not start (${e.message}).`);
    }
  },
  onGuide: (text) => setAsk(text),
  onSide: (side) => turnTo(side, true),
  onListen: () => voice.start(),
  onStop: () => stopCamera(),
  onCarryOn: goOn,
  onList: drawStartNote,
});

function layOut() {
  if (!recorder) return;
  document.body.dataset.record = building ? 'live' : 'only';
  $('words').placeholder = building ? 'For example: the hole is 8 mm, 12 from the edge' : 'Or type a note';
  $('start').textContent = building ? 'Start camera' : 'Start recording';
  $('video-note').textContent = building
    ? 'Turn a real part in front of the camera and say what it is. The session is recorded.'
    : 'Turn the part around as you talk. The whole session is recorded on this computer, so the model can be worked out and fixed afterwards.';
}

// The part and its sides stay, but Stop had ended the looks, and what was taken with the last words is over.
function lookAgain() {
  clearTimeout(auto.timer);
  auto = { ...noLooks(), changed: auto.changed, together: auto.together, rest: auto.rest, mend: auto.mend, mended: auto.mended };
  shots = [];
  lately = [];
  cutOff = null;
}

// Every side this recording relies on has to be in it, so the pictures kept earlier are written into it too.
function keepSides() {
  // The camera forgets which scenes showed no part, so pictures of those go first.
  for (const [side, old] of shown) shown.set(side, old.filter((o) => camera.shows(current(o.shot))));
  named = named.filter((n) => camera.shows(n));
  camera.keepAgain();
  // One that is no longer kept has its event in the recording before this one.
  for (const { shot } of [...shown.keys()].flatMap(shownOf)) if (!camera.views.includes(shot)) shot.event = null;
  if (removed) removed.shot.event = null;
}

function tickSides() {
  for (const { seen, event } of camera.views) if (seen?.sure) rec.known(seen.side, event);
  for (const side of shown.keys()) if (shownOf(side).length) rec.known(side);
}

// A part made from words alone has nothing to show the camera, and its sizes stay choices instead of guesses to measure.
function goOn() {
  if ($('start').disabled) return;
  if (s.invented && !camera.views.length) startTalk({ carryOn: true });
  else startCamera({ carryOn: true });
}

async function startRecording(carryOn) {
  starting(true);
  $('idle-note').textContent = 'Allow this tab to be shared, then the camera and microphone.';
  let screen;
  let mic;
  try {
    if (!building) voice.prepareLocal();
    screen = await recorder.askScreen();
    auto.rest = { at: Date.now(), model: modelNow() }; // before the camera is on, as that alone can start a comparison
    await camera.start();
    awake.hold();
    mic = await recorder.askMic();
    // Each recording is of one part: a saved one is carried on only when they ask for it.
    if (!building || (s.filed && !carryOn)) newPart();
    else if (carryOn) lookAgain();
    if (s.part.features.length) {
      clearTimeout(auto.timer);
      auto.checked = false;
    }
    resetRecording();
    await recorder.start({ video: $('video'), stream: camera.stream, mic, screen, model: $('view'), redraw: viewer.redraw, onPress: pressed });
    if (s.part.features.length) keepSides();
    else {
      keepOut();
      camera.forget();
      camera.lookAnew(); // the recorder may take so long to start that the part was kept before
      forgetSides();
    }
    trace('build live', { on: building });
    s.filed = s.invented = false;
    save();
  } catch (e) {
    auto.rest = null;
    camera.stop();
    awake.release();
    for (const shared of [screen, mic]) shared?.getTracks().forEach((t) => t.stop());
    $('idle-note').textContent = cameraProblem(e, { again: startAgain(carryOn), without: building ? NO_CAMERA_NEEDED : '' })
      || `Recording could not start: ${e.message}`;
    return;
  } finally {
    starting(false);
  }
  filming = true;
  $('still').hidden = true;
  $('idle-note').textContent = '';
  setMode('live');
  rec.started(camera.stream);
  tickSides();
  voice.start();
  if (building && !s.part.features.length) setAsk('Hold the part up and tell me what it is.');
  else if (building) askKept();
  draw();
}

let filming = false; // whether the last recording has a camera
let saving = false; // from the last press of Stop until everything is on disk
const taping = () => Boolean(recorder?.on) && !saving;
const projectFile = () => ({ 'project.json': new Blob([JSON.stringify(snapshot(), null, 2)]) });
async function finishRecording() {
  saving = true;
  starting(true);
  notSaved(); // Stop was pressed twice, or Claude cannot be asked
  settleTurn();
  const half = halfDone();
  const words = half.filter((mine) => mine.said.length);
  const taken = half.filter((mine) => !mine.said.length && takeBackHalf(mine)); // nobody asked for these
  landAllEnded();
  stopTurn();
  if (taken.length) sayTakenBack();
  rec.saving();
  forgetKept(); // Stop can't be pressed again
  if (askHidden()) s.ask = { text: '', params: [] }; // or it would show after a reload
  const makeFiles = () => {
    const files = { ...projectFile(), ...(s.part.features.length && { 'model.step': engine.export(s.part, 'step'), 'model.stl': engine.export(s.part, 'stl') }) };
    s.filed = asFiled(s.part);
    save();
    return files;
  };
  // The films end now, also when it is still to be found out which model is kept.
  const made = words.length > 0 && words.reduce((before, mine) => before.then(() => takeBackIfWorse(mine)), Promise.resolve()).then(makeFiles);
  const { 'project.json': project, ...models } = made ? Object.fromEntries(['project.json', 'model.step', 'model.stl'].map((name) => [name, made.then((files) => files[name])])) : makeFiles();
  const done = await recorder.stop({ 'project.json': project }, models);
  saving = false;
  forgetKept();
  starting(false);
  if (trouble) problem((trouble = ''));
  setAsk('');
  rec.stopped(done);
  draw();
}

// Whoever closes the page while the model is being finished still has the whole recording.
async function keepSafe() {
  if ((await recorder.endFilms(projectFile())) && finishing) rec.safe();
}

// What they said last is still being modelled when they press Stop, so that is
// let finish, and is in the recording. So are the last sides they showed: those
// not studied yet get one look together. Then the model is compared with the pictures
// once, if it has changed since the last time. A design made from words alone gets the one check
// it is still due instead, if there is any warning. None of them begins when it is not expected
// to end in the time that is left. Pressing again stops at once.
let finishing = false;
const lasted = createDurations();

// After Stop the part on screen is the one the recording gets, so no other part may take its place until it is saved.
const partHeld = () => finishing || saving;
let keptSaid = '';
// Whether that is so now. Then the page says when they can do what they asked for.
function keepsRecorded(wish) {
  if (!partHeld()) return false;
  keptSaid = finishing
    ? `The recording is still being finished. Press Stop again to end it now, then ${wish}.`
    : `The recording is still being saved. Wait a moment, then ${wish}.`;
  say(keptSaid);
  return true;
}
function forgetKept() {
  if (keptSaid && $('said').textContent === keptSaid) say('');
  keptSaid = '';
}

// A request that failed for good leaves nothing to wait for but the turn, which may be the answer to another sentence.
const behind = () => building && (turn || ((!failedTask || againTimer) && (aside.length || judging || crew.length || owed || s.talk.some(isWaiting))));
const unseen = () => building && claude && !failedTask && s.part.features.length > 0 && camera.views.some((v) => !v.sent);
// What whoever pressed Stop is waiting for now.
function lastWork() {
  const mine = turn ?? aside[0];
  if (!mine) return judging ? WORKING.compare : crew.length ? WORKING.details : WORKING.words;
  const text = workingOn(mine);
  return text === WORKING.pictures ? 'Studying the last sides' : text;
}
async function catchUp(lastWords) {
  if (finishing) return (finishing = false);
  finishing = true;
  if (!owed) clearTimeout(auto.timer);
  auto.over = auto.checked = true; // nothing new is started
  rec.finishing();
  if (askHidden() && s.ask.text) {
    hush();
    setAsk(s.ask.text, s.ask.params);
    draw();
  }
  const end = Date.now() + LONGEST_WAIT;
  const left = () => end - Date.now();
  let looking = false; // whether the engine is still looking a design over
  const showWait = () => finishing && (looking || behind()) && rec.waiting(looking ? WORKING.design : lastWork(), left());
  showWait();
  const shown = setInterval(showWait, 200);
  await lastWords;
  if (finishing && building) keepSafe();
  const settled = async () => {
    while (finishing && behind() && left() > 0) await wait(150);
  };
  await settled();
  if (finishing && !behind() && unseen() && lasted.fits('look', left())) {
    ask('look', true);
    await settled();
  }
  if (finishing && !behind() && building && claude && !failedTask && auto.changed && comparable() && lasted.fits('check', left())) {
    ask('check', true);
    await settled();
  }
  const mends = () => finishing && !behind() && mendOwed() && lasted.fits('check', left());
  if (mends()) {
    looking = true;
    engine.lookedOver().finally(() => (looking = false));
    while (finishing && looking && left() > 0) await wait(50);
    looking = false;
    if (mends() && toMend()) {
      ask('check', true);
      await settled();
    }
  }
  clearInterval(shown);
  if (!finishing) return true; // the second press is doing the rest
  if (givenUp.size && !blocked) problem([...givenUp.values()].at(-1), true); // a later request took it off the screen
  return (finishing = false);
}

async function stopCamera() {
  if (saving) return;
  endQuick();
  const waited = Boolean(againTimer) && s.talk.some((t) => t.fresh);
  triedLast = new Set(waited ? s.talk.filter((t) => t.fresh && tried.has(t) && !onItsWay(t)) : []);
  givenUp = new Map();
  stopAgain(); // so the sides not studied yet still get their last look
  if (waited) schedule();
  else if (owed) sawSomething();
  if (checkWanted) say('');
  checkWanted = false;
  drawUndo();
  const lastWords = voice.stop();
  if (recorder?.on && (await catchUp(lastWords))) return;
  if (recorder?.on) finishRecording();
  camera.stop();
  awake.release();
  showStart();
}

function showStart(m = 'idle') {
  $('still').src = 'example/1.jpg';
  $('still').hidden = false;
  setMode(m);
  draw();
}

// On this computer, where Stop belongs to the recording. A recording being saved is left to finish.
// One that is still running goes on listening, as only its own Stop ends it.
function leavePhoto() {
  if (stage.dataset.mode === 'measure') measure.close();
  if (taping()) return showStart('talk');
  voice.stop();
  showStart();
}

// Said out loud. Without a recording the photo's own screen stays.
function nextPart() {
  if (!newPartAsked()) return;
  if (taping() && mode === 'photo') leavePhoto();
}

let frozen = null;
async function freezePicture() {
  const shot = (await camera.grab()) ?? camera.views.at(-1);
  if (shot) openMeasure(shot);
  else say('There is no picture to measure on yet.');
}
async function openMeasure(shot) {
  frozen = shot;
  offerRemove();
  if (!knownTyped) $('known').value = bareUnit() === 'in' ? '1 in' : '10 mm';
  setMode('measure');
  await measure.open(shot.blob);
  readKnown();
  const sizes = [...s.ask.params.map((n) => s.part.params[n]), ...openGuesses(s.part).map(([, p]) => p)];
  $('measured-name').value = sizes.find((p) => p && isLength(p))?.label ?? '';
  $('name-problem').hidden = true;
}
function closeMeasure() {
  measure.close();
  setMode(mode);
}
// The camera may let go of the open picture by itself, for a sharper one of that side.
function offerRemove() {
  $('remove-picture').hidden = !camera.views.includes(frozen);
}
// The model stays as it is: Undo takes back what the picture caused.
function removePicture() {
  const shot = frozen;
  closeMeasure();
  keepOut();
  // Those of the same scene that were not kept go with it, as nothing else can take them out.
  const goes = (o) => o.shot === shot || (!camera.views.includes(o.shot) && samePicture(o.shot, shot));
  const sides = [...shown.keys()].flatMap((side) => shownOf(side).filter(goes).map((o) => ({ ...o, side })));
  removed = { shot, sides, at: camera.views.indexOf(shot), last: false, timer: setTimeout(keepOut, BRING_BACK) };
  $('bring-back').hidden = false;
  takenOut.add(shot);
  for (const side of shown.keys()) shown.set(side, shownOf(side).filter((o) => !goes(o)));
  camera.remove(shot);
  shots = shots.filter((p) => current(p.shot) !== shot);
  lately = lately.filter((p) => current(p.shot) !== shot);
  if (current(latest) === shot) latest = null;
  say('Picture removed.');
  if (mode === 'photo' && $('still').src === shot.url) {
    const left = camera.views.at(-1);
    if (!left) {
      removed.last = true;
      return leavePhoto();
    }
    $('still').src = left.url;
  }
  draw();
}
// The picture they took out can no longer be brought back.
function keepOut() {
  clearTimeout(removed?.timer);
  removed = null;
  $('bring-back').hidden = true;
}
function returnRemoved() {
  const { shot, sides, at, last } = removed;
  keepOut();
  takenOut.delete(shot);
  for (const o of sides) rememberSide(o.side, o.shot, o.said);
  camera.putBack([shot], at);
  if (last && ['idle', 'talk'].includes(mode)) setMode('photo');
  showNewest();
  say('Put it back.');
  if (!shot.sent) sawSomething(); // it went before Claude had it
  draw();
}

let reading = null; // { value, unit }
let ruler = null; // the distance between the white marks, or null while it is not understood
let knownTyped = false; // what they typed for it stays for the next pictures
function readKnown() {
  const r = typedSize($('known').value, { decimalComma: true });
  ruler = r?.value > 0 && r.unit !== 'deg' ? { value: r.value, unit: r.unit ?? 'mm' } : null;
  $('known').setAttribute('aria-invalid', String(!ruler));
  $('known-problem').hidden = Boolean(ruler);
  measure.setKnown(ruler && toBase(ruler.value, ruler.unit));
}
// `placed` says which marks were dragged into place, or is null while the picture is still opening.
function drawReading(mm, placed) {
  reading = mm === null ? null : ruler.unit === 'in' ? { value: +(mm / 25.4).toFixed(2), unit: 'in' } : { value: +mm.toFixed(1), unit: 'mm' };
  $('reading').textContent = reading ? `${reading.value} ${reading.unit}` : '';
  $('use-reading').disabled = !reading?.value;
  const todo = !placed ? '' : !placed.ruler ? 'Drag the white marks onto two ruler lines' : !placed.part ? 'Drag the orange marks to both ends of what you measure' : '';
  $('marks-todo').textContent = todo;
  $('across').hidden = Boolean(todo);
}
function refuseName(why) {
  $('name-problem').textContent = why;
  $('name-problem').hidden = false;
  $('measured-name').focus();
}
function useReading() {
  const name = $('measured-name').value.trim();
  if (!reading?.value) return;
  if (!name) return refuseName('Say what this is, such as slot width');
  const named = Object.entries(s.part.params).filter(([, p]) => p.label.toLowerCase() === name.toLowerCase());
  const hit = named.find(([, p]) => isLength(p));
  if (named.length && !hit) return refuseName(`${named[0][1].label} is not a length, so it can't be measured here. Type it in the list of sizes.`);
  closeMeasure();
  if (!hit) return heard(`I measured the ${name}: ${reading.value} ${reading.unit}.`, { picture: frozen, via: 'measured' });
  // They measured it on purpose, so it replaces whatever was there.
  const scaled = setSize(hit[0], () => {
    s.part.params[hit[0]] = { label: hit[1].label, value: reading.value, unit: reading.unit, source: 'tap' };
  });
  s.talk.push({ who: 'person', text: `${hit[1].label} measures ${reading.value} ${reading.unit}.`, size: [hit[0]], note: true });
  say(`${hit[1].label} is ${reading.value} ${reading.unit}.${scaled}`);
  settleAsk(hit[0]);
  save();
}

// ---------- the example ----------

function showExample() {
  s = { ...fresh(), example: true };
  good.clear();
  for (const beat of EXAMPLE) for (const line of beat.lines) applyLine(s.part, line);
  rebuild();
  draw();
}

async function playExample() {
  stopTurn();
  toSave = [];
  keepOut();
  if (!s.example && (hasWork(s.part) || s.talk.length)) shelved = { s, past, future, cleared };
  s = { ...fresh(), example: true };
  drawProblem();
  [past, future, cleared] = [[], [], []];
  good.clear();
  rebuild();
  draw();
  const me = ++playing;
  const on = () => me === playing;
  setMode('playing');
  $('still').hidden = false;
  await engine.settled();
  for (const [i, beat] of EXAMPLE.entries()) {
    if (!on()) return;
    $('still').src = `example/${i + 1}.jpg`;
    await wait(500);
    const w = beat.said.split(' ');
    for (let k = 1; k <= w.length && on(); k++) {
      caption(w.slice(0, k).join(' '), k < w.length);
      await wait(150);
    }
    $('said').classList.add('busy');
    await wait(500);
    for (const line of beat.lines) {
      if (!on()) break;
      const res = applyLine(s.part, line);
      if (res.kind === 'say') say(res.text);
      if (res.kind === 'ask') setAsk(res.text, res.params);
      if (res.changed && s.part.features.length) rebuild(res.kind === 'feature' ? [res.id] : stepsUsing(s.part, res.name ?? ''));
      draw();
      await wait(res.kind === 'feature' ? 700 : 220);
    }
    $('said').classList.remove('busy');
    await wait(1700);
  }
  if (on()) endExample();
}
function endExample() {
  playing++;
  $('said').classList.remove('busy');
  caption('');
  say('');
  setAsk('');
  $('still').src = 'example/1.jpg';
  setMode('idle');
  if (shelved) unshelve();
  else if (lastOne) showEmpty();
  else showExample();
}

// ---------- the last part, in a new tab ----------

const canOffer = (kept) => !kept?.example && hasSteps(kept?.part);
// Another tab may have changed it since, or have emptied the storage.
function lastStored() {
  const kept = store.get(STORE);
  return canOffer(kept) ? kept : lastOne;
}

function offerLast(kept) {
  lastOne = kept;
  inStore = asFiled(kept.part);
  const small = store.get(PICTURE_STORE);
  const picture = $('go-on').firstElementChild;
  picture.hidden = !kept.time || small?.time !== kept.time;
  if (!picture.hidden) picture.src = small.image;
}

function showEmpty() {
  s = { ...fresh(), units: lastOne.units ?? null };
  good.clear();
  rebuild();
  draw();
}

function showKept(kept) {
  const { mark: _, pictures: __, time, ...state } = kept;
  lastOne = otherPart = null;
  s = { ...fresh(), ...state };
  changedAt = time;
  if (hasSteps(s.part)) lastPart = asFiled(s.part);
  thisTab.keepsPart(hasBegun());
  pictured = store.get(PICTURE_STORE)?.time;
  if (pictured !== changedAt) pictureSoon();
  showTalk();
  loadPictures(kept.part);
  setAsk(s.ask.text, s.ask.params);
  rebuild();
  showKeptMesh();
  draw();
}

function goOnWithLast() {
  if (mode === 'playing') endExample();
  if (keepsRecorded('open the last part')) return;
  newPart(); // forgets what the camera saw on the empty page
  offerLast(lastStored());
  loadSteps(lastOne);
  showKept(lastOne);
  if (building && claude) sendWaiting();
}

// Something new is about to take its place in the browser's storage.
function leaveLast() {
  const kept = lastStored();
  lastOne = null;
  store.set(UNDO_STORE, null); // they are replaced too, and their room may be needed for the list
  inStore = listEarlier(kept) ? asFiled(kept.part) : null; // without room for the list, keepOther() makes it an undo step
  drawLastPart();
}

function pictureSoon() {
  clearTimeout(pictureTimer);
  pictureTimer = setTimeout(keepPicture, PICTURE_REST);
}

// Only of the part as it is stored, which another tab may have replaced, and as the view shows it.
function keepPicture() {
  if (lastOne || s.example || !changedAt || !hasSteps(s.part)) return;
  if (engine.busy() || player || viewer.dragging || document.querySelector('#joints [type=range]:active')) return pictureSoon();
  if (store.get(STORE)?.time !== changedAt || JSON.stringify([built?.features, built?.params]) !== stepsAndSizes()) return;
  const image = viewer.thumbnail(PICTURE_MOST);
  if (image) store.set(PICTURE_STORE, { time: changedAt, image });
  pictured = changedAt; // without room for it, the next change tries again
}

// ---------- keeping and saving ----------

const snapshot = () => ({ ...s, talk: talkToKeep(s.talk).map(({ who, text, note }) => ({ who, text, note })) });
// The same for this page after a reload, which still sends what was not answered. A file never holds that mark, or opening it would send old words.
const linesForReload = (talk) => talkToKeep(talk).map((t) => ({ who: t.who, text: t.text, note: t.note, ...(t.fresh && !isIn(t) && { fresh: true, clicked: t.clicked, others: t.others }), ...(t.id && { id: t.id }) }));
const forReload = () => ({ ...s, talk: linesForReload(s.talk), time: changedAt });

// A part that another tab saved since is about to be replaced by this tab's, so it becomes an undo step.
function keepOther() {
  const part = store.get(STORE)?.part;
  const filed = part && asFiled(part);
  if (!filed || filed === inStore) return;
  inStore = filed;
  if (!isPart(part) || filed === asFiled(s.part)) return;
  // Below the steps of answers still being worked in, which may be taken back as they are.
  const open = [owed, ahead?.before, ...inFlight().flatMap((r) => [r.before, r.since])].map((p) => past.indexOf(p)).filter((i) => i >= 0);
  past.splice(Math.min(past.length, ...open), 0, { ...emptyPart(), ...part });
  drawUndo();
}

const NO_ROOM = 'This browser has no room to keep your model. Save the project from the Save menu before you close or reload the page.';

function save() {
  if (s.example) return;
  if (lastOne) {
    if (!hasWork(s.part) && !hasBegun()) return;
    leaveLast();
  }
  keepOther();
  if (asFiled(s.part) !== inStore) changedAt = Date.now();
  picturesChanged(); // undo and a new recording forget what was seen in them
  const steps = [...past.slice(-KEPT_UNDOS), null, ...future]; // null: where the redo steps begin
  let changed = steps.length !== stored.length || steps.some((p, i) => p !== stored[i]);
  if (changed) mark = newMark();
  const savePart = () => store.set(STORE, { ...forReload(), mark, pictures: picturesOf });
  if (!savePart()) {
    // The part comes first, so the steps make room for it.
    store.set(UNDO_STORE, null);
    stored = [];
    if (!savePart() && !earlierParts.makeRoom(savePart)) return cannotKeep(NO_ROOM);
    changed = true;
  }
  cannotKeep('');
  thisTab.keepsPart(hasBegun());
  inStore = asFiled(s.part);
  otherPart = null;
  drawOther();
  if (pictured !== changedAt) {
    store.remove(PICTURE_STORE); // it shows the part as it was, or one that is gone
    pictureSoon();
  }
  if (!changed) return;
  stored = steps;
  saveSteps();
}

function cannotKeep(text) {
  if (text && !unkept) trace('shown', { where: 'problem', text }, why);
  unkept = text;
  drawProblem();
}

// What was put away with the steps that are kept, each with the place of its step. Its pictures do not outlast a reload.
function clearedForReload(steps) {
  return cleared.flatMap((c) => {
    const undone = steps.future.includes(c.blank);
    const at = undone ? steps.future.indexOf(c.blank) : steps.past.indexOf(c.part);
    if (at < 0) return [];
    const { opened, talk, asks, ask, later, filed, units, invented, hollowAsk, since } = c;
    const after = undone && since && { talk: linesForReload(since.talk), invented: since.invented, hollowAsk: since.hollowAsk };
    return { at, undone, opened, talk: linesForReload(talk), asks, ask, later, filed, units, invented, hollowAsk, ...(after && { since: after }) };
  });
}

// The code tells steps and lines apart by identity, so a line that is in several lists becomes one again.
function clearedFrom(steps, talk) {
  const lines = new Map(talk.filter((t) => t.id).map((t) => [t.id, t]));
  const joined = (list) => list.map((t) => {
    if (!t.id) return t;
    if (!lines.has(t.id)) lines.set(t.id, t);
    return lines.get(t.id);
  });
  return (steps.cleared ?? []).map(({ at, undone, since, ...c }) => ({
    ...c,
    talk: joined(c.talk),
    ...(undone ? { blank: steps.future[at] } : { part: steps.past[at] }),
    ...(since && { since: { ...since, talk: joined(since.talk), views: [], picturesOf: newMark() } }),
    shown: new Map(), named: [], pictures: [], picturesOf: newMark(),
  }));
}

function saveSteps() {
  const steps = { mark, past: past.slice(-KEPT_UNDOS), future: [...future] };
  while (!store.set(UNDO_STORE, { ...steps, cleared: clearedForReload(steps) })) {
    const longer = steps.past.length < steps.future.length ? steps.future : steps.past;
    if (!longer.length) return;
    longer.shift(); // the one furthest from the part as it is now
  }
}

// Only the steps that led to this very part: another tab may have saved a different one since.
function loadSteps({ part, talk = [] }) {
  const saved = store.get(STORE);
  const steps = store.get(UNDO_STORE);
  if (!steps || steps.mark !== saved?.mark || JSON.stringify(saved.part) !== JSON.stringify(part)) return;
  ({ past, future } = steps);
  cleared = clearedFrom(steps, talk);
}

// And only the pictures of this very part, unless another one was begun while they were read.
async function loadPictures(part) {
  const saved = store.get(STORE);
  if (!saved?.pictures || JSON.stringify(saved.part) !== JSON.stringify(part)) return;
  picturesOf = saved.pictures;
  const shots = await keptPictures.read(picturesOf);
  if (picturesOf !== saved.pictures) return;
  camera.putBack(shots);
  draw();
}
globalThis.claude?.hot?.snapshot?.(() => {
  settleTurn();
  return forReload();
});
addEventListener('pagehide', settleTurn);
document.addEventListener('visibilitychange', () => document.hidden && settleTurn());

// Names at most three things: "the lid, the rim, the arm and 2 more".
function namesOf(things) {
  const names = things.slice(0, 3).map((name) => `the ${name}`);
  if (things.length > 3) names.push(`${things.length - 3} more`);
  const last = names.pop();
  return names.length ? `${names.join(', ')} and ${last}` : last;
}

// The names of some steps out of all `features`: a group of which every step is among them counts as one thing.
function thingsIn(steps, features) {
  const whole = (f) => f.group && features.every((x) => x.group !== f.group || steps.includes(x));
  return [...new Set(steps.map((f) => (whole(f) ? f.group.replaceAll('_', ' ') : nameInside(f))))];
}

const hiddenThings = (steps = s.part.features) => thingsIn(steps.filter((f) => f.off), s.part.features);

// What a STEP, STL, 3MF or GLB file or a film made now will lack, as the end of the sentence that says it is saved.
// A file with only one piece has the `steps` of that piece, none of them hidden.
function lacking(steps = s.part.features.filter((f) => !f.off), hidden = hiddenThings(), problems = report?.problems) {
  const failed = steps.filter((f) => problems?.some((p) => isError(p) && p.id === f.id));
  const reasons = [];
  if (failed.length) reasons.push(`${namesOf(failed.map(nameInside))}, which could not be built`);
  if (hidden.length) reasons.push(`${namesOf(hidden)}, which ${hidden.length > 1 ? 'are' : 'is'} hidden`);
  return reasons.length ? ` without ${reasons.join(', and ')}` : '';
}

const TO_CHECK = {
  overlap: ' Some pieces run into each other, so check them before you print.',
  loose: ' Part of it does not touch the rest, so check it before you print.',
  floating: ' A piece hangs in the air, so check it before you print.',
  tight: ' Two moving pieces have no room between them, so they may stick when printed.',
};

// The kinds of fault to check before printing a file made now. One with only the `steps` of a piece has just the faults of groups that are wholly in it.
// `apart` is for a file that holds each piece by itself, where a gap between two of them does not matter.
function toCheck(steps = null, toPrint = false, apart = false) {
  if (engine.busy()) return []; // the report is still on the part before the last change
  const inFile = (group) => !steps || s.part.features.every((f) => (f.group ?? '') !== group || (!f.off && steps.some(({ id }) => id === f.id)));
  const leftOut = (group) => toPrint && onlyBought(s.part.features.filter((f) => (f.group ?? '') === group && !f.off), s.part);
  const printed = (groups) => groups.some((group) => !leftOut(group));
  const bodies = [...new Set(s.part.features.filter((f) => !f.off && isBody(f)).map((f) => f.group ?? ''))];
  // Pieces that hang together float as one, so it matters when any of them is printed with any of the rest.
  const floats = ({ groups }) => !steps && !apart && printed(groups) && printed(bodies.filter((group) => !groups.includes(group)));
  const matters = (p) => (p.kind === 'floating' ? floats(p) : p.groups.every((group) => inFile(group) && !leftOut(group)));
  return Object.keys(TO_CHECK).filter((kind) => report?.problems.some((p) => p.kind === kind && matters(p)));
}

// The sentences for these kinds of fault, each once. A loose part and a floating piece sound the same, so only the first is told.
// Pieces that run into each other have no room either, so then that is all that is told of it.
const TOLD_BY = { floating: 'loose', tight: 'overlap' };
const checkText = (kinds) => Object.keys(TO_CHECK)
  .filter((kind) => kinds.includes(kind) && !kinds.includes(TOLD_BY[kind]))
  .map((kind) => TO_CHECK[kind]).join('');

// The part without its hidden steps and the joints of hidden pieces, to tell which guesses are in what is left.
function withoutHidden(part) {
  const features = part.features.filter((f) => !f.off);
  return { ...part, features, joints: (part.joints ?? []).filter((j) => features.some((f) => f.group === j.group)), ties: [] };
}

// Why a file made now should be saved again later, or nothing when all they asked for is in it.
function notInYet() {
  if (owed && hasSteps(s.part)) return ' It is still the rough shape, so save it again when the details are in.';
  return unanswered().length ? ' What you asked for last is not in it yet, so save it again in a moment.' : '';
}

const ALL_HIDDEN = 'Everything is hidden, so there is nothing to save. Say "show everything" first.';
const allHidden = (format) => format !== 'json' && hasSteps(s.part) && s.part.features.every((f) => f.off); // a project keeps what is hidden

const filmButton = () => document.querySelector('[data-save=film]');
const canFilm = () => placedJoints(s.part).some((j) => j.max > j.min);
let filmStop = null; // the AbortController of the film that is being made, while it can still be cancelled
function holdFilm(stop) {
  filmButton().disabled = Boolean(stop);
  mayCancel(stop);
  drawSayings();
}
function mayCancel(stop) {
  filmStop = stop;
  $('cancel-film').hidden = !stop;
}

// The Animation button comes back when the film has really stopped, a moment later.
const FILM_CANCELLED = 'The film was not saved.';
function cancelFilm() {
  filmStop.abort(Object.assign(new Error(FILM_CANCELLED), { code: 'cancelled' }));
  mayCancel(null);
  say(FILM_CANCELLED);
}

// Films one full round of everything that moves in the part, seen from where the 3D view looks now.
async function filmPart(part, onProgress, signal) {
  signal.throwIfAborted();
  const cancelled = new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason), { once: true }));
  cancelled.catch(() => {}); // once the film is begun, filmOf() tells it
  const { pieces, springs, mechanism, moments } = await Promise.race([engine.export(part, 'moving'), cancelled]);
  const seconds = moments.at(-1).t;
  if (!seconds) throw new Error('no piece of it can move');
  const movie = viewer.movie(pieces, mechanism, moments, { width: 1280, height: 720, springs });
  try {
    return await filmOf(movie.canvas, movie.drawAt, seconds, { fps: 30, onProgress, signal });
  } finally {
    movie.dispose();
  }
}

const NOTHING_YET = 'There is nothing to save yet.';
// The empty page may offer their last part, which is likely the one they want to save.
const nothingYet = () => ($('go-on').hidden ? NOTHING_YET : `${NOTHING_YET} “${goOnText()}” brings that part back, so that it can be saved.`);

// Says this, and then takes a kind of file alone as the answer, for the whole part or only the `piece` of that name, or of a list of names, or all but { except: names }.
function askWhichFile(words, piece = null) {
  whichFile = Date.now() + WHICH_FILE;
  whichPiece = piece;
  sayAloud(words);
}

function refuseFile(answer) {
  if (hasSteps(s.part)) askWhichFile(answer);
  else say(nothingYet());
}

const namesSaid = (piece) => [piece.except ?? piece].flat();

// A printer needs the pieces apart, so a whole part to print, or several pieces of it, is saved with them side by side. A 3MF has them so anyway.
const countOf = (piece) => new Set(aloneNamed(piece, s.part)?.shown.map((f) => f.group ?? '')).size;
const kindToSave = (format, piece, toPrint) => (toPrint && format !== '3mf' && (piece ? countOf(piece) : report?.bodies) > 1 ? 'pieces' : format);

// Saves what was asked for in words, or only the `piece`, as in askWhichFile(). The menu is closed then, so the page says how it went.
// The page cannot start a printer, so for a file `toPrint` it says where to open it.
async function saveAloud(asked, piece = null, toPrint = false) {
  if (toPrint && engine.busy()) {
    say('Preparing the file.');
    await engine.settled(); // a change said just before may add or remove a piece
  } else if (early && asked !== 'json') {
    say('Preparing the file.');
    await early.over; // nobody knows yet how many pieces it has
  }
  const format = kindToSave(asked, piece, toPrint);
  if (!hasSteps(s.part)) return say(nothingYet());
  const gone = piece && namesSaid(piece).find((name) => !aloneNamed(name, s.part));
  if (gone) return say(piece.except ? `There is no ${gone} to leave out any more.` : `There is no ${gone} to save any more.`);
  if (piece?.except && !aloneNamed(piece, s.part).shown.length) return say(`Without ${theNames(piece.except)} nothing is left to save.`);
  if (!format || (piece && !PIECE_FILES.includes(asked))) {
    return askWhichFile(piece ? 'Say which: STEP, STL, 3MF or GLB.' : 'Say which: STEP, STL, 3MF, GLB or project.', piece);
  }
  const reason = whyNoFile(format, piece);
  if (reason) return say(reason);
  say(format === 'film' ? PREPARING_FILM : 'Preparing the file.');
  await saveFile(format, true, piece, toPrint);
}

const TO_PRINT = ['stl', 'pieces', '3mf']; // the kinds of file that leave out what is bought
const EACH_APART = ['pieces', '3mf']; // those that hold each piece by itself

// What to say when all that a file for printing would hold is bought, or nothing.
function allBought(format, piece = null) {
  if (!TO_PRINT.includes(format)) return '';
  const { steps, part } = (piece && pieceAlone(piece, s.part)) || { steps: s.part.features.filter((f) => !f.off), part: s.part };
  if (!onlyBought(steps, part)) return '';
  if (!piece) return 'All of it is bought, so there is nothing to print.';
  if (piece.except) return `All but ${theNames(piece.except)} is bought, so there is nothing to print.`;
  const names = namesSaid(piece);
  return `T${theNames(names).slice(1)} ${areMany(names) ? 'are bought parts' : 'is a bought part'}, so there is nothing to print.`;
}

// What a file for printing left out, with a space before it. `from` names the file when there are more.
const leftOutText = (bought, from = '') => (bought?.length ? ` Left out${from}, to buy: ${toBuy(bought)}.` : '');

// Why this kind of file cannot be made of the part now, or nothing when it can.
function whyNoFile(format, piece = null) {
  if (!piece && allHidden(format)) return ALL_HIDDEN;
  const bought = allBought(format, piece);
  if (bought) return bought;
  if (format === 'pieces' && !piece && !(report?.bodies > 1)) return 'It is one piece, so save it as an STL.';
  if (format === 'film' && !canFilm()) return 'No piece of it can move, so there is no film to save.';
  if (format === 'film' && filmButton().disabled) return 'The film is already being made.';
  return '';
}

const PREPARING_FILM = 'Preparing the film.'; // its own words, so that its progress never covers what is said about another file
const PREPARING_FILES = 'Preparing the files.';
const FILE_TITLES = { step: 'the STEP', stl: 'the STL', '3mf': 'the 3MF', glb: 'the GLB', json: 'the project', pieces: 'the pieces side by side', film: 'the film' };
const OPEN_TO_PRINT = "To print it, open this file in your printer's own program.";
const FILE_LIST = new Intl.ListFormat('en-GB'); // "a, b and c"
const PIECES_TOGETHER = ' The pieces are side by side in one file.'; // "separately" may suggest several files
let filesInMaking = 0;
let lastSaved = ''; // the name of the last file that the browser got from this page

// Saves several kinds of file asked for in one sentence, one after the other, and says how all of them went at the end.
async function saveAllAloud(formats) {
  if (!hasSteps(s.part)) return say(nothingYet());
  whichFile = 0;
  if (early) {
    say(PREPARING_FILES);
    await early.over;
  }
  const reasons = new Set(formats.map((format) => whyNoFile(format)).filter(Boolean));
  const files = formats.filter((format) => !whyNoFile(format)).map((format) => fileNow(format, true));
  if (!files.length) return say([...reasons].join(' '));
  const film = files.find(({ format }) => format === 'film');
  if (film) holdFilm((film.stop = new AbortController())); // no second one while the other files are made
  const note = $('save-result');
  note.hidden = false;
  note.textContent = 'Preparing the files';
  say(PREPARING_FILES);
  filesInMaking++;
  const saved = [];
  const failed = [];
  for (const file of files) {
    try {
      saved.push({ ...file, ...(await writeFile(file, PREPARING_FILES)) });
    } catch (e) {
      const title = FILE_TITLES[file.format];
      failed.push(['declined', 'cancelled'].includes(e.code) ? `did not save ${title}` : `could not save ${title}: ${e.message || e.code}`);
    }
  }
  const alike = Map.groupBy(saved, ({ what }) => what); // a project lacks nothing, while the other files may
  const names = [...alike].map(([what, some]) => `${FILE_LIST.format(some.map(({ filename }) => filename))}${what}`).join(', and ');
  const went = [names && `saved ${names}`, failed.join(', and ')].filter(Boolean).join(', but ');
  const guesses = saved.find((file) => file.guesses)?.guesses;
  const other = saved.map((file) => `${file.other}${file.format === 'pieces' && file.pieces > 1 ? PIECES_TOGETHER : ''}`).join('');
  const room = saved.filter(({ box }) => box).map(({ box, filename }) => ` ${roomSaid(box, bareUnit(), saved.length > 1 ? filename : 'It')}`).join('');
  const printed = saved.filter(({ bought }) => bought?.length);
  const leftOut = leftOutText(printed[0]?.bought, ` of ${FILE_LIST.format(printed.map(({ filename }) => filename))}`);
  const later = saved[0]?.later ?? '';
  const check = checkText(saved.flatMap((file) => file.check));
  const text = `${went[0].toUpperCase()}${went.slice(1)}.${other}${room}${leftOut}${[...reasons, guesses].filter(Boolean).map((more) => ` ${more}`).join('')}${later}${check}`;
  note.textContent = text;
  say(text);
  filesInMaking--;
  hideOldResult();
}

// All that a file needs from the part as it is now, as the part may change before and while the file is made.
function fileNow(format, aloud, piece = null, toPrint = false) {
  settleTurn();
  const alone = piece && pieceAlone(piece, s.part);
  const part = alone?.part ?? clone(s.part);
  return {
    format,
    piece,
    toPrint,
    part,
    steps: alone?.steps,
    unseen: alone?.steps.some(({ id }) => s.part.features.some((f) => f.id === id && f.off)), // nobody knows yet whether those can be built
    without: format === 'json' ? '' : alone ? lacking(alone.steps, piece.except ? hiddenThings(aloneNamed(piece.except, s.part).rest) : []) : lacking(),
    // The menu shows the guesses, but it is closed when a file is asked for in words.
    guesses: aloud && !s.invented && !['json', 'film'].includes(format) ? guessesText(alone ? withoutHidden(part) : part) : '',
    later: notInYet(),
    check: ['json', 'film', 'glb'].includes(format) ? [] : toCheck(alone?.steps, TO_PRINT.includes(format), EACH_APART.includes(format)),
    ...(format === 'json' && { project: { ...snapshot(), part }, views: [...camera.views] }),
  };
}

// Makes the file and hands it to the browser. `line` is what the page said when it began, which the progress of a film may replace.
async function writeFile({ format, piece, toPrint, part, steps, unseen, without, project, views, stop = new AbortController() }, line = '') {
  const note = $('save-result');
  let told = note.textContent;
  let toldAloud = line;
  // Another file may be saved while a film is made, and what is said about that one stays. So does anything said since on the page.
  const progress = (share) => {
    const text = `Making the film: ${Math.floor(share * 100)}%`;
    if (note.textContent === told) note.textContent = told = text;
    if (line && $('said').textContent === toldAloud) $('said').textContent = toldAloud = text; // not say(), which would log every step
  };
  if (format === 'film' && !stop.signal.aborted) holdFilm(stop);
  try {
    let data;
    let extension = format;
    let printed = {};
    if (format === 'json') {
      data = new Blob([JSON.stringify({ ...project, pictures: await picturesToText(views) }, null, 2)], { type: 'application/json' });
    } else if (format === 'film') {
      ({ blob: data, extension } = await filmPart(part, progress, stop.signal));
      mayCancel(null);
    } else if (TO_PRINT.includes(format)) ({ data, ...printed } = await engine.toPrint(part, toPrint && format === 'stl' ? 'flat' : format));
    else data = await engine.export(part, format);
    const lacks = unseen ? lacking(steps, [], (await engine.unseen(part)).problems) : without;
    const what = piece?.except ? `, without ${theNames(piece.except)}${lacks && ` and${lacks}`}` : piece ? `, with only ${theNames(namesSaid(piece))}${lacks && ` but${lacks}`}` : lacks;
    const filename = format === 'pieces' ? fileName(piece ? part : { name: `${part.name || 'part'} pieces` }, 'stl') : fileName(part, extension);
    if (globalThis.claude?.use) {
      const downloads = await globalThis.claude.use('downloads');
      if (!downloads) throw new Error('files cannot be saved from this view');
      await downloads.save({ filename, data });
    } else {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: filename });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    lastSaved = filename;
    return { ...printed, filename, what, other: format === 'film' && extension !== 'mp4' ? ' This browser cannot make an MP4, so it is another kind of film.' : '' };
  } finally {
    if (format === 'film') holdFilm(null);
  }
}

async function saveFile(format, aloud = false, piece = null, toPrint = false) {
  whichFile = 0; // the menu answers it too
  const note = $('save-result');
  note.hidden = false;
  const reason = !piece && allHidden(format) ? ALL_HIDDEN : allBought(format, piece);
  if (reason) {
    note.textContent = reason;
    return;
  }
  note.textContent = 'Preparing the file';
  if (early && format !== 'json') {
    filesInMaking++; // keeps that line
    await early.over; // what cannot be built is told with the file
    filesInMaking--;
  }
  if (!(format === 'json' ? isPart(s.part) : hasSteps(s.part))) { // sizes without a step are work worth keeping
    note.textContent = nothingYet();
    return;
  }
  const file = fileNow(format, aloud, piece, toPrint);
  // With the menu closed nobody sees the note, so the page says it instead. What was asked for in words
  // is always answered on the line that said the file was being prepared.
  const tell = (text, onPage) => {
    note.textContent = text;
    if (aloud) say(text);
    else if (!$('save').open) onPage?.(text);
  };
  filesInMaking++;
  try {
    const { filename, what, other, box, bought, pieces } = await writeFile(file, aloud ? PREPARING_FILM : '');
    const together = aloud && format === 'pieces' && pieces > 1 ? PIECES_TOGETHER : '';
    const room = box ? ` ${roomSaid(box, bareUnit())}` : '';
    const next = toPrint ? ` ${OPEN_TO_PRINT}` : '';
    tell(`Saved ${filename}${what}.${other}${together}${room}${leftOutText(bought)}${next}${file.guesses && ` ${file.guesses}`}${file.later}${checkText(file.check)}`, say);
  } catch (e) {
    if (e.code === 'cancelled') note.textContent = FILM_CANCELLED; // cancelFilm() has said it
    else if (e.code === 'declined') tell('Not saved.');
    else tell(`Could not save: ${e.message || e.code}.`, problem);
  } finally {
    filesInMaking--;
    hideOldResult();
  }
}
// Once the menu is closed, or an old 'Saved' would be taken for a new one when it is opened again.
function hideOldResult() {
  if (!$('save').open && !filesInMaking) $('save-result').hidden = true;
}
function openProject({ pictures, ...data }) { // the pictures would fill the browser's storage
  if (!Array.isArray(data.part?.features) || !data.part.params) throw new Error();
  const before = shelved?.s ?? s;
  const theirs = !before.example && isPart(before.part);
  if (mode === 'playing') endExample();
  if (keepsRecorded('open the other part')) return;
  leaveExample();
  startPart(true);
  s = { ...fresh(), ...data, part: { ...emptyPart(), ...data.part }, example: false, filed: false };
  showTalk();
  setAsk(s.ask.text, s.ask.params);
  rebuild();
  draw();
  save();
  say(`Opened ${s.part.name}.${theirs ? ' Undo brings the last part back.' : ''}`);
  if (pictures) openSavedPictures(pictures);
}
function openEarlier({ name, time, ...project }) {
  openProject(clone(project));
  $('save').open = false;
}
$('earlier-note').textContent = `The last ${MOST_EARLIER} parts, kept in this browser without their pictures. Save a project to keep one for good.`;
let takenOff = null; // the earlier part taken off the list last, which can come back until the menu is closed
function drawEarlier() {
  const parts = earlierParts.list();
  $('earlier').hidden = !parts.length && !takenOff;
  $('earlier-here').hidden = !parts.length;
  const rows = parts.map((entry) => {
    const { name, time } = entry;
    const when = new Date(time).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const open = Object.assign(document.createElement('button'), { type: 'button' });
    open.append(Object.assign(document.createElement('span'), { textContent: name }), Object.assign(document.createElement('time'), { textContent: when }));
    open.onclick = () => openEarlier(entry);
    const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Remove' });
    remove.setAttribute('aria-label', `Remove ${name}, ${when}`);
    remove.onclick = () => {
      earlierParts.remove(time);
      takenOff = { entry, noRoom: false };
      drawEarlier();
      $('earlier-back').focus();
    };
    const row = document.createElement('li');
    row.append(open, remove);
    return row;
  });
  if (takenOff) rows.splice(parts.filter((p) => p.time > takenOff.entry.time).length, 0, removedRow());
  $('earlier-list').replaceChildren(...rows);
}
drawEarlier();
function removedRow() {
  const { entry, noRoom } = takenOff;
  const note = Object.assign(document.createElement('p'), {
    id: 'earlier-removed',
    textContent: `${entry.name} removed${noRoom ? '. There is no room to bring it back.' : ''}`,
  });
  const back = Object.assign(document.createElement('button'), { id: 'earlier-back', type: 'button', textContent: 'Bring it back' });
  back.setAttribute('aria-describedby', note.id);
  back.onclick = () => {
    const place = [...$('earlier-list').children].indexOf(row);
    if (earlierParts.putBack(entry)) takenOff = null;
    else takenOff.noRoom = true;
    drawEarlier();
    (takenOff ? $('earlier-back') : $('earlier-list').children[place]?.querySelector('button') ?? $('earlier').querySelector('summary')).focus();
  };
  const row = document.createElement('li');
  row.append(note, back);
  return row;
}
// Unless another part is opened or begun while they are read.
async function openSavedPictures(pictures) {
  const of = picturesOf;
  const shots = await picturesFromText(pictures, SIG_LENGTH);
  if (picturesOf !== of) return;
  returnPictures(shots.map((shot) => ({ shot })), of);
  draw();
}
async function openFile(file, fromStart = false) {
  $('idle-note').textContent = '';
  try {
    openProject(JSON.parse(await file.text()));
    $('save').open = false;
  } catch {
    const wrong = otherFileSaid(file.name) ?? 'That file is not a Talk CAD project.';
    if (fromStart) {
      $('idle-note').textContent = wrong;
      $('idle-note').scrollIntoView({ block: 'nearest' }); // it stands above the button, which may be a screen further down
      return;
    }
    $('save-result').hidden = false;
    $('save-result').textContent = wrong;
    $('save').open = true; // it is closed when the file was dropped
  }
}
async function readPictures(id, events, part) {
  const shots = [];
  for (const { blob, ...known } of await keptViews(id, events, part)) {
    const shot = await camera.reopen(blob).catch(() => null); // only half written
    if (shot) shots.push(Object.assign(shot, known));
  }
  return shots;
}
// The sides that were shown in that recording, unless another part is opened or begun while they load.
async function openPictures(id, reading, part) {
  const of = picturesOf;
  const shots = await readPictures(id, await reading, part);
  if (picturesOf !== of) return;
  camera.putBack(shots);
  draw();
}
function forgetAddress() {
  const url = new URL(location.href);
  for (const name of ['open', 'part', 'build']) url.searchParams.delete(name);
  history.replaceState(null, '', url);
}
async function openRecording(id, part) {
  const earlier = /^\d+$/.test(part ?? '');
  const reading = readEvents(id).catch(() => []);
  let opened = false;
  try {
    let project = await fetch(recordingFile(id, earlier ? `parts/${part}.json` : 'project.json')).then((r) => r.json()).catch(() => null);
    if (!earlier && !hasSteps(project?.part)) {
      const newest = await newestModel(id, await reading);
      if (newest) project = { part: newest, talk: saidIn(await reading), invented: madeFromWords(await reading) };
    } else if (!earlier) {
      const newer = await modelAfterStop(id, reading);
      if (newer) project = { ...project, part: newer };
    }
    openProject(project);
    opened = true;
    if (!building) $('idle-note').textContent = `${s.part.name} is open. Untick “Only record, do not build” to see it.`;
  } catch {
    $('idle-note').textContent = 'No model was found for that recording.';
  }
  forgetAddress(); // or a reload would load it again, over any changes
  if (opened) await openPictures(id, reading, earlier ? part : null).catch(() => {}); // the model is there without them
}

// They pressed "Build the model from this" on the page of a recording without a model.
async function buildRecording(id) {
  forgetAddress(); // or a reload would ask Claude again
  const note = (text) => ($('idle-note').textContent = text);
  const again = 'Then open the recording again and press “Build the model from this”.';
  if (!building) return note(`Untick “Only record, do not build” first. ${again}`);
  await connecting;
  if (!claude) return note(`Claude is not available here. Open Talk CAD on the computer where Claude Code is signed in. ${again}`);
  if (blocked) return note(`${blocked} ${again}`);
  const of = picturesOf;
  const events = await readEvents(id).catch(() => []);
  const [project, shots] = await Promise.all([
    fetch(recordingFile(id, 'project.json')).then((r) => r.json()).catch(() => null),
    readPictures(id, events).catch(() => []),
  ]);
  if (picturesOf !== of || mode !== 'idle' || !building) return; // they began something else meanwhile
  if (!shots.length) return note('No pictures were found for that recording.');
  leaveExample();
  startPart(true);
  s.talk = project?.talk?.length ? project.talk : saidIn(events);
  showTalk();
  auto.begun = true; // nobody is waiting for a first sketch, which is made from one picture
  camera.putBack(shots.map((shot) => Object.assign(shot, { added: true, sent: false })));
  setMode('photo');
  showNewest();
  draw();
  save();
  ask('look');
}

// ---------- wiring ----------

$('start').onclick = () => startCamera();
$('talk').onclick = () => startTalk();
$('carry-on-start').onclick = goOn;
$('stop').onclick = () => (recorder && mode === 'photo' ? leavePhoto() : stopCamera());
layOut();
$('photo').onchange = $('more').onchange = (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length) usePhotos(files, e.target === $('photo'));
};
$('example').onclick = playExample;
$('skip').onclick = endExample;
$('mic').onclick = () => {
  if (mode === 'idle' || mode === 'playing') startTalk({ carryOn: true });
  else if (voice.on) voice.stop();
  else voice.start();
};
$('look').onclick = () => ask('look');
$('compare').onclick = () => ask('check');
$('freeze').onclick = freezePicture;
$('flip').onclick = () => camera.flip().catch(() => say('There is no other camera to switch to.'));
$('aloud').onclick = () => setAloud(!readsAloud());
$('light').onclick = () => setLight(!lit());
$('retry').onclick = tryAgain;
$('reload').onclick = () => {
  thisTab.keepsPart(true); // they ask for the part of the other tab, also when this one could not be saved
  location.reload();
};
$('known').oninput = () => {
  knownTyped = true;
  readKnown();
};
$('measured-name').oninput = () => ($('name-problem').hidden = true);
$('measure').onsubmit = (e) => {
  e.preventDefault();
  useReading();
};
$('measure-close').onclick = closeMeasure;
$('remove-picture').onclick = removePicture;
$('bring-back').onclick = returnRemoved;
$('cancel').onclick = () => {
  settleTurn();
  cancelUnanswered();
};
$('type').onsubmit = (e) => {
  e.preventDefault();
  const text = $('words').value.trim();
  if (!text) return;
  $('words').value = '';
  if (mode === 'playing') endExample();
  heard(text, { via: 'typed' });
};
$('what-to-say').onclick = () => showSayings($('sayings').hidden);
$('hints').append(...STARTS.map((words) => {
  const b = document.createElement('button');
  b.textContent = words;
  b.onclick = () => heard(words, { via: 'typed' });
  return b;
}));
$('undo').onclick = () => undo();
$('redo').onclick = () => redo();
$('new').onclick = () => {
  if (mode === 'playing') endExample();
  if (!newPartAsked()) return;
  if (recorder && mode === 'photo') leavePhoto();
};
$('go-on').onclick = () => {
  goOnWithLast();
  if ($('go-on').hidden) $('view').focus();
};
$('last-new').onclick = () => {
  $('new').click();
  $('new').focus(); // this one is gone with the part
};
$('part-name').onchange = (e) => {
  const name = e.target.value.trim();
  if (!name) return;
  if (s.example) { // the name is for what they are going to make
    if (mode === 'playing') endExample();
    leaveExample();
  }
  namePart(name);
};
$('part-name').onblur = showName;
$('inside').onclick = () => showInside(!viewer.inside);
$('apart').onclick = () => showApart(!viewer.apart);
$('play').onclick = () => (player ? stopPlay() : startPlay());
$('put-back').onclick = () => putPiecesBack();
$('units').onclick = () => setUnits(bareUnit() === 'in' ? 'mm' : 'in');
for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => viewer.turn(b.dataset.view);
for (const b of document.querySelectorAll('[data-save]')) b.onclick = () => saveFile(b.dataset.save);
$('cancel-film').onclick = cancelFilm;
let beforeSave = null; // what had the focus before Cmd+S, until the menu is closed
$('save').addEventListener('toggle', () => {
  hideOldResult();
  takenOff = null;
  drawEarlier(); // another tab may have changed them
  if (!$('save').open) beforeSave = null;
});
// After words the focus stays where it is, so that a name can be typed next.
function showEarlier(focused = false) {
  const showList = () => {
    $('earlier').open = true;
    if (focused) $('earlier-list').querySelector('button')?.focus({ preventScroll: true });
    $('earlier').scrollIntoView({ block: 'nearest' });
  };
  if ($('save').open) return showList();
  $('save').addEventListener('toggle', showList, { once: true }); // opening draws the list anew, which would lose the focus
  $('save').open = true;
}
$('earlier-here').onclick = () => {
  beforeSave = $('earlier-here');
  showEarlier(true);
};
$('open').onchange = $('open-here').onchange = (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (file) openFile(file, e.target === $('open-here'));
};
// Files dropped anywhere on the page. Left to itself the browser opens them in place of the app.
const OWN_DRAG = 'application/x-talk-cad'; // a picture dragged from this page looks like a file too
const holdsFiles = ({ dataTransfer }) => dataTransfer?.types.includes('Files') && !dataTransfer.types.includes(OWN_DRAG);
const takesFiles = () => building && !partHeld() && stage.dataset.mode !== 'measure';
const isPhoto = (file) => file.type.startsWith('image/') || /\.hei[cf]$/i.test(file.name); // the browser may not know those two
const showDrop = (on) => stage.toggleAttribute('data-drop', on);
document.addEventListener('dragstart', (e) => e.dataTransfer?.setData(OWN_DRAG, '1'));
document.addEventListener('dragover', (e) => {
  if (!holdsFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = takesFiles() ? 'copy' : 'none';
  showDrop(takesFiles());
});
document.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) showDrop(false); // otherwise it only went on to another part of the page
});
document.addEventListener('drop', (e) => {
  showDrop(false);
  if (!holdsFiles(e)) return;
  e.preventDefault();
  if (takesFiles()) dropFiles([...e.dataTransfer.files]);
});
function dropFiles(files) {
  why = trace('press', { control: 'drop', label: `Dropped ${files.map((f) => f.name).join(', ')}` });
  const photos = files.length > 0 && files.every(isPhoto);
  if (!photos && !(files.length === 1 && /\.json$/i.test(files[0].name))) {
    return say(files.map((f) => otherFileSaid(f.name)).find(Boolean) ?? 'You can drop photos or one Talk CAD project file here.');
  }
  if (mode === 'playing') endExample();
  if (photos) usePhotos(files, mode === 'idle');
  else openFile(files[0]);
}
document.addEventListener('pointerdown', (e) => {
  if (!$('save').contains(e.target)) $('save').open = false;
  if (!$('sayings').contains(e.target) && e.target !== $('what-to-say')) showSayings(false);
});
// Where text is typed, Ctrl+Z, Cmd+Z and Ctrl+Y are the browser's own. The word box is emptied when a sentence is sent
// and keeps the focus, so while it is empty they are for the model.
const undoesTyping = (target) => target.matches('textarea, input:not([type=range], [type=checkbox])') && !(target === $('words') && !target.value);
function openSaveByKey() {
  const from = document.activeElement;
  if (!beforeSave || !$('save').contains(from)) beforeSave = from;
  $('save').open = true;
  document.querySelector('[data-save]:not([hidden])').focus();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const back = $('save').contains(document.activeElement) ? beforeSave : null; // they may have gone on to something else
    beforeSave = null;
    $('save').open = false;
    showSayings(false);
    if (back) back.focus(); // measuring goes on too, as they may have come from there
    else if (stage.dataset.mode === 'measure') closeMeasure();
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
    e.preventDefault(); // the browser would save the web page, without the model
    openSaveByKey();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !undoesTyping(e.target)) {
    e.preventDefault();
    (e.shiftKey ? redo : undo)();
  }
  // Not Cmd+Y: that opens the history in Chrome on a Mac.
  if (e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'y' && !undoesTyping(e.target)) {
    e.preventDefault();
    redo();
  }
});

// The browser tells only the other tabs of what one of them saves.
addEventListener('storage', (e) => {
  if (e.key === `${STORE}-earlier` && !$('save').open) drawEarlier(); // an open list keeps its focus, and is drawn anew when opened again
  if (e.key !== STORE && !(lastOne && e.key === PICTURE_STORE)) return;
  if (lastOne) {
    offerLast(lastStored());
    return drawLastPart();
  }
  const part = store.get(STORE)?.part;
  const filed = part && asFiled(part);
  otherPart = filed === inStore ? null : filed;
  drawOther();
});

const asked = new URLSearchParams(location.search);
const hot = globalThis.claude?.hot?.data; // what this page held before the app was updated
const waits = (kept) => kept?.talk?.some((t) => t.fresh); // the first words may still wait for their answer
const saved = store.get(STORE);
const goesOn = thisTab.hasPart() || asked.has('open') || asked.has('build') || (!hot?.example && (isPart(hot?.part) || waits(hot)));
if (!goesOn && canOffer(saved)) {
  offerLast(saved);
  showEmpty();
} else {
  const kept = hot ?? saved;
  const own = kept?.part && !kept.example;
  if (own) {
    inStore = asFiled(kept.part);
    loadSteps(kept);
  }
  if (own && (hasWork(kept.part) || waits(kept))) showKept(kept);
  else if (building) showExample();
  else {
    engine.build(s.part);
    draw();
  }
}
setMode('idle');
if (justAsked() && !store.get(`${STORE}-camera-ok`)) $('idle-note').textContent = 'Press Start camera again. The page reloads once after you allow the camera or mic.';
if (asked.get('build')) await buildRecording(asked.get('build'));
else if (asked.get('open')) await openRecording(asked.get('open'), asked.get('part'));
showAloud(store.get(`${STORE}-aloud`) === true); // last, or the question that was kept is read out at every reload
connecting.then(() => building && claude && sendWaiting()); // what the last page was still waiting for
if ($('type').dataset.early) $('type').requestSubmit(); // sent before the page was ready, and held by the form itself until now
