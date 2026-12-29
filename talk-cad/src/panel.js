// The lists beside the model: sizes, steps and what Claude noticed.
import { faultPieces, faultsShown, formatSize, inUnit, isBody, isLength, jointStep, paramsUsed, shownSize, typedPlace, typedPlaceHint, typedSize } from './model.js';
import { jointsByHand } from './linkage.js';
import { shadesOf } from './shades.js';

const FROM = { guess: 'guess', chosen: 'chosen for you', ruler: 'from ruler', tap: 'measured', said: 'you said', typed: 'typed' };
const MOVES = /^(Arrow|Page|Home$|End$)/; // the keys that move a slider
const $ = (id) => document.getElementById(id);

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

export const stepName = (f) => f.label ?? f.id.replaceAll('_', ' ');
export const pieceName = (group) => group.replaceAll('_', ' ') || 'fixed body';
const guesses = (part) => Object.values(part.params).filter((p) => p.source === 'guess');

// Shows which piece a row belongs to. With `shades` null there is nothing to tell apart.
const newSwatch = (props) => el('i', { className: 'swatch', ...props });
function drawSwatch(swatch, group = '', shades) {
  const name = !shades ? '' : pieceName(group);
  Object.assign(swatch, { hidden: !shades, title: name, textContent: name });
  swatch.style.background = shades?.get(group).color ?? '';
}

// What the kernel found wrong with whole pieces, in plain words.
export function faultText({ overlap, loose, floating }, units) {
  if (overlap) return `The ${overlap.groups.map(pieceName).join(' and the ')} run into each other by about ${inUnit(overlap.deep, units)}.`;
  if (loose) return `${loose.pieces} separate pieces of the ${pieceName(loose.group)} do not touch each other.`;
  const names = floating.groups.map((group) => `the ${pieceName(group)}`);
  const away = `${inUnit(floating.gap, units)} away from the ${pieceName(floating.nearest)}`;
  if (names.length === 1) return `The ${pieceName(floating.groups[0])} floats in the air, ${away}.`;
  return `T${names.slice(0, -1).join(', ').slice(1)} and ${names.at(-1)} float in the air together: the ${pieceName(floating.closest)} is ${away}.`;
}

// `unit()` is the unit the person picked, or null to show each size as it was given.
// `shade(group)` is the one the 3D view draws a group in, if it has drawn it.
export function createPanel({ unit, shade, onSize, onPlain, onConflict, onKeep, onFocus, onPoint, onPickStep, onPointPieces, onHide, onRemove, onForget, onGrab, onTurn, onStop, onFix, onRest, canFollow }) {
  let last = null; // what was drawn last
  let sizeRows = new Map(); // by size name

  const shown = (p) => shownSize(p, unit());
  const text = (p) => {
    const s = shown(p);
    return formatSize(s.value, s.unit);
  };

  // Rows are kept by size, so what is half typed in one outlasts a change to the part.
  function drawSizes(params, order, asked, picked) {
    const list = $('sizes');
    const focus = document.activeElement;
    const names = [...order];
    // A size that is gone keeps its row until they are done typing in it.
    const typing = [...sizeRows].find(([, { input }]) => input === focus)?.[0];
    if (typing && !names.includes(typing)) names.splice([...list.children].indexOf(sizeRows.get(typing).row), 0, typing);
    sizeRows = new Map(names.map((name) => [name, sizeRows.get(name) ?? sizeRow(name, params[name])]));
    for (const [name, { update }] of sizeRows) if (Object.hasOwn(params, name)) update(params[name], asked.includes(name), picked.includes(name));

    const rows = names.length
      ? [...sizeRows.values()].map(({ row }) => row)
      : [el('li', { className: 'empty', textContent: 'Every size shows up here as you say or measure it. You can type over any of them.' })];
    for (const row of [...list.children]) if (!rows.includes(row)) row.remove();
    // Moving a row takes the focus out of it, so the others move around the one that has it.
    rows.reduceRight((next, row) => {
      if (!row.contains(focus) && (row.parentNode !== list || row.nextSibling !== next)) list.insertBefore(row, next);
      return row;
    }, null);
  }

  // A size with `at` is still a plain number in the step they clicked on.
  function sizeRow(name, p) {
    let before; // the size when they went into the box, and how it is written
    let unread = null; // what they typed that is no size: it stays in the box until they type on
    const input = el('input', { id: `size-${name}`, inputMode: 'text', autocomplete: 'off', spellcheck: false });
    input.onfocus = () => {
      before = { text: text(p), p: { ...p } };
      input.select();
      if (p.at) onPoint(p.at.id);
      else onFocus(name);
    };
    input.onkeydown = (e) => {
      if (e.key === 'Enter') {
        // The browser reports no change when the text is the same, so a size that is right is confirmed here.
        const now = input.value === before.text ? last.part.params[name] : null;
        input.blur();
        if (now?.source === 'guess') onSize(name, before.p.value, before.p.unit);
        else if (now?.conflict && text(now) === before.text) onKeep(name);
      }
      if (e.key === 'Escape') {
        input.value = before.text;
        markUnread(null);
        input.blur();
      }
    };
    input.oninput = () => showProblem();
    input.onchange = () => {
      const read = typedSize(input.value, { decimalComma: true, size: before.p, shownIn: shown(before.p).unit });
      markUnread(read ? null : input.value);
      if (!read || input.value === before.text) return;
      const taken = p.at ? onPlain(p, read.value, read.unit) : onSize(name, read.value, read.unit);
      if (!taken) input.value = text(p);
    };
    const label = el('label', { htmlFor: input.id });
    const from = el('span', { className: 'from' });
    const right = el('button', { className: 'right', textContent: "That's right" });
    right.onclick = () => {
      const now = last.part.params[name]; // what was in the box may have changed the size, or Claude removed it
      if (now?.source === 'guess') onSize(name, now.value, now.unit);
    };
    const row = el('li', {}, label, input, from, right);
    const ruler = el('span');
    const use = el('button', { textContent: 'Use that' });
    use.onclick = () => onConflict(name);
    const keep = el('button', { textContent: 'Keep mine' });
    keep.onclick = () => onKeep(name);
    const conflict = el('span', { className: 'conflict' }, ruler, use, ' ', keep);
    const problem = el('span', { id: `${input.id}-problem`, className: 'problem', role: 'alert', textContent: 'Type a number, such as 12 mm or 1/2 in.' });

    const isUnread = () => input.value === unread;
    function markUnread(typed) {
      unread = typed;
      showProblem();
    }
    function showProblem() {
      if (isUnread() === row.contains(problem)) return;
      if (isUnread()) {
        from.after(problem);
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', problem.id);
      } else {
        problem.remove();
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
    }

    const update = (now, asked, picked) => {
      p = now;
      const guessed = p.source === 'guess' && !last.designed;
      row.className = `${guessed ? 'guess' : ''} ${asked ? 'asked' : ''} ${picked ? 'picked' : ''}`;
      label.textContent = p.label;
      if (input !== document.activeElement && !isUnread()) input.value = text(p);
      input.title = guessed || p.conflict ? 'Press Enter if this is right' : '';
      from.textContent = FROM[p.source === 'guess' && last.designed ? 'chosen' : p.source] ?? '';
      right.hidden = !guessed;
      right.setAttribute('aria-label', `That's right: ${p.label}`);
      if (p.conflict) ruler.textContent = `The ruler looked like ${formatSize(p.conflict.value, p.conflict.unit)}. `;
      if (!p.conflict) conflict.remove();
      else if (!conflict.parentNode) row.append(conflict);
    };
    return { row, input, update };
  }

  // Rows are kept by what is wrong with which pieces, so the keyboard focus outlasts another unit or depth in the text.
  function drawFaults(faults, units) {
    const list = $('faults');
    const kept = new Map([...list.children].map((row) => [row.dataset.fault, row]));
    const keys = faults.map((fault) => JSON.stringify([fault.kind, faultPieces(fault)]));
    for (const [key, row] of kept) if (!keys.includes(key)) row.remove();
    faults.forEach((fault, i) => {
      const row = kept.get(keys[i]) ?? el('li', {}, el('button', { title: 'Light it up in the model', onclick: () => onPointPieces(faultPieces(fault)) }));
      row.dataset.fault = keys[i];
      row.firstChild.textContent = faultText(fault, units);
      if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null);
    });
  }

  // Rows are kept by step, so a press or the keyboard focus outlasts a change to the part.
  function drawSteps(features, problems, shades) {
    const list = $('steps');
    const kept = new Map([...list.children].map((row) => [row.dataset.step, row]));
    const ids = new Set(features.map((f) => f.id));
    for (const [id, row] of kept) if (!ids.has(id)) row.remove();
    features.forEach((f, i) => {
      const row = kept.get(f.id) ?? stepRow(f);
      if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null);
      const [swatch, name, hide, remove] = row.children;
      drawSwatch(swatch, f.group, shades);
      drawName(name, f, hide);
      hide.textContent = f.off ? 'Show' : 'Hide';
      row.className = f.off ? 'off' : '';
      while (remove.nextSibling) remove.nextSibling.remove();
      row.append(...problems.filter((p) => p.id === f.id).map((p) => el('em', { textContent: p.text })));
    });
  }

  // A step that shows can be pointed at in the model by its name. One that is hidden has nothing to light up.
  function drawName(name, f, hide) {
    const button = name.querySelector('button');
    if (!f.off) {
      if (!button) name.replaceChildren(el('button', { title: 'Light it up in the model and show its sizes', onclick: () => onPickStep(f.id) }));
      name.firstChild.textContent = stepName(f);
      return;
    }
    if (button && button === document.activeElement) hide.focus();
    name.textContent = stepName(f);
  }

  function stepRow({ id }) {
    const hide = el('button');
    const remove = el('button', { textContent: 'Remove' });
    hide.onclick = () => onHide(id);
    remove.onclick = () => onRemove(id);
    const row = el('li', {}, newSwatch(), el('span'), hide, remove);
    row.dataset.step = id;
    return row;
  }

  // Rows are kept by note, for the same reason.
  function drawNotes(notes) {
    const list = $('notes');
    const kept = new Map([...list.children].map((row) => [row.firstChild.textContent, row]));
    for (const [text, row] of kept) if (!notes.includes(text)) row.remove();
    notes.forEach((text, i) => {
      const row = kept.get(text) ?? noteRow(text);
      if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null);
    });
  }

  function noteRow(text) {
    const remove = el('button', { textContent: 'Remove' });
    remove.onclick = () => onForget(text);
    return el('li', {}, el('span', { textContent: text }), remove);
  }

  // Sets a slider and the box beside it to where the joint stands. While they type in the box, only its default value follows.
  // An angle is in whole degrees while it moves, and to a tenth at rest.
  function standJoint(row, j, now, units, rests = false) {
    const [, , input, box] = row.children;
    const slides = j.type === 'slide';
    const angle = rests ? +now.toFixed(1) : Math.round(now);
    input.value = now;
    box.defaultValue = slides ? inUnit(now, units) : `${angle}°`;
    if (box !== document.activeElement) box.value = box.defaultValue;
    input.setAttribute('aria-valuetext', slides ? box.defaultValue : `${angle} degrees`);
  }

  // Moves the sliders alone, with the joints at `values`, by id, until the next draw().
  function pose(values) {
    const joints = jointsByHand(last.part);
    for (const row of $('joints').children) {
      const joint = joints.find((j) => j.id === row.dataset.joint); // an answer may have taken it away since the last draw()
      if (!joint || !Object.hasOwn(values, joint.id)) continue;
      standJoint(row, joint, values[joint.id], last.units);
      dropOldHint(row, joint, last.units);
    }
  }

  // Kept in place while the same joints are there, so a drag is never cut short.
  function drawJoints(joints, problems, units, shades) {
    const list = $('joints');
    list.hidden = !joints.length;
    if (joints.map((j) => j.id).join() !== [...list.children].map((row) => row.dataset.joint).join()) list.replaceChildren(...joints.map(jointRow));
    joints.forEach((j, i) => {
      const [swatch, , input, box] = list.children[i].children;
      drawSwatch(swatch, j.piece, shades);
      list.children[i].className = j.type === 'slide' ? 'slide' : '';
      Object.assign(input, { min: j.min, max: j.max, step: jointStep(j) });
      box.setAttribute('aria-label', `${j.type === 'slide' ? 'Distance' : 'Angle'} of the ${j.id.replaceAll('_', ' ')}`);
      standJoint(list.children[i], j, j.now, units, true);
      dropOldHint(list.children[i], j, units);
      drawJointProblems(list.children[i], problems.filter((p) => p.id === j.id));
    });
  }

  // Left alone while they stay the same, so a press on the button outlasts a change to the part.
  function drawJointProblems(row, problems) {
    const told = JSON.stringify(problems.map((p) => [p.text, p.stop]));
    if (row.dataset.told === told) return;
    row.dataset.told = told;
    for (const line of row.querySelectorAll('.told')) line.remove();
    row.append(...problems.map((p) => {
      const line = el('div', { className: 'told' }, el('em', { textContent: p.text }));
      if (p.stop) line.append(el('button', { textContent: 'Stop it there', onclick: () => onStop(p.id) }));
      return line;
    }));
  }

  // Why what was typed in the box of a joint was not taken. It stays until they type there again or the joint, its ends or the unit change.
  const standing = ({ type, min, max, now }, units) => [type, min, max, now, units].join();
  function showHint(box, text, j) {
    const hint = el('em', { id: `joint-${j.id}-hint`, className: 'hint', role: 'alert', textContent: text });
    hint.dataset.at = standing(j, last.units);
    box.after(hint);
    box.setAttribute('aria-describedby', hint.id);
  }
  function dropHint(row) {
    row.querySelector('.hint')?.remove();
    row.children[3].removeAttribute('aria-describedby');
  }
  function dropOldHint(row, j, units) {
    const hint = row.querySelector('.hint');
    if (hint && hint.dataset.at !== standing(j, units)) dropHint(row);
  }

  function jointRow({ id }) {
    const input = el('input', { id: `joint-${id}`, type: 'range' });
    const swatch = newSwatch({ id: `joint-${id}-piece` });
    input.setAttribute('aria-describedby', swatch.id);
    // One drag, or one key held down, is one change.
    let begun = false;
    let dragged = false;
    input.onfocus = () => {
      if (!input.matches(':active')) begun = false; // a press moves it before the focus comes
    };
    input.onpointerdown = () => {
      onGrab();
      begun = false;
      dragged = true;
    };
    input.onkeydown = (e) => {
      dragged = false;
      if (!e.repeat) begun = false;
      if (!e.repeat && MOVES.test(e.key)) onGrab(); // also at an end, where the key moves nothing
    };
    input.oninput = () => {
      onTurn(id, input.valueAsNumber, !begun);
      begun = true;
    };
    input.onchange = () => dragged && onRest(); // a held key also ends in this, at every step
    const row = el('li', {}, swatch, el('label', { htmlFor: input.id, textContent: id.replaceAll('_', ' ') }), input, placeBox(id));
    row.dataset.joint = id;
    return row;
  }

  // Where the joint stands, to type over. What is no angle or length leaves the joint alone, and a line says so.
  function placeBox(id) {
    const box = el('input', { type: 'text', autocomplete: 'off', spellcheck: false });
    let before; // its text when they went into it
    box.onfocus = () => {
      before = box.value;
      box.select();
    };
    box.onkeydown = (e) => {
      if (e.key === 'Escape') box.value = before;
      if (e.key === 'Enter' || e.key === 'Escape') box.blur();
    };
    box.oninput = () => dropHint(box.parentElement);
    const joint = () => jointsByHand(last.part).find((j) => j.id === id); // an answer may have taken it away
    box.onchange = () => {
      const typed = box.value;
      if (typed === before || !joint()) return;
      const to = typedPlace(typed, joint(), last.units);
      if (to !== null) {
        onGrab(); // stops the playing, which may move the joint
        if (joint() && joint().now !== to) {
          onTurn(id, to, true);
          onRest();
        }
      }
      const j = joint();
      const hint = j && typedPlaceHint(typed, j, last.part, last.units, canFollow);
      if (hint && box.isConnected) showHint(box, hint, j);
    };
    box.onblur = () => (box.value = box.defaultValue);
    return box;
  }

  // The shade of each group, or null while fewer than two of them are to be seen.
  function shadesShown(part) {
    if (new Set(part.features.filter((f) => !f.off).map((f) => f.group ?? '')).size < 2) return null;
    return new Map([...shadesOf(part)].map(([group, own]) => [group, shade(group) ?? own]));
  }

  // `units` is the unit the page is using, also while the person has not picked one. `designed` is for a
  // part made from words alone: there is nothing real to guess at, so Claude has chosen those sizes.
  // `picked` are the sizes of the step that was clicked on in the model or pressed in the list, and `plain` its numbers without a name.
  // `faults` are the problems of whole pieces, and `fixable` is whether Claude can be asked to mend them.
  function draw(what) {
    last = what;
    const { part, units, faults = [], asked = [], picked = [], plain = [], designed = false, fixable = false } = what;
    const all = what.problems ?? [];
    const problems = all.filter((p) => !p.meets); // pieces that meet are told beside the joint only
    const shades = shadesShown(part);
    drawJoints(jointsByHand(part), all, units, shades);
    const wrong = faultsShown(part, faults);
    drawFaults(wrong, units);
    $('fix').hidden = !fixable || !wrong.length;
    const bad = part.features.filter((f) => problems.some((p) => p.id === f.id)).length;
    $('steps-count').textContent = bad ? `, ${bad} with a problem` : '';
    drawSteps(part.features, problems, shades);
    $('steps-box').hidden = !part.features.length;
    const [first, then] = designed ? [1, -1] : [-1, 1]; // what still needs a look comes first
    const place = (name) => (part.params[name].source === 'guess' ? first : then);
    const order = Object.keys(part.params).sort((a, b) => place(a) - place(b));
    const numbers = Object.fromEntries(plain.map((p) => [`${p.at.id}.${p.at.path.join('.')}`, p])); // no size has a dot in its name
    drawSizes({ ...numbers, ...part.params }, [...Object.keys(numbers), ...order], asked, [...Object.keys(numbers), ...picked]);
    const n = guesses(part).length;
    $('guess-count').textContent = n && !designed ? `${n} still ${n === 1 ? 'a guess' : 'guesses'}` : '';
    drawNotes(part.notes);
    $('notes-box').hidden = !part.notes.length;
    $('size-names').replaceChildren(...order.filter((name) => isLength(part.params[name])).map((name) => el('option', { value: part.params[name].label })));
  }
  $('fix').onclick = () => onFix();
  // The box they leave shows its size again.
  $('sizes').addEventListener('focusout', () => setTimeout(() => draw(last)));

  return { draw, pose };
}

export const stepsUsing = (part, name) => part.features.filter((f) => paramsUsed(f, part).has(name)).map((f) => f.id);

// The steps that make up the pieces in `groups`, where '' is the fixed body. Hidden steps, cuts and roundings are left out.
export const stepsOfPieces = (part, groups) => part.features
  .filter((f) => !f.off && (isBody(f) || f.type === 'spring') && groups.includes(f.group ?? '')).map((f) => f.id);
