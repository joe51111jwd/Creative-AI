import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, test, until, wait } from './page.js';

openPage();
const [brass, slot] = ['It is made of brass.', 'It has a slot on the back.'];
const removed = `Person: I removed your note "${brass}" because it is wrong. Do not note it again unless I say so.`;
const spoken = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt));
const saidIs = (words) => until((t) => document.querySelector('#said').textContent === t, words);
const notesAre = (...want) => until((w) => JSON.stringify([...document.querySelectorAll('#notes li span')].map((n) => n.textContent)) === w, JSON.stringify(want));
const answered = async (words, answer) => {
  bench.answers = [answer];
  await speak(words);
  await saidIs(answer.findLast((l) => l.say).say);
  await idle();
  return spoken().at(-1).prompt;
};
const noted = (prompt) => prompt.split('Your notes:\n')[1].split('\n\n')[0];
const remove = (note) => bench.page.locator('#notes li', { hasText: note }).getByRole('button', { name: 'Remove', exact: true }).click();
const peg = { feature: { id: 'peg', type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' } };

test('a removed note is gone from the next request, which says so', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  await answered('there is a peg on it', [{ note: brass }, { note: slot }, peg, { say: 'A peg.' }]);
  await notesAre(brass, slot);
  await bench.page.locator('#notes-box').evaluate((d) => (d.open = true));
  await remove(brass);
  await notesAre(slot);
  const prompt = await answered('the side is flat', [{ note: brass }, { say: 'Plain.' }]);
  assert.equal(noted(prompt), `- ${slot}`);
  assert.ok(prompt.includes(removed));
  await notesAre(slot);
  assert.equal(await bench.page.locator('#steps li').count(), 1);
});

test('Undo brings the note back, and Redo removes it again', async () => {
  await bench.page.click('#undo');
  await notesAre(brass, slot);
  const prompt = await answered('the top is flat', [{ say: 'Flat.' }]);
  assert.equal(noted(prompt), `- ${brass}\n- ${slot}`);
  assert.ok(prompt.includes(`Person: I put your note "${brass}" back.`));
  await bench.page.click('#redo');
  await notesAre(slot);
});

test('a note removed during an answer stays out when that answer is refused or cancelled', async () => {
  const during = async (note, words, end) => {
    const from = spoken().length;
    bench.answers = [[{ note }, { wait: 1500 }, { note }, ...end]];
    await speak(words);
    await notesAre(slot, note);
    await remove(note);
    await notesAre(slot);
    assert.equal(spoken().length, from + 1);
  };
  await during('It is painted.', 'it has some paint', [{ stop: 'Not that one.' }]);
  await saidIs('Not that one.');
  await notesAre(slot);
  await idle();
  await during('It is heavy.', 'it weighs a lot', [{ say: 'Heavy.' }]);
  await bench.page.click('#undo');
  await saidIs('Cancelled that.');
  await wait(1800);
  await notesAre(slot);
});
