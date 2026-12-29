// The lists beside the model: sizes, steps and what Claude noticed.
import { MM, formatSize, inUnit, paramsUsed, toBase, typedSize, workingJoints } from './model.js';

const FROM = { guess: 'guess', ruler: 'from ruler', tap: 'measured', said: 'you said', typed: 'typed' };
const $ = (id) => document.getElementById(id);

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

export const stepName = (f) => f.label ?? f.id.replaceAll('_', ' ');
export const guesses = (part) => Object.values(part.params).filter((p) => p.source === 'guess');

// `unit()` is the unit the person picked, or null to show each size as it was given.
export function createPanel({ unit, onSize, onConflict, onFocus, onHide, onRemove, onTurn }) {
  let stale = null;

  const shown = (p) => {
    const want = unit();
    if (!want || want === p.unit || !Object.hasOwn(MM, p.unit)) return { value: p.value, unit: p.unit };
    return { value: +(toBase(p.value, p.unit) / MM[want]).toFixed(4), unit: want };
  };
  const text = (p) => {
    const s = shown(p);
    return formatSize(s.value, s.unit);
  };

  function sizeRow(name, p, asked) {
    const input = el('input', { id: `size-${name}`, value: text(p), inputMode: 'text', autocomplete: 'off', spellcheck: false });
    input.onfocus = () => {
      input.select();
      onFocus(name);
    };
    input.onkeydown = (e) => {
      if (e.key === 'Enter') input.blur();
      if (e.key === 'Escape') {
        input.value = text(p);
        input.blur();
      }
    };
    input.onchange = () => {
      const read = typedSize(input.value);
      if (read) onSize(name, read.value, read.unit ?? shown(p).unit);
      else input.value = text(p);
    };
    const row = el('li', { className: `${p.source === 'guess' ? 'guess' : ''} ${asked ? 'asked' : ''}` },
      el('label', { htmlFor: input.id, textContent: p.label }), input, el('span', { className: 'from', textContent: FROM[p.source] }));
    if (p.conflict) {
      const use = el('button', { textContent: 'Use that' });
      use.onclick = () => onConflict(name);
      row.append(el('span', { className: 'conflict' }, `The ruler looked like ${formatSize(p.conflict.value, p.conflict.unit)}. `, use));
    }
    return row;
  }

  // Rows are kept by step, so a press or the keyboard focus outlasts a change to the part.
  function drawSteps(features, problems) {
    const list = $('steps');
    const kept = new Map([...list.children].map((row) => [row.dataset.step, row]));
    const ids = new Set(features.map((f) => f.id));
    for (const [id, row] of kept) if (!ids.has(id)) row.remove();
    features.forEach((f, i) => {
      const row = kept.get(f.id) ?? stepRow(f);
      if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null);
      const [name, hide, remove] = row.children;
      name.textContent = stepName(f);
      hide.textContent = f.off ? 'Show' : 'Hide';
      row.className = f.off ? 'off' : '';
      while (remove.nextSibling) remove.nextSibling.remove();
      row.append(...problems.filter((p) => p.id === f.id).map((p) => el('em', { textContent: p.text })));
    });
  }

  function stepRow({ id }) {
    const hide = el('button');
    const remove = el('button', { textContent: 'Remove' });
    hide.onclick = () => onHide(id);
    remove.onclick = () => onRemove(id);
    const row = el('li', {}, el('span'), hide, remove);
    row.dataset.step = id;
    return row;
  }

  // Kept in place while the same joints are there, so a drag is never cut short.
  function drawJoints(joints, units) {
    const list = $('joints');
    list.hidden = !joints.length;
    if (joints.map((j) => j.id).join() !== [...list.children].map((row) => row.dataset.joint).join()) list.replaceChildren(...joints.map(jointRow));
    joints.forEach((j, i) => {
      const [, input, out] = list.children[i].children;
      const slides = j.type === 'slide';
      list.children[i].className = slides ? 'slide' : '';
      Object.assign(input, { min: j.min, max: j.max, step: slides ? (j.max - j.min) / 100 : 1, value: j.now });
      out.textContent = slides ? inUnit(j.now, units) : `${Math.round(j.now)}°`;
      input.setAttribute('aria-valuetext', slides ? out.textContent : `${Math.round(j.now)} degrees`);
    });
  }

  function jointRow({ id }) {
    const input = el('input', { id: `joint-${id}`, type: 'range' });
    // One drag, or one key held down, is one change.
    let begun = false;
    input.onpointerdown = input.onfocus = () => {
      begun = false;
    };
    input.onkeydown = (e) => {
      if (!e.repeat) begun = false;
    };
    input.oninput = () => {
      onTurn(id, input.valueAsNumber, !begun);
      begun = true;
    };
    const row = el('li', {}, el('label', { htmlFor: input.id, textContent: id.replaceAll('_', ' ') }), input, el('output', { htmlFor: input.id }));
    row.dataset.joint = id;
    return row;
  }

  // `units` is the unit the page is using, also while the person has not picked one.
  function draw({ part, units, problems = [], asked = [] }) {
    drawJoints(workingJoints(part), units);
    const bad = part.features.filter((f) => problems.some((p) => p.id === f.id)).length;
    $('steps-count').textContent = bad ? `, ${bad} with a problem` : '';
    drawSteps(part.features, problems);
    $('steps-box').hidden = !part.features.length;
    const list = $('sizes');
    // Leave the list alone while someone is typing in it.
    if (list.contains(document.activeElement)) {
      stale = { part, units, problems, asked };
      return;
    }
    stale = null;
    const rows = Object.entries(part.params).sort(([, a], [, b]) => (b.source === 'guess') - (a.source === 'guess'));
    list.replaceChildren(...(rows.length
      ? rows.map(([name, p]) => sizeRow(name, p, asked.includes(name)))
      : [el('li', { className: 'empty', textContent: 'Every size shows up here as you say or measure it. You can type over any of them.' })]));
    const n = guesses(part).length;
    $('guess-count').textContent = n ? `${n} still ${n === 1 ? 'a guess' : 'guesses'}` : '';
    $('notes').replaceChildren(...part.notes.map((n) => el('li', { textContent: n })));
    $('notes-box').hidden = !part.notes.length;
    $('size-names').replaceChildren(...rows.map(([, p]) => el('option', { value: p.label })));
  }
  $('sizes').addEventListener('focusout', () => setTimeout(() => stale && draw(stale)));

  return { draw };
}

export const stepsUsing = (part, name) => part.features.filter((f) => paramsUsed(f, part).has(name)).map((f) => f.id);
