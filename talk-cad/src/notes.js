// Notes on a recording that save themselves: a second after the last key, and whenever `save` is called.
const MOST = 64 * 1024; // the browser takes no more than this from a page that is going away

async function post(id, notes, leaving) {
  const body = JSON.stringify(notes);
  const r = await fetch(`/rec/${id}/notes`, { method: 'POST', body, keepalive: leaving && new Blob([body]).size <= MOST });
  if (!r.ok) throw new Error(`The notes got the answer ${r.status}`);
}

// `name` and `notes` are the fields, already filled in, and `said` is where it says how saving went.
// `skip` tells which notes are never sent, and `onSaved` gets the ones that were.
export function keepNotes(id, { form, name, notes, said, skip = () => false, onSaved }) {
  const typed = () => ({ name: name.value.trim(), notes: notes.value.trim() });
  let stored = JSON.stringify(typed()); // null while a text is on its way, because either may be there then
  let timer;
  let last = Promise.resolve();
  const unsaved = () => !skip(typed()) && JSON.stringify(typed()) !== stored;
  async function send(leaving = false) {
    const now = typed();
    const before = stored;
    stored = null;
    try {
      await post(id, now, leaving);
    } catch {
      stored = before;
      said.textContent = 'The notes could not be saved.';
      return false;
    }
    stored = JSON.stringify(now);
    said.textContent = 'Notes saved.';
    onSaved?.(now);
    return true;
  }
  // One at a time, so an older text never lands on a newer one. False when they could not be saved.
  function save() {
    clearTimeout(timer);
    return (last = last.then(() => !unsaved() || send()));
  }
  // For a link that leaves the page: waits for the notes, and stays here when they could not be saved.
  async function follow(e, { href }) {
    if (!unsaved() || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (await save()) location.href = href;
  }
  form.oninput = () => {
    said.textContent = '';
    clearTimeout(timer);
    timer = setTimeout(save, 1000);
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (await save()) said.textContent = skip(typed()) ? 'Empty notes are not saved.' : 'Notes saved.';
  };
  return { save, follow, leave: () => unsaved() && send(true) };
}
