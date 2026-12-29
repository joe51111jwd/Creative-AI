// Which update this page is running, and whether a newer one has landed since.
const EVERY = 30000;

export function versionText(mine, latest = mine, now = new Date()) {
  const at = new Date(latest.updated);
  const today = at.toDateString() === now.toDateString();
  const when = at.toLocaleString('en-US', { ...(!today && { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit' });
  if (latest.updated === mine.updated && latest.number === mine.number) return `Version ${mine.number}, updated ${today ? 'at ' : ''}${when}`;
  return `Version ${latest.number} is out, updated ${today ? 'at ' : ''}${when}. Reload to use it.`;
}

async function watch(label) {
  const read = () => fetch('/rec/info').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const mine = await read();
  if (!mine?.number) return;
  const show = (latest) => {
    label.textContent = versionText(mine, latest);
    label.classList.toggle('new', latest.number !== mine.number || latest.updated !== mine.updated);
    label.hidden = false;
  };
  show(mine);
  const look = async () => {
    const latest = await read();
    if (latest?.number) show(latest);
  };
  setInterval(look, EVERY);
  document.addEventListener('visibilitychange', () => document.hidden || look());
}

// The published page has no server to ask, and changes only when it is published again.
if (globalThis.document && !globalThis.claude?.use && ['localhost', '127.0.0.1'].includes(location.hostname)) watch(document.querySelector('#version'));
